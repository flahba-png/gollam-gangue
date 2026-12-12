/* ===== Lire TOUTES les lignes, par tranches =====

   PostgREST plafonne chaque requête à 1 000 lignes et NE LE DIT PAS.
   La réponse d'une table de 4 000 lignes est indistinguable de celle
   d'une table de 1 000 : même forme, aucune erreur, aucun indicateur.

   La sauvegarde avait déjà été réparée (sauvegarde.js). Le CHARGEMENT
   DE L'APPLICATION, lui, ne l'était pas :

     · produits, triés par nom : au-delà de 1 000 articles, tout ce qui
       vient après la lettre « P » n'existait plus. Invisible au stock,
       absent du réassort, invendable.
     · historique sur 180 jours : dix opérations par jour font 1 800
       lignes. Bénéfices, statistiques et clôtures étaient donc calculés
       sur une partie des ventes.
     · credits, sans aucun tri : 1 000 dettes au hasard. Une créance
       pouvait disparaître de l'écran.

   Rien ne s'affichait. Les écrans avaient l'air normaux.

   POURQUOI UNE FONCTION PLUTÔT QU'UN REQUÊTEUR. `lireTranches` dans
   sauvegarde.js fait toujours la même requête : select("*") filtré sur
   boutique_id. Ici chaque lecture a ses propres filtres — colonnes
   choisies, tri, date minimale, filtre sur le propriétaire. On reçoit
   donc une FONCTION qui fabrique la requête, appelée à chaque tranche :
   un constructeur PostgREST ne se consomme qu'une fois, le réutiliser
   échoue.

   ET SURTOUT : QUAND ON COUPE, ON LE DIT. C'est tout le défaut qu'on
   répare. Une borne haute reste nécessaire — un téléphone d'entrée de
   gamme ne tient pas 200 000 lignes en mémoire — mais si on l'atteint,
   on renvoie `tronque: true` pour que l'écran le dise au commerçant.
   Couper en silence serait refaire le bug avec un autre nombre. */

export const PAR_TRANCHE = 1000;

// Au-delà, on arrête et on le signale. Large pour ne jamais gêner un
// commerçant réel, assez bas pour ne pas faire tomber un petit téléphone.
export const MAX_LIGNES = 20000;

export const lireTout = async (construire, options = {}) => {
  const parTranche = options.parTranche || PAR_TRANCHE;
  const maxLignes = options.maxLignes || MAX_LIGNES;
  const tout = [];

  for (let debut = 0; debut < maxLignes; debut += parTranche) {
    const fin = Math.min(debut + parTranche, maxLignes) - 1;
    const attendues = fin - debut + 1;

    const { data, error } = await construire().range(debut, fin);
    /* On rend ce qu'on a DÉJÀ lu avec l'erreur. Une coupure réseau à la
       troisième tranche ne doit pas jeter les deux premières : l'appelant
       choisit d'afficher un cache, un avertissement, ou les deux. */
    if (error) return { data: tout, error, tronque: false };

    tout.push(...(data || []));
    // Une tranche incomplète signifie qu'il n'y a plus rien après.
    if (!data || data.length < attendues) return { data: tout, error: null, tronque: false };
  }

  return { data: tout, error: null, tronque: true };
};
