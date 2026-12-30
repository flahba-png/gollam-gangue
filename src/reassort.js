// ============================================================
// RÉASSORT — « qu'est-ce que je dois aller racheter ? »
// ============================================================
//
// POURQUOI CE FICHIER. La pastille « À racheter » affichait 611 chez un
// commerçant. Un compteur qui annonce 611 choses à faire n'annonce plus
// rien : l'œil l'efface, et l'alerte ne sert plus. Elle comptait TOUS les
// articles dont le stock est au plus bas — y compris ceux que la boutique
// ne vend plus depuis des mois, et ceux d'un catalogue importé où le stock
// n'a jamais été renseigné.
//
// La règle vivait en double, écrite deux fois à l'identique : une fois pour
// la pastille (App.jsx), une fois pour l'écran lui-même (Fournisseurs.jsx).
// Deux copies finissent toujours par diverger — et la pastille aurait
// annoncé un chiffre que l'écran ne montre pas. Elle vit ici désormais.
//
// CE QU'IL FAUT RACHETER : ce qui se vend ET dont il ne reste presque rien.
// Un article à zéro qui n'a pas bougé depuis des mois n'est pas une urgence :
// c'est une référence qu'on ne tient plus.

import { ageEnJours } from "./theme";

// Au-delà, l'article dort. C'est le seuil déjà employé par l'écran Stock
// pour signaler le capital bloqué : une seule définition pour toute l'app.
export const SEUIL_DORMANT = 45;

// Seuil d'alerte du produit. 2 quand le commerçant n'en a pas choisi :
// c'est l'app qui décide, faute de mieux.
export const seuilDe = (p) => p?.seuil_alerte ?? 2;

// Il n'en reste presque rien (ou plus rien du tout).
export const estBas = (p) => (p?.stock || 0) <= seuilDe(p);

// Jours depuis le dernier mouvement, ou null si on ne sait pas.
export const joursSansMouvement = (p) => {
  const iso = p?.dernier_mouvement;
  if (!iso) return null;
  return ageEnJours({ date_iso: String(iso).slice(0, 10) });
};

// L'article dort : plus rien depuis SEUIL_DORMANT jours.
// Inconnu (migration 44 pas passée) → on ne le déclare PAS dormant : mieux
// vaut une liste trop longue qu'un réassort oublié.
export const estDormant = (p) => {
  const j = joursSansMouvement(p);
  return j !== null && j >= SEUIL_DORMANT;
};

// LA RÈGLE. Ce qui doit apparaître dans « À racheter ».
export const aReassortir = (p) => estBas(p) && !estDormant(p);

// Ce qui est bas mais ne bouge plus. Ce n'est pas du réassort : c'est une
// décision à prendre (solder, ou cesser de référencer).
export const basMaisDormant = (p) => estBas(p) && estDormant(p);

export const compterReassort = (produits) => (produits || []).filter(aReassortir).length;

/* ════════════════════════════════════════════════════════════
   LA LISTE COMPLÈTE — 30 décembre 2026

   « Moi je croyais que ça devrait pouvoir lister les articles à
   commander sur un PDF ou par message WhatsApp. »

   L'écran ne savait commander que par fournisseur enregistré : les
   articles sans fournisseur voyaient leur bouton remplacé par une
   note grise, « assigne un fournisseur pour pouvoir commander ». Le
   champ fournisseur n'étant saisissable à la création que depuis le
   29 décembre, presque aucun article n'en a — donc le patron voyait
   la liste et aucun moyen de l'envoyer. Il en a conclu que la
   fonction n'existait pas, et il avait raison de le croire.

   CE QUE CETTE LISTE EST, ET N'EST PAS. Ce n'est pas une commande :
   on ne l'enregistre pas dans `commandes`, justement parce qu'elle
   n'a pas de fournisseur à qui la réclamer. Une commande sans
   destinataire viendrait s'asseoir dans « Commandes en cours » et
   demanderait qu'on la marque reçue — ce qui entrerait du stock que
   personne n'a livré. C'est une liste de courses : on l'envoie, on
   l'imprime, on l'emmène au marché.

   Elle prend TOUT ce qui est à racheter, fournisseur ou pas, parce
   que c'est précisément ce qui manquait.
   ════════════════════════════════════════════════════════════ */

/* Les ruptures d'abord. Un article à zéro ne se vend plus du tout —
   c'est de l'argent qui ne rentre pas aujourd'hui, pendant qu'un
   article à deux unités se vend encore. À égalité, l'ordre
   alphabétique, pour qu'on retrouve la même liste deux fois de
   suite et qu'on puisse la cocher au marché. */
const avantDans = (a, b) => {
  const ra = (a?.stock || 0) <= 0, rb = (b?.stock || 0) <= 0;
  if (ra !== rb) return ra ? -1 : 1;
  return String(a?.nom || "").localeCompare(String(b?.nom || ""), "fr");
};

/* La quantité par défaut : de quoi repasser au-dessus du seuil avec
   une marge. `quantites` permet au commerçant de corriger ligne à
   ligne sans que la liste cesse de le suivre. */
export const quantiteACommander = (p, quantites = {}) => {
  const saisie = quantites?.[p?.id];
  const n = parseInt(saisie, 10);
  if (Number.isFinite(n) && n > 0) return n;
  return Math.max(seuilDe(p) * 2, 1);
};

export const listeACommander = (produits = [], quantites = {}) =>
  (produits || [])
    .filter(aReassortir)
    .slice()
    .sort(avantDans)
    .map((p) => ({
      id: p.id,
      nom: p.nom || "(sans nom)",
      marque: p.marque || "",
      quantite: quantiteACommander(p, quantites),
      stock: p.stock || 0,
      rupture: (p.stock || 0) <= 0,
      prix_achat: p.prix_achat || 0,
    }));

/* Le message. Deux choses y comptent plus que la mise en forme :

   1. LES RUPTURES SONT MARQUÉES. Celui qui reçoit la liste doit
      savoir ce qui est déjà épuisé — sinon il livre dans l'ordre qui
      l'arrange et la boutique reste sans son article qui part le
      mieux.
   2. LA MARQUE SUIT LE NOM quand elle existe. Deux articles peuvent
      porter le même nom sous des marques différentes ; sans elle, le
      fournisseur livre l'autre. */
export const messageACommander = (lignes = [], boutiqueNom = "", dateDuJour = "") => {
  if (!lignes.length) return "";
  const corps = lignes.map((l) => {
    const nom = l.marque ? `${l.nom} (${l.marque})` : l.nom;
    return `• ${l.quantite}x ${nom}${l.rupture ? " — RUPTURE" : ""}`;
  }).join("\n");
  const ruptures = lignes.filter((l) => l.rupture).length;
  const pied = ruptures
    ? `\n\n${lignes.length} article(s), dont ${ruptures} en rupture totale.`
    : `\n\n${lignes.length} article(s) à racheter.`;
  return `*À COMMANDER* — ${boutiqueNom || "notre boutique"}\n${dateDuJour}\n\n${corps}${pied}`;
};

