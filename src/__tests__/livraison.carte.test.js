/* CE QUI DOIT ÊTRE LIVRÉ POUR QUE LA CARTE S'AFFICHE.
   28 décembre 2026.

   La carte n'avait JAMAIS fonctionné en production. MapLibre 6 range son
   décodeur de tuiles dans `maplibre-gl-worker.mjs` et va le chercher à
   côté de son morceau, dans /assets/. Aucun import ne le nomme : Rollup
   ne le voyait pas, le fichier n'arrivait jamais dans `dist`.

   Et le repli page-unique du Worker servait index.html à sa place : la
   requête recevait 200 + text/html, le navigateur tentait d'exécuter une
   page web comme un module, et rendait les armes sur « Worker failed to
   load ». Pas un seul 404 pour mettre sur la piste. On a cherché du côté
   des tuiles pendant deux jours — elles arrivaient très bien. */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const lire = (f) => fs.readFileSync(path.join(process.cwd(), f), "utf8");
const sansCommentaires = (src) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("l'ouvrier de MapLibre est recopié dans le build", () => {
  it("le fichier existe bien dans le paquet installé", () => {
    // Si MapLibre change de nom de fichier, le correctif devient muet :
    // mieux vaut l'apprendre ici qu'à l'écran d'un commerçant.
    const src = path.join(process.cwd(), "node_modules", "maplibre-gl", "dist", "maplibre-gl-worker.mjs");
    expect(fs.existsSync(src)).toBe(true);
  });

  it("la configuration le recopie à la fin du build", () => {
    const cfg = sansCommentaires(lire("vite.config.js"));
    expect(cfg).toMatch(/gollam-ouvrier-maplibre/);
    expect(cfg).toMatch(/closeBundle/);
    expect(cfg).toMatch(/maplibre-gl-worker\.mjs/);
  });

  it("et le tient hors du précache hors-ligne", () => {
    // 507 Ko que les 21 commerçants n'ont pas à télécharger pour un
    // écran réservé à l'administrateur.
    expect(lire("vite.config.js")).toMatch(/maplibre-gl-worker\*\.mjs/);
  });

  it("ne dépend pas du dossier d'où le build est lancé", () => {
    const cfg = sansCommentaires(lire("vite.config.js"));
    expect(cfg).toMatch(/fileURLToPath\(import\.meta\.url\)/);
    expect(cfg).not.toMatch(/process\.cwd\(\)/);
  });
});

describe("un fichier statique absent répond 404", () => {
  const worker = sansCommentaires(lire("worker/index.js"));

  it("le Worker refuse de servir du HTML sous /assets/", () => {
    expect(worker).toMatch(/startsWith\("\/assets\/"\)/);
    expect(worker).toMatch(/text\/html/);
    expect(worker).toMatch(/status: 404/);
  });

  it("et dit lui-même qu'il est inerte tant que /assets/* n'est pas routé", () => {
    /* Ce test lie deux fichiers exprès. Le branchement 404 ne s'exécute
       que si wrangler.jsonc envoie /assets/* au Worker — sinon le
       routeur de Cloudflare répond avant lui. Si quelqu'un ajoute un
       jour /assets/* à run_worker_first, cette assertion tombe et
       l'oblige à relire l'avertissement. */
    const cfg = lire("wrangler.jsonc");
    const routeDAbord = /"run_worker_first"\s*:\s*\[([^\]]*)\]/.exec(cfg);
    expect(routeDAbord).not.toBeNull();
    const inerte = !routeDAbord[1].includes("/assets/");
    expect(inerte).toBe(true);
    // Et le code le dit, pour qui le lit sans lancer les tests.
    expect(lire("worker/index.js")).toMatch(/INERTE EN PRODUCTION/);
  });

  it("le repli page-unique reste intact pour les routes de l'app", () => {
    // /credits et /stock doivent toujours recevoir index.html.
    expect(worker).toMatch(/env\.ASSETS\.fetch\(request\)/);
  });
});

describe("la barre système ne laisse plus voir le fond clair", () => {
  const css = lire("src/index.css");

  it("le document est peint du vert de l'en-tête", () => {
    // Sur iPhone installé, `black-translucent` fait qu'iOS ne peint rien :
    // c'est le fond de page qui se voit derrière l'heure, et il était gris.
    expect(css).toMatch(/html\s*\{\s*background:\s*#0B3A31/);
  });

  it("un ruban fixe couvre la hauteur de la barre système", () => {
    expect(css).toMatch(/body::before/);
    expect(css).toMatch(/height:\s*var\(--marge-haut\)/);
  });

  it("ce ruban passe sous l'en-tête et sous les calques", () => {
    // En-tête à 100, calques au-dessus : le ruban ne couvre jamais rien.
    const bloc = css.slice(css.indexOf("body::before"));
    expect(bloc).toMatch(/z-index:\s*99/);
    expect(bloc).toMatch(/pointer-events:\s*none/);
  });
});
