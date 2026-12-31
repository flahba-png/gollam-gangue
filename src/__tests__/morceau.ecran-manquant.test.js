/* QUAND UN ÉCRAN N'ARRIVE PAS À SE CHARGER — 31 décembre 2026.

   Défaut trouvé en branchant la lecture des plantages du terrain : 13
   des 22 groupes d'erreurs des 7 derniers jours étaient la même chose,
   et la seule à toucher plus d'un compte.

   Un déploiement change l'empreinte des fichiers d'écran. Le téléphone
   qui garde l'ancienne page réclame un fichier qui n'existe plus,
   Cloudflare répond par la page d'accueil, et l'écran reste bloqué.
   Clôture 6 fois, Admin 3, Fournisseurs 2, Équipe 1. */
import { describe, it, expect, vi } from "vitest";
import { readFileSync, readdirSync } from "fs";
import { morceau, estMorceauManquant, rafraichir } from "../morceau";

/* Un faux magasin de session, pour ne pas dépendre du navigateur. */
const magasin = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), _m: m };
};

const VRAIS = [
  "'text/html' is not a valid JavaScript MIME type for module script 'https://gollam-gangue.flahba.workers.dev/assets/Admin-NsajSNys.js'.",
  "Failed to fetch dynamically imported module: https://gollam-gangue.flahba.workers.dev/assets/Cloture-BKGUlzsT.js",
  "Importing a module script failed.",
  "error loading dynamically imported module",
  "Unable to preload CSS for /assets/x.css",
];

describe("RECONNAÎTRE LE DÉFAUT, ET LUI SEUL", () => {
  it("les messages vus sur le terrain sont reconnus", () => {
    /* Ce ne sont pas des exemples inventés : ce sont les messages
       exacts sortis de la table `erreurs` le 31 décembre. */
    for (const m of VRAIS) {
      expect(estMorceauManquant({ message: m }), m.slice(0, 50)).toBe(true);
    }
  });

  it("UNE COUPURE DE RÉSEAU N'EN EST PAS UN", () => {
    /* « Failed to fetch » tout court arrive quand la connexion saute.
       Recharger pour ça n'arrangerait rien, et ferait perdre au
       commerçant ce qu'il était en train de faire. On vise des phrases
       entières, pas le mot « fetch ». */
    expect(estMorceauManquant({ message: "Failed to fetch" })).toBe(false);
    expect(estMorceauManquant({ message: "NetworkError when attempting to fetch resource." })).toBe(false);
  });

  it("et un vrai bug de code non plus", () => {
    /* Un défaut dans l'écran doit aller au filet d'erreur comme avant.
       On ne recharge pas la page pour cacher un bug. */
    expect(estMorceauManquant({ message: "Cannot read properties of null (reading 'inst')" })).toBe(false);
    expect(estMorceauManquant({ message: "oeil is not defined" })).toBe(false);
    expect(estMorceauManquant({ message: "Cannot access 'docsFiltres' before initialization" })).toBe(false);
    expect(estMorceauManquant(null)).toBe(false);
    expect(estMorceauManquant({})).toBe(false);
  });
});

describe("LE RATTRAPAGE", () => {
  const erreurMorceau = () => Object.assign(new Error(VRAIS[1]), { name: "TypeError" });

  it("quand tout va bien, il ne fait RIEN", () => {
    /* C'est la première qualité attendue : 24 écrans passent par là à
       chaque ouverture de l'application. */
    const rf = vi.fn();
    const charger = morceau(() => Promise.resolve({ default: "Clôture" }), "Cloture", { rafraichir: rf, store: magasin() });
    return charger().then((m) => {
      expect(m.default).toBe("Clôture");
      expect(rf).not.toHaveBeenCalled();
    });
  });

  it("sur un morceau manquant, il rafraîchit", async () => {
    const rf = vi.fn();
    const store = magasin();
    const charger = morceau(() => Promise.reject(erreurMorceau()), "Cloture", { rafraichir: rf, store });
    /* La promesse ne se résout jamais : la page s'en va. Résoudre ou
       rejeter ferait clignoter « Un souci est survenu » juste avant le
       rechargement, alors que tout est en train de se réparer. */
    const course = await Promise.race([charger().then(() => "resolue"), Promise.resolve("en attente")]);
    expect(course).toBe("en attente");
    expect(rf).toHaveBeenCalledTimes(1);
    expect(store._m.size).toBe(1);
  });

  it("IL NE RECHARGE QU'UNE FOIS — sinon l'application tourne en rond", async () => {
    /* Le garde-fou le plus important. Si le rechargement ne corrige pas
       (cache qui ne bouge pas, fichier vraiment absent), recharger en
       boucle rendrait l'application inutilisable — bien pire que le
       défaut d'origine. La deuxième fois, l'erreur passe au filet
       d'erreur, qui affiche son écran et son bouton. */
    const rf = vi.fn();
    const store = magasin();
    const faire = () => morceau(() => Promise.reject(erreurMorceau()), "Cloture", { rafraichir: rf, store });

    await Promise.race([faire()().then(() => 0), Promise.resolve(0)]);
    await expect(faire()()).rejects.toThrow(/dynamically imported/);
    expect(rf).toHaveBeenCalledTimes(1);
  });

  it("LA CLÉ PORTE LA VERSION, donc un prochain déploiement rattrape aussi", async () => {
    /* « Une fois » ne peut pas vouloir dire « une fois pour toutes » :
       il y aura d'autres déploiements. La clé porte l'empreinte du build
       servi — si le rechargement a bien apporté la nouvelle version, la
       clé change et le prochain déploiement pourra rattraper à son
       tour. */
    const store = magasin();
    const rf = vi.fn();
    await Promise.race([morceau(() => Promise.reject(erreurMorceau()), "A", { rafraichir: rf, store })().then(() => 0), Promise.resolve(0)]);
    const [cle] = [...store._m.keys()];
    expect(cle).toMatch(/^gollam_morceau_/);
    // Et le code lit bien la version servie plutôt qu'une clé figée.
    expect(readFileSync("src/morceau.js", "utf8")).toMatch(/gollam_morceau_\$\{versionServie\(\)\}/);
  });

  it("un navigateur en mode privé ne fait pas planter le rattrapage", async () => {
    /* sessionStorage peut lever. Mieux vaut rafraîchir une fois de trop
       que casser le chargement de l'écran. */
    const dur = { getItem: () => { throw new Error("refusé"); }, setItem: () => { throw new Error("refusé"); } };
    const rf = vi.fn();
    await Promise.race([morceau(() => Promise.reject(erreurMorceau()), "A", { rafraichir: rf, store: dur })().then(() => 0), Promise.resolve(0)]);
    expect(rf).toHaveBeenCalledTimes(1);
  });
});

describe("RAFRAÎCHIR POUR DE VRAI", () => {
  it("il met le service worker à jour, vide les caches, PUIS recharge", async () => {
    /* Recharger seul ne suffit pas : le service worker peut resservir
       la même page d'accueil depuis son cache, avec les mêmes vieilles
       empreintes — et on retomberait sur le même fichier manquant. */
    const ordre = [];
    const maj = vi.fn(() => { ordre.push("maj"); });
    await rafraichir({
      nav: { serviceWorker: { getRegistrations: async () => [{ update: maj }] } },
      caches: { keys: async () => ["a", "b"], delete: async (n) => { ordre.push("vide:" + n); return true; } },
      loc: { reload: () => ordre.push("recharge") },
    });
    expect(maj).toHaveBeenCalled();
    expect(ordre[ordre.length - 1]).toBe("recharge");
    expect(ordre).toContain("vide:a");
    expect(ordre).toContain("vide:b");
  });

  it("et il recharge même si le service worker ou les caches refusent", async () => {
    /* Sur un vieux navigateur, ou sans service worker, le rechargement
       seul peut suffire. Il ne doit pas être empêché par l'échec d'une
       étape de confort. */
    let recharge = false;
    await rafraichir({
      nav: { serviceWorker: { getRegistrations: async () => { throw new Error("non"); } } },
      caches: { keys: async () => { throw new Error("non"); } },
      loc: { reload: () => { recharge = true; } },
    });
    expect(recharge).toBe(true);
  });

  it("sans navigateur du tout, il ne lève pas", async () => {
    await expect(rafraichir({ nav: null, caches: null, loc: null })).resolves.toBeUndefined();
  });
});

describe("TOUS LES ÉCRANS SONT COUVERTS", () => {
  const fichiers = [
    "src/App.jsx",
    ...readdirSync("src/components").filter(f => f.endsWith(".jsx")).map(f => `src/components/${f}`),
  ];

  it("PLUS AUCUN `lazy(() => import(...))` NU DANS L'APPLICATION", () => {
    /* Le cœur de la correction. Un seul écran oublié et il continue de
       rester bloqué après chaque déploiement — et c'est le genre d'oubli
       que personne ne signale. */
    const nus = fichiers.filter((f) => {
      const src = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
      return /lazy\(\(\) => import\(/.test(src);
    });
    expect(nus, `écrans sans rattrapage : ${nus.join(", ")}`).toEqual([]);
  });

  it("et les 24 écrans passent bien par le rattrapage", () => {
    const n = fichiers.reduce((s, f) =>
      s + (readFileSync(f, "utf8").match(/lazy\(morceau\(/g) || []).length, 0);
    expect(n).toBeGreaterThanOrEqual(24);
  });

  it("chacun porte son nom lisible, pas son empreinte", () => {
    /* « Cloture-BKGUlzsT.js » ne dit rien à la lecture, « Cloture » si.
       Le prochain diagnostic nommera l'écran. */
    const app = readFileSync("src/App.jsx", "utf8");
    expect(app).toMatch(/morceau\(\(\) => import\("\.\/components\/Cloture"\), "Cloture"\)/);
    expect(app).toMatch(/morceau\(\(\) => import\("\.\/components\/Equipe"\), "Equipe"\)/);
  });
});
