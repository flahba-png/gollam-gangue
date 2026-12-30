/* ════════════════════════════════════════════════════════════
   QUI ME DOIT ENCORE DE L'ARGENT — UNE SEULE DÉFINITION

   30 décembre 2026. « Quand le nombre de crédits augmente, ça
   augmente. Mais quand les crédits sont réglés, ça ne diminue pas. »

   Il avait raison, et la cause tient en une ligne : la pastille
   comptait `credits.length`, soit TOUTES les fiches jamais créées.
   Depuis le 27 décembre, une dette remboursée n'est plus effacée —
   elle reste avec `reste_a_payer` à zéro, parce que l'historique des
   dettes est le dossier du client : qui a payé, qui a traîné, qui
   mérite crédit la prochaine fois. On ne le jette pas.

   L'écran Crédits le savait et écartait les fiches soldées. La
   pastille, elle, ne le savait pas. Deux calculs pour la même
   question, et c'est toujours ainsi qu'on obtient 12 d'un côté et 11
   de l'autre.

   D'où ce fichier : UNE définition, importée par les deux. Le jour où
   la règle changera — un acompte partiel, une dette annulée — elle
   changera à un seul endroit, et la pastille ne pourra pas rester en
   arrière.
   ════════════════════════════════════════════════════════════ */

/* Une fiche compte tant qu'il reste quelque chose à payer.

   `> 0` et non `!== 0` : un `reste_a_payer` négatif voudrait dire que
   le client a versé plus que sa dette. Ce n'est pas une dette, c'est
   une erreur de saisie ou un avoir — dans les deux cas le commerçant
   n'a rien à réclamer, et la pastille ne doit pas l'appeler à relancer
   quelqu'un qui ne lui doit rien. */
export const estOuverte = (fiche) => Number(fiche?.reste_a_payer || 0) > 0;

/* Les fiches encore dues. C'est la liste que l'écran affiche. */
export const dettesOuvertes = (fiches = []) =>
  (fiches || []).filter(estOuverte);

/* Ce que la pastille montre. Volontairement tiré de la MÊME liste que
   l'écran, et non recompté à part : c'est tout l'intérêt du fichier. */
export const compterDettesOuvertes = (fiches = []) =>
  dettesOuvertes(fiches).length;

/* Ce qu'on doit encore au total, toutes fiches confondues. */
export const totalDettesOuvertes = (fiches = []) =>
  dettesOuvertes(fiches).reduce((s, c) => s + Number(c.reste_a_payer || 0), 0);
