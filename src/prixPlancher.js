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

   ─── PERSONNE NE PASSE, PAS MÊME LE PATRON ─────────────────────────────

   Première version : le vendeur était arrêté, le patron seulement
   prévenu par un bandeau. Il a essayé, et il a tranché le 23 déc. 2026 :
   « un blocage net, parce qu'on doit vendre pour pouvoir gagner dessus ».

   C'est son commerce et c'est la règle qu'il veut. On l'applique
   entièrement : au coût ou en dessous, l'enregistrement est refusé, quel
   que soit le rôle.

   L'OBJECTION QUI LUI A ÉTÉ FAITE, ET QU'IL A ÉCARTÉE : pour écouler un
   stock mort, il n'a plus que le choix de baisser le prix d'achat de
   l'article — ce qui fausserait sa marge sur tous les calculs, passés et
   futurs. Elle lui a été dite avant qu'il décide. Si ce contournement
   apparaît un jour dans le journal des modifications, c'est ici qu'il
   faut revenir : la bonne réponse serait alors un motif de démarque
   enregistré, pas un assouplissement de ce garde.

   CE QUI RESTE DIFFÉRENT SELON LE RÔLE : le MESSAGE. Le patron voit le
   montant exact, le vendeur non — le lui donner reviendrait à lui donner
   le prix d'achat par simple soustraction.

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

/* Qui est arrêté ? TOUT LE MONDE.

   Le second argument est volontairement absent : le laisser inviterait à
   rebrancher une exception « juste pour le patron », qui est exactement
   ce que la première version faisait et que le patron a refusé.

   Un coût INCONNU n'arrête personne : un article dont le prix d'achat
   n'a jamais été saisi n'est pas un article gratuit, et bloquer toutes
   ses ventes rendrait l'application inutilisable sur un catalogue mal
   renseigné. */
export const estBloque = ({ niveau }) =>
  niveau === NIVEAUX.perte || niveau === NIVEAUX.nul;

/* Le message à afficher.

   DEUX TEXTES DIFFÉRENTS, ET C'EST VOULU : le patron voit le montant
   exact de la perte, le vendeur voit seulement qu'il doit demander.
   Lui donner le chiffre reviendrait à lui donner le prix d'achat. */
export const messagePrix = (verdict, peutVendreAPerte) => {
  const { niveau, cout, ecart } = verdict;
  if (niveau === NIVEAUX.ok || niveau === NIVEAUX.inconnu) return null;

  if (!peutVendreAPerte) {
    /* AUCUN CHIFFRE POUR LE VENDEUR : le montant de la perte lui
       donnerait le prix d'achat par simple soustraction. */
    return niveau === NIVEAUX.perte
      ? "Prix trop bas : impossible de vendre à ce prix."
      : "Ce prix ne laisse aucun bénéfice : impossible de vendre à ce prix.";
  }
  return niveau === NIVEAUX.perte
    ? `Refusé — à perte : ${Math.abs(ecart)} F sous le coût (${cout} F transport compris).`
    : `Refusé — aucun bénéfice : c'est exactement le coût (${cout} F).`;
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
