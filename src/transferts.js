/* ════════════════════════════════════════════════════════════
   LES TRANSFERTS QUI ATTENDENT — UNE SEULE DÉFINITION

   30 décembre 2026, revue de cohérence. Le même défaut que la
   pastille des crédits, trouvé le même soir : la cloche et l'écran
   répondaient chacun de leur côté à la question « qu'est-ce qui
   attend d'être réceptionné ? ».

   LA PASTILLE comptait les transferts destinés à la BOUTIQUE ACTIVE,
   toujours, sans regarder la vue.
   L'ÉCRAN, en vue « toutes les boutiques », liste ceux de TOUTES les
   boutiques.

   Donc en vue globale la cloche pouvait afficher 1, ou 0, pendant que
   cinq transferts attendaient ailleurs. De la marchandise dort entre
   deux boutiques — sortie d'un stock, pas encore entrée dans l'autre —
   et rien ne le signalait.

   C'est le pire cas de ce genre de divergence : les deux autres
   pastilles (réassort, crédits) annoncent du travail à faire ; celle-ci
   annonce de la MARCHANDISE EN L'AIR. Un chiffre trop bas la laisse
   dormir indéfiniment.
   ════════════════════════════════════════════════════════════ */

export const EN_ATTENTE = "en_attente";

/* Ce qui attend d'être réceptionné, dans la vue où l'on se trouve.

   `vueGlobale` n'est pas un détail d'affichage : il change la question.
   Sur une boutique, « ce qui m'attend, moi ». Sur toutes, « ce qui
   attend quelque part ». La pastille et l'écran doivent poser la MÊME,
   et c'est pour ça qu'elle est écrite une fois. */
export const receptionsEnAttente = (transferts = [], { boutiqueId = null, vueGlobale = false } = {}) => {
  const tous = (transferts || []).filter(t => t?.statut === EN_ATTENTE);
  if (vueGlobale) return tous;
  if (!boutiqueId) return [];
  return tous.filter(t => t.dest_id === boutiqueId);
};

export const compterReceptionsEnAttente = (transferts = [], contexte = {}) =>
  receptionsEnAttente(transferts, contexte).length;
