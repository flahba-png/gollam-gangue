// Tarification à paliers : détail, demi-gros, gros.
// Un produit peut définir prix_demi_gros / prix_gros et leurs seuils de quantité
// (seuil_demi_gros, seuil_gros). Au-delà d'un seuil, le prix du palier s'applique
// automatiquement ; le vendeur peut aussi forcer un palier à la main.

export const TARIFS = [
  { id: "detail",    label: "Détail" },
  { id: "demi_gros", label: "Demi-gros" },
  { id: "gros",      label: "Gros" },
];

export const labelPalier = (id) => (TARIFS.find(t => t.id === id) || {}).label || "Détail";

/* ===================================================================
   LES TRANCHES DE PRIX, RÉGLÉES UNE FOIS POUR TOUTES

   Jusqu'ici les paliers se réglaient ARTICLE PAR ARTICLE. Sur une boutique
   de 2 700 articles, c'est 2 700 fois le même réglage : en pratique
   personne ne le fait, les paliers restent vides, et le gros se négocie de
   tête au comptoir. Signalé le 21 déc. 2026 en comparant Gollam à un
   logiciel concurrent qui a des « tranches de prix » réutilisables.

   DES POURCENTAGES, PAS DES FRANCS. Une tranche partagée par tout le stock
   ne peut pas porter un prix en francs : le prix du gros n'est pas le même
   pour un pneu et pour un bidon. Elle porte un seuil et une remise en
   pourcent, appliquée au prix de vente de chaque article.

   L'ORDRE DE PRIORITÉ, ET IL NE SE DISCUTE PAS :
     1. le prix écrit sur l'article   (le patron l'a négocié : il gagne)
     2. la tranche désignée par l'article
     3. la tranche par défaut de la boutique
     4. pas de palier
   Une tranche n'écrase JAMAIS un prix saisi à la main. Le faire reviendrait
   à changer des prix négociés dans le dos du commerçant.
   =================================================================== */

/* ON ARRONDIT VERS LE HAUT, PAR PAS DE 5 FRANCS.

   Vers le haut parce que la remise entame déjà la marge : un arrondi qui
   descend ferait perdre deux fois sur la même vente, et l'usage au marché
   est d'arrondir vers le haut.

   Par pas de 5 et non de 25 : sur un article à 200 F, une remise de 7 %
   donne 186 F — arrondi à 25, il remonterait à 200 F et LA REMISE
   DISPARAÎTRAIT. Un réglage qui promet une remise invisible ment au client
   devant le comptoir. Le pas de 5 la garde réelle à tous les prix.

   On arrondit le PRIX UNITAIRE, pas le total de la ligne : sinon le prix
   affiché à côté de l'article ne correspond plus au total. */
export const PAS_ARRONDI = 5;
export const arrondirPrix = (v) => {
  const n = Math.max(0, Number(v) || 0);
  return Math.ceil(n / PAS_ARRONDI) * PAS_ARRONDI;
};

/* Les prix de paliers EFFECTIFS d'un article : ce qu'il porte lui-même,
   complété par sa tranche là où il ne dit rien. Tout le reste du fichier
   travaille sur le résultat, donc rien d'autre ne change. */
export const tarifsEffectifs = (p, tranches = []) => {
  if (!p) return p;
  const prixBase = parseInt(p.prix_vente) || 0;
  const aSonPrixDemi = (parseInt(p.prix_demi_gros) || 0) > 0;
  const aSonPrixGros = (parseInt(p.prix_gros) || 0) > 0;
  // Rien à compléter : l'article se suffit.
  if (aSonPrixDemi && aSonPrixGros) return p;

  const liste = tranches || [];
  const t = liste.find(x => x.actif !== false && String(x.id) === String(p.tranche_id))
    || liste.find(x => x.actif !== false && x.par_defaut);
  if (!t || prixBase <= 0) return p;

  const remise = (pct) => arrondirPrix(prixBase * (1 - (Number(pct) || 0) / 100));
  const sortie = { ...p };

  if (!aSonPrixDemi && (Number(t.pct_demi_gros) || 0) > 0 && (parseInt(t.seuil_demi_gros) || 0) > 0) {
    sortie.prix_demi_gros = remise(t.pct_demi_gros);
    sortie.seuil_demi_gros = parseInt(t.seuil_demi_gros);
  }
  if (!aSonPrixGros && (Number(t.pct_gros) || 0) > 0 && (parseInt(t.seuil_gros) || 0) > 0) {
    sortie.prix_gros = remise(t.pct_gros);
    sortie.seuil_gros = parseInt(t.seuil_gros);
  }
  return sortie;
};

// Vrai si le produit a au moins un tarif de gros défini.
export const aDesPaliers = (p) => (parseInt(p?.prix_demi_gros) || 0) > 0 || (parseInt(p?.prix_gros) || 0) > 0;

// Palier applicable automatiquement pour une quantité donnée (selon les seuils).
export const palierAuto = (p, qte) => {
  const q = parseInt(qte) || 0;
  const pGros = parseInt(p?.prix_gros) || 0;
  const pDemi = parseInt(p?.prix_demi_gros) || 0;
  const sGros = parseInt(p?.seuil_gros) || 0;
  const sDemi = parseInt(p?.seuil_demi_gros) || 0;
  if (pGros > 0 && sGros > 0 && q >= sGros) return "gros";
  if (pDemi > 0 && sDemi > 0 && q >= sDemi) return "demi_gros";
  return "detail";
};

// Prix unitaire d'un palier donné (repli sur le prix de détail si non défini).
export const prixDuPalier = (p, palier) => {
  if (palier === "gros" && (parseInt(p?.prix_gros) || 0) > 0) return parseInt(p.prix_gros);
  if (palier === "demi_gros" && (parseInt(p?.prix_demi_gros) || 0) > 0) return parseInt(p.prix_demi_gros);
  return parseInt(p?.prix_vente) || 0;
};

// Prix appliqué : palier forcé si fourni, sinon palier automatique selon la quantité.
export const prixApplique = (p, qte, palierForce = null) => {
  const palier = palierForce && palierForce !== "auto" ? palierForce : palierAuto(p, qte);
  return { palier, pu: prixDuPalier(p, palier) };
};
