/* ════════════════════════════════════════════════════════════
   QUAND UN ÉCRAN N'ARRIVE PAS À SE CHARGER — 31 décembre 2026

   Trouvé en branchant la lecture des plantages du terrain : 13 des 22
   groupes d'erreurs des 7 derniers jours étaient la MÊME chose, et la
   seule à toucher plus d'un compte.

     'text/html' is not a valid JavaScript MIME type for module
     script '.../assets/Admin-NsajSNys.js'
     Failed to fetch dynamically imported module: .../Cloture-BKGUlzsT.js

   CE QUI SE PASSE. Chaque écran est chargé à la demande, dans un
   fichier dont le nom porte l'empreinte du build. Un déploiement change
   ces empreintes. Un commerçant qui avait l'application ouverte garde
   l'ancienne page en mémoire : quand il appuie sur Clôture, son
   téléphone réclame un fichier qui n'existe plus. Cloudflare répond par
   la page d'accueil — du HTML là où il attendait du JavaScript — et
   l'écran reste bloqué.

   Écrans touchés sur 7 jours : Clôture 6 fois, Admin 3, Fournisseurs 2,
   Équipe 1. Toujours juste après un déploiement.

   POURQUOI PERSONNE NE L'A SIGNALÉ. L'écran ne s'ouvre pas, le
   commerçant referme, il réessaie plus tard, ça remarche. Il n'appelle
   pas. C'est exactement le défaut qu'on ne découvre qu'en regardant les
   plantages — et il reparaîtra à chaque déploiement tant qu'il n'y a
   rien pour le rattraper.
   ════════════════════════════════════════════════════════════ */
import { versionServie } from "./signalement";

/* Les formes que prend ce défaut selon le navigateur. On vise des
   phrases ENTIÈRES et non « failed to fetch » tout court : une simple
   coupure de réseau donne aussi « Failed to fetch », et recharger pour
   ça n'arrangerait rien. */
const MOTIFS = [
  "dynamically imported module",        // Chrome, Firefox
  "valid javascript mime type",         // Chrome : le HTML servi à la place du JS
  "importing a module script failed",   // Safari
  "error loading dynamically imported", // variantes
  "unable to preload css",
];

export const estMorceauManquant = (err) => {
  const t = `${err?.message || ""} ${err?.name || ""}`.toLowerCase();
  if (!t.trim()) return false;
  return MOTIFS.some((m) => t.includes(m));
};

/* LA CLÉ PORTE LA VERSION, ET C'EST TOUT LE TRUC.

   On ne recharge qu'UNE fois — sinon un vrai problème de réseau ferait
   tourner l'application en rond, ce qui serait pire que le mal.

   Mais « une fois » ne peut pas vouloir dire « une fois pour toutes » :
   il y aura d'autres déploiements. La clé porte donc l'empreinte du
   build servi. Si le rechargement a bien apporté la nouvelle version,
   la clé change et un prochain déploiement pourra rattraper à son tour.
   Si le rechargement a resservi la MÊME version — le cache n'a pas
   bougé — la clé est identique, on ne recharge pas une deuxième fois et
   on laisse le filet d'erreur afficher son écran avec son bouton. */
const cleDeSession = () => `gollam_morceau_${versionServie()}`;

const dejaTente = (store) => {
  try { return Boolean(store?.getItem(cleDeSession())); } catch { return false; }
};

const noterLaTentative = (store) => {
  try { store?.setItem(cleDeSession(), "1"); } catch { /* mode privé : tant pis */ }
};

/* Recharger ne suffit pas toujours : le service worker peut resservir
   la même page d'accueil depuis son cache, avec les mêmes vieilles
   empreintes — et on retomberait sur le même fichier manquant. On lui
   demande donc de se mettre à jour, puis on vide les caches pour que la
   page d'accueil soit reprise du réseau.

   C'est lourd — quelques centaines de kilo-octets à retélécharger. Mais
   ça n'arrive qu'une fois par déploiement et par appareil, et
   l'alternative est un écran qui ne s'ouvre pas. */
export const rafraichir = async ({ nav, caches: cachesApi, loc } = {}) => {
  const n = nav || (typeof navigator !== "undefined" ? navigator : null);
  const c = cachesApi || (typeof caches !== "undefined" ? caches : null);
  const l = loc || (typeof location !== "undefined" ? location : null);
  try {
    if (n?.serviceWorker?.getRegistrations) {
      const regs = await n.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.update?.()));
    }
  } catch { /* on continue : vider le cache suffit souvent */ }
  try {
    if (c?.keys) {
      const noms = await c.keys();
      await Promise.all(noms.map((x) => c.delete(x)));
    }
  } catch { /* idem */ }
  try { l?.reload(); } catch { /* rien à faire de plus */ }
};

/* L'emballage posé autour de chaque `import()` d'écran.

   Il ne change rien quand tout va bien : il ne fait quelque chose que
   si le chargement échoue, et seulement pour ce défaut-là. Une vraie
   erreur de code dans l'écran passe donc au filet d'erreur comme
   avant — on ne recharge pas la page pour cacher un bug. */
export const morceau = (importer, nom = "", outils = {}) => () =>
  importer().catch((err) => {
    const store = outils.store || (typeof sessionStorage !== "undefined" ? sessionStorage : null);
    if (!estMorceauManquant(err)) throw err;
    /* Le nom de l'écran dans la console : « Cloture-BKGUlzsT.js » ne dit
       rien à la lecture, « Cloture » si. Ça va aussi dans la table des
       plantages via le filet d'erreur, donc le prochain diagnostic
       nommera l'écran au lieu d'une empreinte. */
    try { console.warn(`[morceau] « ${nom || "écran"} » n'a pas pu se charger :`, err?.message); } catch { /* ignore */ }
    if (dejaTente(store)) throw err;
    noterLaTentative(store);
    (outils.rafraichir || rafraichir)(outils);
    /* On ne résout jamais : la page s'en va. Résoudre ou rejeter ici
       ferait clignoter un écran d'erreur juste avant le rechargement,
       et le commerçant verrait passer « Un souci est survenu » alors que
       tout est en train de se réparer. */
    return new Promise(() => {});
  });

export const _cleDeSession = cleDeSession;
