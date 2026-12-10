/* ===== Les codes d'activation =====

   Le commerçant paie comme il veut — Wave, espèces, un revendeur au marché —
   puis tape un code dans l'app, et son abonnement s'ouvre tout seul. Aucun
   agrégateur, aucun RCCM, aucune commission, et ça marche dans tous les pays.

   Décidé avec le patron le 10 déc. 2026, après avoir établi qu'un paiement
   réellement automatique exige une société enregistrée qu'il n'a pas encore.

   L'ALPHABET ÉVITE LES CARACTÈRES QUI SE CONFONDENT. Pas de O ni de 0, pas
   de I, de L ni de 1. Un code se lit au téléphone, se recopie sur un bout
   de papier, se tape sur un clavier de téléphone en plein marché : chaque
   confusion possible est un client bloqué et un appel pour toi. */
export const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // 31 caractères

export const LONGUEUR = 8;

/* 31^8 ≈ 850 milliards de combinaisons. Même en essayant un code par
   seconde sans interruption, il faudrait des milliers d'années pour en
   trouver un au hasard — et la base refuse de toute façon après 10 échecs
   dans l'heure. */
export const COMBINAISONS = Math.pow(ALPHABET.length, LONGUEUR);

// Tirage réellement aléatoire. Math.random() ne convient pas : ses suites
// sont prévisibles, et un code deviné est un abonnement volé.
const tirer = (n) => {
  const source = globalThis.crypto;
  const octets = new Uint32Array(n);
  source.getRandomValues(octets);
  let sortie = "";
  for (let i = 0; i < n; i++) sortie += ALPHABET[octets[i] % ALPHABET.length];
  return sortie;
};

// Affiché en deux groupes : « GLM-4K7P-9XQ2 » se dicte et se recopie
// bien mieux qu'une suite de huit caractères collés.
export const formater = (brut) =>
  `GLM-${brut.slice(0, 4)}-${brut.slice(4, 8)}`;

export const genererUn = () => formater(tirer(LONGUEUR));

// Un lot, sans doublon interne. Le tirage est large, mais deux codes
// identiques dans le même lot seraient un bug silencieux : l'un des deux
// clients se verrait refuser son code sans comprendre.
export const genererLot = (combien) => {
  const vus = new Set();
  while (vus.size < combien) vus.add(genererUn());
  return [...vus];
};

/* La base accepte le code tapé en minuscules, avec ou sans tirets. On
   normalise aussi côté app pour que l'affichage et l'envoi concordent. */
export const nettoyer = (saisi) =>
  String(saisi || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

// Message adressé au commerçant, pas au développeur : il doit savoir quoi
// faire ensuite, pas quelle erreur s'est produite.
export const MESSAGES = {
  non_connecte: "Reconnecte-toi, puis réessaie.",
  format: "Ce code est trop court. Vérifie que tu l'as recopié en entier.",
  inconnu: "Ce code n'existe pas. Vérifie les caractères, ou demande-nous.",
  deja_utilise: "Ce code a déjà servi. Si ce n'est pas toi, écris-nous.",
  trop_d_essais: "Trop d'essais. Attends une heure, ou écris-nous sur WhatsApp.",
  reseau: "Pas de réseau. Réessaie dès que ça revient — ton code reste valable.",
};

export const messageErreur = (code) => MESSAGES[code] || MESSAGES.inconnu;

/* Recharger après activation, plutôt que de demander au commerçant de le
   faire : il vient de payer, il ne doit pas avoir de manœuvre à
   comprendre. Isolé ici pour être remplaçable dans les tests — window
   .location.reload ne peut pas être redéfini sous jsdom. */
export const rechargerApp = () => {
  if (typeof window !== "undefined" && window.location) window.location.reload();
};
