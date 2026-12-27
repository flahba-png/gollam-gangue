// Traduire les pannes de la carte en français. Hors du composant :
// un fichier de composants n'exporte que des composants, sinon le
// rechargement à chaud de Vite cesse de fonctionner.

/* ─── DIRE LA PANNE EN FRANÇAIS — 27 décembre 2026 ───

   MapLibre remonte ses pannes telles que le réseau les lui donne :
   « bad response code: 503 ». Le patron l'a vu en plein écran sur la
   carte, et ce code ne lui apprend rien.

   Le 503 a ici une cause précise et une seule : le Worker répond
   « Le stockage des cartes n'est pas configuré » tant que le seau R2
   n'est pas branché. C'est un état connu et attendu — les fonds de
   carte pèsent 700 Mo et n'ont pas encore été envoyés — pas une
   panne. On le dit donc comme tel, et on dit quoi faire.

   Les autres codes sont traduits aussi, parce qu'une carte muette
   envoie chercher la panne pendant une heure. */
export const enClair = (brut, defaut = "La carte n'a pas pu se charger.") => {
  const m = String(brut || "");
  if (!m) return defaut;
  if (/\b503\b/.test(m) || /stockage des cartes/i.test(m)) {
    return "Les fonds de carte ne sont pas encore envoyés. Les points des boutiques restent exacts, c'est le décor qui manque.";
  }
  if (/\b404\b/.test(m)) {
    return "Un fichier de fond de carte est introuvable sur le serveur.";
  }
  if (/\b40[13]\b/.test(m)) {
    return "Le serveur refuse de donner les fonds de carte.";
  }
  if (/Failed to fetch|NetworkError|ERR_INTERNET/i.test(m)) {
    return "Pas de réseau : les fonds de carte n'ont pas pu être chargés.";
  }
  if (/WebGL|webgl/.test(m)) {
    return "Cet appareil ne peut pas afficher la carte : il lui manque WebGL.";
  }
  return m;
};
