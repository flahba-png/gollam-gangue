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
