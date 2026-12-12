// ============================================================
// SESSION DE SECOURS — ouvrir l'app sans réseau
// ============================================================
//
// Trouvée le 12 décembre 2026, signalée par l'usage : « pourquoi quand on
// ouvre Gollam sans activer les données internet, ça ouvre sur l'écran de
// connexion comme au début ? »
//
// Ce qui se passait :
//
// La session Supabase contient deux jetons. Le jeton d'ACCÈS expire au bout
// d'une heure ; le jeton de RENOUVELLEMENT sert à en obtenir un neuf, et
// cela demande le réseau.
//
// À l'ouverture, `getSession()` lit la session sur l'appareil. Si le jeton
// d'accès a expiré — c'est-à-dire dès qu'on rouvre l'app plus d'une heure
// après l'avoir fermée, donc presque toujours — la librairie tente le
// renouvellement. Sans données, l'appel échoue et elle répond
// `session: null` accompagné d'une erreur réseau.
//
// L'app lisait ce `null`, en concluait que personne n'était connecté, et
// affichait l'écran de connexion.
//
// Conséquence, et c'est tout l'intérêt de ce fichier : le mode hors-ligne
// ne servait JAMAIS. Les 180 jours d'historique, les totaux, le stock en
// cache n'étaient atteignables qu'avec du réseau au moment de l'ouverture —
// exactement quand on n'a pas besoin du cache. Un commerçant d'une zone mal
// couverte n'a jamais vu son stock hors ligne.
//
// Pourquoi lire le stockage à la main est sûr ici :
//
// La librairie EFFACE la session quand le serveur la rejette vraiment
// (déconnexion ailleurs, mot de passe changé, jeton révoqué). Elle ne la
// garde que lorsque l'échec est réseau. Donc si on retrouve quelque chose
// dans le stockage après un `null`, c'est que la session est encore
// légitime — simplement impossible à rafraîchir maintenant.
//
// Et sur un appareil protégé par un code, la session en clair n'est pas sur
// le disque (voir verrou.js) : on ne retrouve rien, l'écran de code
// s'affiche, et c'est voulu. On n'affaiblit pas le verrou.

// Supabase écrit sous `sb-<reference-du-projet>-auth-token`. On balaie plutôt
// que de recomposer la clé : une version de la librairie qui changerait le
// format nous laisserait sinon avec une clé introuvable, donc un écran de
// connexion de retour en silence.
const CLE_AUTH = /^sb-.*-auth-token$/;

// Une session utilisable doit avoir de quoi identifier la personne ET de quoi
// se renouveler plus tard. Il manque un de ces morceaux, on ne s'en sert pas :
// ouvrir l'app sur une session mutilée serait pire qu'un écran de connexion.
const utilisable = (s) =>
  !!s && typeof s === "object"
  && typeof s.access_token === "string" && s.access_token.length > 0
  && typeof s.refresh_token === "string" && s.refresh_token.length > 0
  && !!s.user?.id;

// Lit la session que Supabase a laissée sur l'appareil.
// `stockage` est injectable pour les tests.
export const sessionStockee = (stockage) => {
  const s = stockage || (typeof localStorage === "undefined" ? null : localStorage);
  if (!s) return null;
  try {
    for (let i = 0; i < s.length; i += 1) {
      const cle = s.key(i);
      if (!cle || !CLE_AUTH.test(cle)) continue;
      const brut = s.getItem(cle);
      if (!brut) continue;
      const lu = JSON.parse(brut);
      // Selon la version, le jeton est à la racine ou sous `currentSession`.
      const session = utilisable(lu) ? lu : (utilisable(lu?.currentSession) ? lu.currentSession : null);
      if (session) return session;
    }
  } catch {
    // Stockage illisible ou JSON abîmé : on ne devine pas, on laisse
    // l'écran de connexion faire son travail.
    return null;
  }
  return null;
};

// Faut-il se replier sur la session stockée ?
//
// Seulement quand `getSession()` n'a rien rendu ET que la cause ressemble à
// une absence de réseau. Si la base a répondu « non », il n'y a rien dans le
// stockage de toute façon — mais on ne veut pas que ce repli devienne un
// chemin ordinaire : il doit rester la réponse à une coupure.
const causeReseau = (erreur) => {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  if (!erreur) return false;
  const nom = String(erreur.name || "");
  const msg = String(erreur.message || erreur).toLowerCase();
  if (/retryable/i.test(nom)) return true;
  if (nom === "AbortError" || nom === "TimeoutError") return true;
  return /failed to fetch|network|timeout|abort|load failed/.test(msg);
};

// Le point d'entrée utilisé par App.jsx.
// Renvoie la session à utiliser, ou null s'il faut vraiment se connecter.
export const sessionDeSecours = (erreur, stockage) => {
  if (!causeReseau(erreur)) return null;
  return sessionStockee(stockage);
};
