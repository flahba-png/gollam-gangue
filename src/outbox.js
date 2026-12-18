// File d'attente persistante des opérations faites hors-ligne.
// Stockée dans localStorage pour survivre à une fermeture de l'app.
const KEY = "gangue_outbox";

export const lireOutbox = () => {
  try { return JSON.parse(localStorage.getItem(KEY)) || []; }
  catch { return []; }
};

/* L'ÉCRITURE PEUT ÉCHOUER, ET C'EST UNE VENTE QUI DISPARAÎT.

   fallback.js et idempotence.js protègent tous deux leur setItem contre un
   stockage plein. Celui-ci ne le faisait pas — et c'est le seul dont la
   perte coûte une vente.

   Ce n'est pas théorique : cache.js documente la limite d'environ 5 Mo et la
   remplit volontairement pour permettre le travail hors-ligne. Le cache
   sature, et la vente suivante faite sans réseau ne rentre pas en file. Avant
   ce correctif, setItem levait une exception qui remontait hors de la mise en
   file : pas de message « mise en file », pas de bip, et une vente qui n'a
   jamais existé.

   On renvoie donc si l'écriture a tenu, pour que l'écran puisse le dire. */
const ecrire = (arr) => {
  try { localStorage.setItem(KEY, JSON.stringify(arr)); return true; }
  catch { return false; }
};

// Ajoute une opération à la file.
// → { ok: true, taille } si elle est bien en file ; { ok: false } sinon.
export const ajouterOutbox = (item) => {
  const a = lireOutbox();
  a.push(item);
  if (!ecrire(a)) return { ok: false, taille: a.length - 1 };
  return { ok: true, taille: a.length };
};

export const retirerOutbox = (id) => {
  ecrire(lireOutbox().filter((x) => x.id !== id));
};

export const tailleOutbox = () => lireOutbox().length;
