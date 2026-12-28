// Cache local (localStorage) des données métier, pour consultation hors-ligne.
// On stocke le dernier instantané réussi par "périmètre" (boutique ou vue globale).
const PREFIXE = "gollam_cache_";
const cle = (scope) => `${PREFIXE}${scope}`;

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

/* ══════════════════════════════════════════════════════════════════
   ON N'EMPORTE PAS LA FACTURE ENTIÈRE — 27 décembre 2026.

   Vu sur le terrain : « ⚠️ Mémoire du téléphone pleine : la
   consultation hors-ligne n'est plus à jour », sur un catalogue de
   487 articles.

   Le poids ne venait ni du catalogue ni des dettes. Il venait de
   `details_facture` : chaque opération emportait le DÉTAIL COMPLET de
   sa facture, ligne par ligne, avec le nom, la quantité, le prix
   unitaire et le total de chaque article. Une vente de cinq articles
   pèse ainsi dix fois sa ligne d'historique. Sur six mois
   d'opérations, c'est l'essentiel des mégaoctets.

   Or ce détail ne sert à rien hors ligne. Ce qu'on en affiche sans
   réseau — le texte de l'opération, son montant, le nom du client,
   celui du vendeur — tient dans quelques champs. Le reste ne sert
   qu'à imprimer un reçu, faire un retour ou corriger une vente :
   trois gestes qui ÉCRIVENT, donc qui réclament le réseau.

   On garde donc une liste de champs choisis, et rien d'autre. C'est
   une liste de ce qu'on GARDE et non de ce qu'on jette : un champ
   lourd ajouté demain au détail des factures n'entrera pas dans le
   cache par surprise.
   ══════════════════════════════════════════════════════════════════ */
export const CHAMPS_FACTURE_GARDES = [
  "client",        // le nom s'affiche dans la liste et sur les reçus
  "clientPhone",   // relancer un client sans réseau
  "client_phone",
  "article",        // le résumé court : « 2x Capot, 1x Cylindre »
  "total",
  "reste",          // ce qu'il reste à payer sur une vente à crédit
  "type",           // « Vente à Crédit », « Retour / Avoir »…
  "beneficiaire",   // à qui la dépense a profité
  "dette_reduite",  // de combien un retour a baissé la dette
  "credit_id",      // la fiche de crédit visée
  "document",       // le numéro du bon de vente
];

export const alegerFacture = (df) => {
  if (!df || typeof df !== "object") return df;
  const sortie = {};
  for (const k of CHAMPS_FACTURE_GARDES) {
    if (df[k] !== undefined) sortie[k] = df[k];
  }
  /* On marque ce qui a été laissé derrière. Sans ce repère, un écran
     lisant le cache croirait à une vente sans articles — et non à une
     vente dont on n'a pas emporté le détail. C'est la différence entre
     « il n'y a rien » et « je ne sais pas », et elle compte. */
  if (Array.isArray(df.lignes) && df.lignes.length) sortie._detailAbsent = true;
  return sortie;
};

export const alegerPourCache = (data) => {
  const h = data.historique || [];
  if (!h.length) return data;
  return { ...data, historique: h.map(o => (o?.details_facture ? { ...o, details_facture: alegerFacture(o.details_facture) } : o)) };
};

export const ecourterPourCache = (data) => {
  const h = data.historique || [];
  if (h.length <= LIGNES_CACHE_MAX) return data;
  return { ...data, historique: h.slice(0, LIGNES_CACHE_MAX), _ecourte: h.length };
};

/* ON RÉTRÉCIT PAR PALIERS, PLUS PAR UNE FALAISE.

   Avant, l'écriture tentait 3 000 lignes puis retombait d'un coup à
   300. Entre les deux il y a pourtant beaucoup de place : un téléphone
   qui refuse 3 000 lignes en accepte souvent 1 500. Le commerçant
   perdait cinq mois de consultation hors ligne pour rien.

   On descend donc marche par marche, et on s'arrête à la première qui
   passe. */
export const PALIERS = [LIGNES_CACHE_MAX, 1500, 700, 300, 120, 40, 0];

/* Renvoie true si l'instantané est bien écrit. L'appelant peut le dire
   au commerçant : un hors-ligne qui ne se met plus à jour en silence
   est exactement le genre de panne qu'on ne découvre qu'au mauvais
   moment, sans réseau. */
export const sauverCache = (scope, data) => {
  const base = alegerPourCache(data);
  const tout = base.historique || [];

  const essayer = (n) => {
    const paquet = { ...base, historique: tout.slice(0, n), _ts: Date.now() };
    if (tout.length > n) { paquet._ecourte = tout.length; paquet._reduit = n < LIGNES_CACHE_MAX; }
    try { localStorage.setItem(cle(scope), JSON.stringify(paquet)); return true; } catch { return false; }
  };

  for (const n of PALIERS) {
    if (essayer(n)) return true;
  }

  /* Dernier recours : l'ANCIEN instantané occupe peut-être justement la
     place qui manque. On le retire et on retente le plus petit palier.
     On ne le fait qu'ici, en tout dernier : effacer d'abord aurait
     laissé le commerçant sans aucun hors-ligne à la moindre erreur
     passagère. */
  try { localStorage.removeItem(cle(scope)); } catch { /* stockage refusé */ }
  if (essayer(0)) return true;

  /* ET SI ÇA NE SUFFIT TOUJOURS PAS : LES AUTRES BOUTIQUES.
     28 décembre 2026, sur une capture d'écran du terrain.

     L'escalier ci-dessus ne vide que l'instantané qu'il est en train
     d'écrire. Or chaque boutique a le sien, plus la vue globale : un
     patron qui en tient quatre occupe cinq instantanés, et celui qu'il
     regarde ne pèse qu'un cinquième du problème. Le message
     « mémoire pleine » tombait alors qu'on avait déjà tout rogné —
     jusqu'à ZÉRO ligne d'historique — sur le seul qui ne gênait pas.

     On évince donc les instantanés des boutiques qu'on ne regarde PAS.
     Ils se reconstruisent tout seuls au prochain passage sur ces
     boutiques, avec le réseau : on ne perd rien d'irremplaçable, alors
     qu'un hors-ligne périmé sur la boutique OUVERTE se paie à la
     caisse, sans réseau, au mauvais moment. */
  try {
    const miens = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(PREFIXE) && k !== cle(scope)) miens.push(k);
    }
    for (const k of miens) {
      try { localStorage.removeItem(k); } catch { /* ignorer */ }
      if (essayer(0)) return true;
    }
  } catch { /* stockage refusé : rien de plus à tenter */ }

  return false;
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
