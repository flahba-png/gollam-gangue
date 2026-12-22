/* ═══════════════════════════════════════════════════════════════════════
   LE PRIX PLANCHER — 22 déc. 2026

   Signalé par le patron : « quand on va au même prix que le prix d'achat
   ou en bas du prix d'achat, ça passe, or que c'est pas normal ».

   Rien ne l'empêchait. Un vendeur pressé, un zéro oublié, et l'article
   part en dessous de ce qu'il a coûté. La vente apparaît normale dans la
   caisse du soir — c'est le bénéfice du mois qui fond sans qu'on sache
   pourquoi.

   ─── ON COMPARE AU COÛT RÉEL, PAS AU PRIX D'ACHAT ──────────────────────

   Le coût d'un article est `prix_achat + frais_unitaire` : le transport
   depuis Abidjan ou Bamako fait partie de ce qu'il a coûté. Comparer au
   seul prix d'achat laisserait passer des ventes qui perdent le prix du
   camion — et c'est justement là que la perte est invisible.

   ─── ON PRÉVIENT, ON NE BLOQUE PAS LE PATRON ───────────────────────────

   Vendre à perte est parfois la bonne décision : écouler un stock mort,
   un geste pour un gros client, un article abîmé. Bloquer le patron
   rendrait l'application inutilisable au moment précis où il sait ce
   qu'il fait. On lui montre la perte exacte et on le laisse décider.

   LE VENDEUR, LUI, EST ARRÊTÉ. Ce n'est pas sa décision à prendre : il
   ne voit pas les prix d'achat et n'a aucun moyen de juger. Il doit
   demander.

   ─── CE QUE CE GARDE NE PEUT PAS FAIRE ─────────────────────────────────

   Un vendeur curieux peut deviner le coût en baissant le prix jusqu'à ce
   que l'alerte apparaisse. C'est inévitable : tout plancher révèle le
   plancher. Ce code protège contre l'ERREUR, pas contre quelqu'un qui
   cherche l'information — et il ne faut pas prétendre le contraire.
   ═══════════════════════════════════════════════════════════════════════ */

export const NIVEAUX = {
  ok: "ok",            // au-dessus du coût
  nul: "nul",          // exactement au coût : aucun bénéfice
  perte: "perte",      // en dessous : on perd de l'argent
  inconnu: "inconnu",  // coût non renseigné : on ne peut rien dire
};

/* Le coût réel d'un article : ce qu'il a coûté rendu en boutique. */
export const coutReel = (produit) => {
  const achat = parseInt(produit?.prix_achat) || 0;
  const frais = parseInt(produit?.frais_unitaire) || 0;
  return achat + frais;
};

/* Le verdict sur un prix de vente.

   `inconnu` quand le coût vaut 0 : un article dont on n'a jamais saisi le
   prix d'achat n'est pas un article gratuit. Crier « perte ! » sur chaque
   article mal renseigné apprendrait au commerçant à ignorer l'alerte —
   et le jour d'une vraie perte, il l'ignorerait aussi. */
export const verdictPrix = (prixVente, produit) => {
  const cout = coutReel(produit);
  const pu = parseInt(prixVente) || 0;
  if (cout <= 0) return { niveau: NIVEAUX.inconnu, cout: 0, ecart: 0 };
  if (pu > cout) return { niveau: NIVEAUX.ok, cout, ecart: pu - cout };
  if (pu === cout) return { niveau: NIVEAUX.nul, cout, ecart: 0 };
  return { niveau: NIVEAUX.perte, cout, ecart: pu - cout };  // négatif
};

/* Le vendeur est-il arrêté ?

   `peutVendreAPerte` suit la permission `voirPrixAchat` : celui qui voit
   les prix d'achat est celui qui peut juger. On ne crée pas une
   permission de plus — le patron a déjà dit que l'accès aux marges est
   ce qui distingue les deux rôles. */
export const estBloque = ({ niveau }, peutVendreAPerte) =>
  !peutVendreAPerte && (niveau === NIVEAUX.perte || niveau === NIVEAUX.nul);

/* Le message à afficher.

   DEUX TEXTES DIFFÉRENTS, ET C'EST VOULU : le patron voit le montant
   exact de la perte, le vendeur voit seulement qu'il doit demander.
   Lui donner le chiffre reviendrait à lui donner le prix d'achat. */
export const messagePrix = (verdict, peutVendreAPerte) => {
  const { niveau, cout, ecart } = verdict;
  if (niveau === NIVEAUX.ok || niveau === NIVEAUX.inconnu) return null;

  if (!peutVendreAPerte) {
    return niveau === NIVEAUX.perte
      ? "Prix trop bas. Demande au patron."
      : "Ce prix ne laisse aucun bénéfice. Demande au patron.";
  }
  return niveau === NIVEAUX.perte
    ? `À perte : ${Math.abs(ecart)} F sous le coût (${cout} F transport compris).`
    : `Aucun bénéfice : c'est exactement le coût (${cout} F).`;
};

/* Ce qu'on perd sur un panier entier, pour le prévenir AVANT d'enregistrer.

   Ligne par ligne, une perte de 300 F passe inaperçue. Sur quinze lignes
   elle fait 4500 F, et c'est ce total-là qui fait lever la tête. */
export const pertePanier = (lignes = [], produits = []) => {
  const parId = new Map((produits || []).map(p => [String(p.id), p]));
  let perte = 0;
  const articles = [];
  (lignes || []).forEach(l => {
    const p = parId.get(String(l?.produitId));
    if (!p) return;
    const v = verdictPrix(l?.pu, p);
    if (v.niveau !== NIVEAUX.perte) return;
    const qte = Math.max(1, parseInt(l?.qte) || 1);
    const manque = Math.abs(v.ecart) * qte;
    perte += manque;
    articles.push({ nom: l?.nom || p.nom, manque, pu: parseInt(l?.pu) || 0, cout: v.cout });
  });
  return { perte, articles, nb: articles.length };
};
