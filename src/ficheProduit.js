/* LE PASSÉ D'UN ARTICLE, RECONSTITUÉ.

   Relevé chez un concurrent le 21 déc. 2026 : on choisit un produit et on
   voit tout ce qui lui est arrivé. Chez nous l'information existait —
   éparpillée dans l'historique des ventes, les entrées et les sorties — mais
   personne ne pouvait la rassembler sur un article précis.

   C'est pourtant LA question qu'on se pose avant de commander : « celui-là,
   il part à quel rythme ? »

   ─────────────────────────────────────────────────────────────────────
   POURQUOI ON RAPPROCHE SUR DEUX CHOSES

   Jusqu'au 22 déc. 2026, une ligne de vente ne gardait que le NOM de
   l'article, pas son identifiant. Les ventes enregistrées avant cette date
   n'ont donc que le nom.

   On rapproche donc sur l'identifiant QUAND IL EST LÀ, et sur le nom
   sinon. Ne garder que l'identifiant effacerait tout le passé ; ne garder
   que le nom casserait au premier article renommé.

   La comparaison de noms ignore la casse et les espaces de bord : « Bidon »
   et « bidon  » sont le même article au comptoir, et doivent l'être ici. */

const normaliser = (x) => String(x || "").trim().toLowerCase();

/* Les lignes d'une opération qui concernent cet article. Une même vente
   peut en contenir plusieurs si le vendeur a ajouté deux fois la même
   référence — on les additionne au lieu d'en perdre une. */
const lignesDe = (op, produit) => {
  const lignes = op?.details_facture?.lignes;
  if (!Array.isArray(lignes)) return [];
  const id = String(produit?.id || "");
  const nom = normaliser(produit?.nom);
  return lignes.filter(l => {
    if (l.produitId && id) return String(l.produitId) === id;
    return normaliser(l.nom) === nom;
  });
};

/* Les mots d'hier, dits avec ceux d'aujourd'hui. */
const motifLisible = (motif) => {
  const m = (motif || "").trim();
  if (!m || m === "Sortie de stock") return "Ajustement";
  return m;
};

/* Un ajustement de stock ne porte pas de lignes : il nomme l'article
   directement dans details_facture.article. */
const estSortieDe = (op, produit) =>
  normaliser(op?.details_facture?.article) === normaliser(produit?.nom);

/* L'HISTOIRE COMPLÈTE, du plus récent au plus ancien.

   Chaque événement dit : quand, quoi, combien, à quel prix, par qui. Le
   signe de `qte` dit le sens — négatif, l'article est parti. */
export const historiqueProduit = (produit, historique = []) => {
  if (!produit) return [];
  const evts = [];
  historique.forEach(op => {
    const quand = op.created_at || op.date;
    const qui = op.vendeur || op.cree_par || null;

    if (op.type === "vente" || op.type === "credit" || op.type === "avoir") {
      lignesDe(op, produit).forEach(l => {
        const q = parseInt(l.quantite ?? l.qte) || 0;
        if (q === 0) return;
        /* Un avoir REND la marchandise : le stock remonte. Le compter comme
           une vente gonflerait les quantités vendues et ferait recommander
           un article qui est revenu sur l'étagère. */
        const rendu = op.type === "avoir";
        evts.push({
          id: `${op.id}-${l.nom}`, quand, qui,
          genre: rendu ? "retour" : "vente",
          libelle: rendu ? "Retour client" : (op.type === "credit" ? "Vendu à crédit" : "Vendu"),
          qte: rendu ? q : -q,
          pu: parseInt(l.prixVente ?? l.pu) || 0,
          ref: op.numero_facture || null,
        });
      });
      return;
    }

    if (op.type === "ajout" && estSortieDe(op, produit)) {
      const q = parseInt(op.details_facture?.quantite) || 0;
      if (q !== 0) evts.push({ id: op.id, quand, qui, genre: "entree",
        libelle: "Entrée en stock", qte: q, pu: parseInt(op.details_facture?.prixAchat) || 0, ref: null });
      return;
    }

    if ((op.type === "sortie" || op.type === "inventaire") && estSortieDe(op, produit)) {
      const q = parseInt(op.details_facture?.quantite) || 0;
      if (q !== 0) evts.push({ id: op.id, quand, qui, genre: "sortie",
        /* « AJUSTEMENT » DEPUIS LE 24 DÉCEMBRE 2026, et on traduit
           les anciens au passage : les enregistrements d'avant
           portent « Sortie de stock » en base. On ne réécrit pas
           l'historique — on le lit dans le mot d'aujourd'hui, pour
           qu'une même opération ne s'appelle pas de deux façons
           selon sa date. */
        libelle: motifLisible(op.details_facture?.motif), qte: -Math.abs(q), pu: 0, ref: null });
    }
  });

  return evts.sort((a, b) => new Date(b.quand) - new Date(a.quand));
};

/* CE QUI DÉCIDE D'UNE COMMANDE.

   Pas un total depuis toujours : un RYTHME. « 40 vendus » ne dit rien ;
   « 40 vendus en 30 jours, il en reste 6 » dit qu'il faut commander
   maintenant. On donne donc la quantité par jour et les jours de stock
   qui restent à ce rythme.

   `joursRestants` vaut null quand rien ne s'est vendu : afficher
   « l'infini » laisserait croire qu'on est tranquille, alors que c'est
   l'inverse — un article qui ne bouge pas est de l'argent immobilisé. */
export const resumeProduit = (produit, evenements = [], fenetreJours = 30) => {
  const depuis = Date.now() - fenetreJours * 86400000;
  let vendu = 0, rendu = 0, entre = 0, perdu = 0, recette = 0;
  let vrai = 0; // vendu sur la fenêtre, pour le rythme

  evenements.forEach(e => {
    const dansLaFenetre = new Date(e.quand).getTime() >= depuis;
    if (e.genre === "vente") {
      vendu += -e.qte;
      recette += -e.qte * e.pu;
      if (dansLaFenetre) vrai += -e.qte;
    } else if (e.genre === "retour") rendu += e.qte;
    else if (e.genre === "entree") entre += e.qte;
    else if (e.genre === "sortie") perdu += -e.qte;
  });

  const net = vendu - rendu;
  const parJour = vrai > 0 ? vrai / fenetreJours : 0;
  const stock = produit?.stock || 0;
  const joursRestants = parJour > 0 ? Math.floor(stock / parJour) : null;

  return { vendu, rendu, net, entre, perdu, recette, parJour, joursRestants, fenetreJours,
    dernier: evenements[0]?.quand || null };
};
