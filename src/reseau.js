// Tout ce qui concerne un réseau FAIBLE — pas un réseau absent.
//
// Le téléphone dit « j'ai du réseau » dès qu'une antenne répond, même si
// rien ne passe. C'est le cas le plus courant sur le terrain, et c'est le
// plus dangereux : l'app croit être en ligne, attend indéfiniment, et le
// vendeur reste devant « Enregistrement… ».

// Au-delà, on arrête d'attendre. 15 s est long pour un humain, mais court
// pour une 2G qui finit par passer : en dessous, on jetterait des écritures
// qui auraient abouti.
export const DELAI_MAX = 15000;

// Enveloppe `fetch` avec un délai maximum. Utilisée par le client Supabase,
// donc par TOUTES les requêtes de l'app.
export const fetchAvecDelai = (delai = DELAI_MAX) => (url, options = {}) => {
  // Si l'appelant gère déjà son propre abandon, on ne s'en mêle pas.
  if (options.signal) return fetch(url, options);
  const ctrl = new AbortController();
  const minuteur = setTimeout(() => ctrl.abort(), delai);
  return fetch(url, { ...options, signal: ctrl.signal })
    .finally(() => clearTimeout(minuteur));
};

// Cette erreur vient-elle du réseau (donc : réessayable plus tard), ou la
// base a-t-elle refusé l'opération (donc : la rejouer ne servirait à rien) ?
//
// La distinction décide du sort d'une vente : une panne réseau part en file
// d'attente, un refus de la base doit être montré au vendeur tout de suite.
export const estPanneReseau = (err) => {
  if (!err) return false;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  const nom = String(err.name || "");
  const msg = String(err.message || err.err || err).toLowerCase();
  const code = String(err.code || "");
  if (nom === "AbortError" || nom === "TimeoutError") return true;
  // PostgREST renvoie un code SQL quand c'est la base qui refuse ; une
  // coupure, elle, ne produit aucun code.
  if (/^(PGRST|2|4|5)\d/.test(code) && code !== "") return false;
  return /failed to fetch|network|networkerror|timeout|abort|load failed|connexion|réseau|signal/.test(msg);
};
