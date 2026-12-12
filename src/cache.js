// Cache local (localStorage) des données métier, pour consultation hors-ligne.
// On stocke le dernier instantané réussi par "périmètre" (boutique ou vue globale).
const cle = (scope) => `gollam_cache_${scope}`;

/* COMBIEN DE LIGNES D'HISTORIQUE ON GARDE HORS LIGNE.

   Tant que le chargement était plafonné à 1 000 lignes par PostgREST,
   le cache ne pouvait pas déborder. Depuis qu'on lit TOUT (pagination.js),
   un commerçant actif a des dizaines de milliers d'opérations : le
   JSON dépasse le quota de localStorage — environ 5 Mo — et setItem
   lève une erreur. Elle était avalée en silence : le mode hors-ligne
   cessait simplement d'être mis à jour, sans que personne le sache.

   On écourte donc VOLONTAIREMENT, et seulement les lignes affichées.
   L'historique arrive trié du plus récent au plus ancien : on garde le
   début, c'est-à-dire ce qu'un commerçant consulte hors ligne.

   LES TOTAUX, EUX, NE SONT PAS ÉCOURTÉS. Ils sont calculés sur la
   totalité avant l'écriture et rangés dans le cache. Sans cela, le
   hors-ligne les recalculerait sur les lignes gardées et afficherait un
   chiffre d'affaires amputé — on aurait remplacé un mensonge par un
   autre. */
export const LIGNES_CACHE_MAX = 3000;

export const ecourterPourCache = (data) => {
  const h = data.historique || [];
  if (h.length <= LIGNES_CACHE_MAX) return data;
  return { ...data, historique: h.slice(0, LIGNES_CACHE_MAX), _ecourte: h.length };
};

/* Renvoie true si l'instantané est bien écrit. L'appelant peut le dire
   au commerçant : un hors-ligne qui ne se met plus à jour en silence
   est exactement le genre de panne qu'on ne découvre qu'au mauvais
   moment, sans réseau. */
export const sauverCache = (scope, data) => {
  try {
    localStorage.setItem(cle(scope), JSON.stringify({ ...ecourterPourCache(data), _ts: Date.now() }));
    return true;
  } catch {
    /* Quota dépassé, ou stockage refusé (navigation privée). On tente
       un instantané réduit : mieux vaut un hors-ligne partiel que pas
       de hors-ligne du tout. */
    try {
      localStorage.setItem(cle(scope), JSON.stringify({
        ...data, historique: (data.historique || []).slice(0, 300), _ts: Date.now(), _reduit: true,
      }));
      return true;
    } catch { return false; }
  }
};

export const lireCache = (scope) => {
  try { const s = localStorage.getItem(cle(scope)); return s ? JSON.parse(s) : null; } catch { return null; }
};

// Libellé "il y a X" pour informer l'utilisateur de la fraîcheur des données en cache
export const ageCache = (ts) => {
  if (!ts) return "";
  const min = Math.floor((Date.now() - ts) / 60000);
  if (min < 1) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `il y a ${h} h`;
  return `il y a ${Math.floor(h / 24)} j`;
};
