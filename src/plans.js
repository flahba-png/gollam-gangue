// ============================================================
// PLANS D'ABONNEMENT — source unique de vérité
// ============================================================
//
// Trois plans. La règle qui décide de ce qui est gratuit :
//
//   1. Tout ce qui fait ENTRER des données est gratuit, sans limite.
//      Les données du commerçant sont le verrou : plus il en saisit, moins il
//      peut partir. Limiter la saisie, c'est limiter son propre verrou.
//   2. Tout ce qui fait SORTIR de la compréhension est payant.
//      Bénéfices, statistiques, historique long. Il donne ses données
//      gratuitement, il paie pour qu'on les lui explique.
//   3. Tout ce qui implique D'AUTRES PERSONNES est payant.
//      Le jour où il y a deux personnes dans la boutique, le commerce peut
//      payer. Le besoin et la capacité arrivent le même jour.
//   4. Ce qui protège le client contre nous reste gratuit, toujours :
//      sauvegarde et export de ses propres données. Retenir les données d'un
//      commerçant en otage détruit exactement ce qu'on lui vend.
//
//   Et jamais de limite sur le VOLUME de ventes : quelqu'un qui tape dans un
//   plafond un samedi matin devant un client ne paie pas, il part.

export const PLANS = ["gratuit", "pro", "entreprise"];

// Les plans qui rapportent de l'argent. Sert au revenu de l'écran Admin.
export const PAYANTS = ["pro", "entreprise"];

// Prix : 5 000 F par boutique, plafonné à 25 000 F.
// Le plafond tue la peur du patron (« ça va gonfler sans fin ») et se dit en
// une phrase : « 5 000 F par boutique, jamais plus de 25 000 F. »
export const PRIX_PAR_BOUTIQUE = 5000;
export const PLAFOND_MENSUEL = 25000;
export const BOUTIQUES_AVANT_PLAFOND = PLAFOND_MENSUEL / PRIX_PAR_BOUTIQUE; // 5

// 12 mois payés 10 : l'économie s'affiche en francs, jamais en pourcentage.
// Un montant se ressent, un pourcentage se calcule.
export const MOIS_OFFERTS_ANNUEL = 2;

// 30 jours de Pro offerts, puis bascule AUTOMATIQUE en gratuit — pas un mur.
// Perdre ses bénéfices après les avoir consultés tous les matins motive bien
// plus que ne jamais les avoir eus. Et même s'il ne paie pas, il reste.
//
// Un mois entier, et pas deux semaines, pour trois raisons :
//
// 1. Un essai de 14 jours ne contient aucune FIN DE MOIS. Or c'est là que
//    Gollam fait mal : clôture de caisse, bénéfice du mois, relances des
//    crédits, qui tournent sur un cycle mensuel en Côte d'Ivoire. Le
//    commerçant jugerait un outil de saisie, pas un outil de décision.
//
// 2. L'essai ne coûte rien, puisqu'il retombe en GRATUIT et non sur un mur.
//    Ce n'est pas une vente retardée. La seule chose qu'il donne, c'est
//    l'exposition aux fonctions Pro — donc plus il dure, plus le manque est
//    fort à la fin. Raccourcir l'essai affaiblit ce qui fait vendre.
//
// 3. Le démarrage mange une semaine : importer le stock (1 739 références
//    chez notre premier client), former les vendeurs, corriger les erreurs
//    des premiers jours. Sur 14 jours, la moitié part en installation.
export const DUREE_ESSAI_JOURS = 30;
export const PLAN_APRES_ESSAI = "gratuit";

// Au-delà, le plan gratuit ne montre plus l'historique. Un mois suffit pour
// que ses données se soient accumulées ; au 31e jour il perd la vue sur hier.
export const HISTORIQUE_GRATUIT_JOURS = 30;

// Limites par plan. null = illimité.
export const LIMITES = {
  gratuit:    { boutiques: 1,    utilisateurs: 1,    historiqueJours: HISTORIQUE_GRATUIT_JOURS },
  pro:        { boutiques: 4,    utilisateurs: 5,    historiqueJours: null },
  entreprise: { boutiques: null, utilisateurs: null, historiqueJours: null },
};

// Fonctions verrouillées par le plan, et le plan minimum qui les ouvre.
// Tout ce qui n'est PAS listé ici est gratuit : ventes, produits, stock,
// entrées/sorties, note d'un crédit client, recette du jour, recherche,
// sauvegarde et export.
export const FONCTIONS = {
  // — COMPRENDRE —
  benefices:     "pro",        // la démangeaison quotidienne : il voit tourner
  statistiques:  "pro",        //   son argent sans savoir ce qu'il gagne
  cloture:       "pro",
  relances:      "pro",        // SAVOIR qui est en retard (noter un crédit reste gratuit)

  // — TRAVAILLER —
  documents:     "pro",
  fournisseurs:  "pro",
  bons_commande: "pro",
  dettes_fourn:  "pro",
  inventaire:    "pro",
  promotions:    "pro",
  scanner:       "pro",

  // — CONTRÔLER — le cœur de ce pour quoi une entreprise a payé 3 M FCFA
  transferts:    "entreprise", // sans objet avec une seule boutique
  journal:       "entreprise", // qui a fait quoi
  surveillance:  "entreprise",
  permissions:   "entreprise", // masquer les bénéfices aux vendeurs
  import_stock:  "entreprise", // la porte d'entrée pour reprendre les clients
  messages:      "entreprise", //   des concurrents : sans import, 3 semaines
};                             //   de saisie et l'entreprise renonce

const RANG = { gratuit: 0, pro: 1, entreprise: 2 };

// Plan effectif : pendant l'essai, le commerçant a TOUT, niveau Entreprise.
//
// Avant, l'essai donnait le Pro. C'était une erreur, pour trois raisons :
//
//  1. Ce qui permet de remplacer un logiciel payé 3 M FCFA, ce sont justement
//     les fonctions Entreprise — journal, surveillance, permissions. Les
//     cacher pendant l'essai, c'est cacher le seul argument qui compte.
//  2. `import_stock` est la porte d'entrée pour reprendre les clients d'un
//     concurrent. Verrouillé pendant l'essai, le nouveau venu doit saisir son
//     stock à la main avant de voir la moindre valeur : il abandonne.
//  3. Le chat d'équipe est ce que WhatsApp ne sait pas faire. L'habitude se
//     prend dans les premiers jours, pas après le premier paiement.
//
// Le risque assumé : quelqu'un profite de 30 jours complets puis s'en va.
// Mais la chute vers le plan gratuit est précisément ce qui fait payer —
// et on ne regrette que ce qu'on a eu.
export const planEffectif = (abonnement) => {
  const p = abonnement?.plan;
  if (p === "essai") return "entreprise";
  if (p === "expire" || !p) return "gratuit";
  return PLANS.includes(p) ? p : "gratuit";
};

export const planAutorise = (plan, fonction) => {
  const requis = FONCTIONS[fonction];
  if (!requis) return true; // non listée = gratuite
  return (RANG[plan] ?? 0) >= RANG[requis];
};

export const limitesDuPlan = (plan) => LIMITES[plan] || LIMITES.gratuit;

// Prix mensuel pour un nombre de boutiques, plafond compris.
export const prixMensuel = (nbBoutiques) => {
  const n = Math.max(1, parseInt(nbBoutiques) || 1);
  return Math.min(n * PRIX_PAR_BOUTIQUE, PLAFOND_MENSUEL);
};

export const prixAnnuel = (nbBoutiques) =>
  prixMensuel(nbBoutiques) * (12 - MOIS_OFFERTS_ANNUEL);

export const economieAnnuelle = (nbBoutiques) =>
  prixMensuel(nbBoutiques) * MOIS_OFFERTS_ANNUEL;

// « 160 F par jour » porte beaucoup plus loin que « 5 000 F par mois » :
// un commerçant raisonne sur sa recette du jour, pas sur un budget mensuel.
export const prixParJour = (nbBoutiques) => Math.round(prixMensuel(nbBoutiques) / 30);

// Date avant laquelle le plan gratuit ne montre plus rien.
export const debutHistoriqueVisible = (plan, maintenant = new Date()) => {
  const j = limitesDuPlan(plan).historiqueJours;
  if (!j) return null; // illimité
  const d = new Date(maintenant.getTime() - j * 86400000);
  return d.toISOString().slice(0, 10);
};

// Vrai si la boutique dépasse ce que son plan autorise (après une
// rétrogradation, par exemple). On n'efface jamais : on signale.
export const depasseLesLimites = (plan, { boutiques = 1, utilisateurs = 1 } = {}) => {
  const l = limitesDuPlan(plan);
  return {
    boutiques: l.boutiques != null && boutiques > l.boutiques,
    utilisateurs: l.utilisateurs != null && utilisateurs > l.utilisateurs,
  };
};
