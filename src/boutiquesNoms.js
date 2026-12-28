/* QUAND DEUX BOUTIQUES PORTENT LE MÊME NOM.

   28 décembre 2026. Un commerçant tenait quatre établissements tous
   nommés « SUTURA GROUP » — le nom de l'entreprise, pas celui du
   magasin. Ce qui les distinguait vraiment, la ville, était écrit en
   gris, en 11 px, derrière un point médian.

   Conséquence vécue : son oncle ouvrait une boutique vide en croyant
   ouvrir celle de Duékoué, et concluait que ses ventes avaient disparu.
   Deux jours perdus à chercher une panne qui n'existait pas.

   La règle : si un nom revient plusieurs fois dans la liste, ce n'est
   plus le nom qui identifie la boutique — c'est la ville. On la fait
   passer au premier plan POUR CES BOUTIQUES-LÀ seulement. Un commerçant
   qui a une seule boutique par nom ne voit aucun changement. */

// Noms portés par plus d'une boutique de la liste. Comparaison insensible
// à la casse et aux espaces en trop : « ISSIA » et « Issia  » sont le même
// nom pour un œil humain, et c'est l'œil humain qu'on protège.
export const nomsEnDoublon = (boutiques) => {
  const compte = new Map();
  (boutiques || []).forEach(b => {
    const cle = String(b?.nom || "").trim().toLowerCase();
    if (!cle) return;
    compte.set(cle, (compte.get(cle) || 0) + 1);
  });
  const doublons = new Set();
  compte.forEach((n, cle) => { if (n > 1) doublons.add(cle); });
  return doublons;
};

// Faut-il mettre la ville en avant pour cette boutique ?
export const villeEnAvant = (boutique, doublons) => {
  const cle = String(boutique?.nom || "").trim().toLowerCase();
  if (!cle || !doublons || !doublons.has(cle)) return false;
  // Sans ville, rien à mettre en avant : on garde le nom seul plutôt que
  // d'afficher une ligne vide qui n'aiderait personne.
  return !!String(boutique?.ville || "").trim();
};
