import { DEVISE } from "./theme";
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

/* ===== Le prix dépend de la devise =====

   Le prix était un seul nombre, 5000, et l'affichage collait simplement le
   symbole du pays derrière. Or l'app propose 22 pays et 12 devises. Le même
   « 5000 » donnait donc :
     · 5 000 F CFA  ≈ 7,60 €   — le prix voulu
     · 5 000 FG     < 1 €      — Gollam offert en Guinée
     · 5 000 ₵      des centaines d'euros — inachetable au Ghana
   Soulevé par le patron le 9 déc. 2026, en demandant ce que devenaient le
   Mali et le Congo.

   LES DEUX ZONES CFA S'EN SORTAIENT PAR CHANCE. Le XOF (BCEAO) et le XAF
   (BEAC) ont exactement la même parité : 5 000 vaut la même chose dans les
   deux. Ce sont pourtant deux monnaies distinctes, d'où les deux entrées.

   UNE DEVISE ABSENTE N'A PAS DE PRIX, ET C'EST VOULU. Mettre une valeur par
   défaut ramènerait le bug : on afficherait un prix faux. Tant qu'un montant
   n'a pas été décidé pour un pays — et qu'il n'existe pas de moyen d'y
   encaisser —, l'app invite à nous écrire plutôt que d'annoncer un tarif
   qu'on ne peut ni tenir ni collecter. */
export const PRIX_PAR_DEVISE = {
  XOF: 5000, // BCEAO : Côte d'Ivoire, Mali, Sénégal, Burkina, Niger, Togo, Bénin, Guinée-Bissau
  XAF: 5000, // BEAC : Cameroun, Congo, Gabon, Tchad, Centrafrique — même parité que le XOF
};

// Prix d'une boutique dans une devise. null = pas de tarif décidé pour ce pays.
export const prixParBoutique = (devise) => {
  const montant = PRIX_PAR_DEVISE[devise || DEVISE.code];
  return typeof montant === "number" ? montant : null;
};

// Le plafond se déduit du prix unitaire : il reste « 5 boutiques » partout,
// quelle que soit la monnaie. Deux tables se seraient contredites un jour.
export const plafondMensuel = (devise) => {
  const unite = prixParBoutique(devise);
  return unite === null ? null : unite * BOUTIQUES_AVANT_PLAFOND;
};

// Y a-t-il un tarif pour ce pays ?
export const tarifConnu = (devise) => prixParBoutique(devise) !== null;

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

/* LE PRIX DÉPEND DU PLAN. Il ne le faisait pas, et patron et client ne
   lisaient donc pas le même nombre.

   L'Admin facturait déjà l'Entreprise au forfait (25 000 F), mais
   l'écran d'abonnement du commerçant calculait 5 000 F × ses boutiques,
   SANS REGARDER LE PLAN. Un commerçant d'une seule boutique qui a besoin
   des fonctions Entreprise — permissions, journal, surveillance, import
   de stock — lisait donc 5 000 F sur son écran, écrivait sur WhatsApp
   pour s'abonner à 5 000 F, et s'entendait annoncer 25 000 F.
   Devant un commerçant, c'est la pire position : céder et perdre
   20 000 F par mois, ou tenir et passer pour quelqu'un qui change ses
   prix en cours de route.

   Les deux tarifs réels :
     · Pro        : 5 000 F par boutique, 4 boutiques au maximum (le plan
                    n'en permet pas plus) — donc 20 000 F au plus.
     · Entreprise : 25 000 F forfaitaires, boutiques illimitées.

   Le plafond de 25 000 F n'est donc pas un palier de l'échelle Pro :
   c'est le prix de l'Entreprise. */

// Au-delà de ce nombre de boutiques, le Pro ne suffit plus.
export const planRequis = (nbBoutiques) =>
  (parseInt(nbBoutiques) || 1) > LIMITES.pro.boutiques ? "entreprise" : "pro";

export const prixMensuel = (nbBoutiques, devise, plan = "pro") => {
  const unite = prixParBoutique(devise);
  if (unite === null) return null;
  if (plan === "entreprise") return unite * BOUTIQUES_AVANT_PLAFOND;   // forfait
  const n = Math.min(Math.max(1, parseInt(nbBoutiques) || 1), LIMITES.pro.boutiques);
  return n * unite;
};

export const prixAnnuel = (nbBoutiques, devise, plan = "pro") => {
  const m = prixMensuel(nbBoutiques, devise, plan);
  return m === null ? null : m * (12 - MOIS_OFFERTS_ANNUEL);
};

export const economieAnnuelle = (nbBoutiques, devise, plan = "pro") => {
  const m = prixMensuel(nbBoutiques, devise, plan);
  return m === null ? null : m * MOIS_OFFERTS_ANNUEL;
};

/* prixParJour a été supprimé le 9 déc. 2026. Il servait à afficher « soit
   167 F par jour » sous le prix. Le patron l'a fait retirer : sous un grand
   « 5 000 F », un second montant oblige à réconcilier les deux, découper un
   prix déjà petit revient à s'en excuser, et ça laisse croire à un paiement
   au jour qui n'existe pas. La comparaison de l'écran se dit maintenant en
   mois des deux côtés, où l'écart est bien plus parlant. */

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
