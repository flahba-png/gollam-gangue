import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import { COULEUR_BARRE_SYSTEME, DEGRADE, PALETTES } from "../theme";

const lire = (p) => fs.readFileSync(path.resolve(process.cwd(), p), "utf-8");

/* ════════════════════════════════════════════════════════════════
   LA BANDE BLANCHE AU-DESSUS DU VERT — 27 décembre 2026.

   « sur l'iPhone, je vois un fond blanc dégradé en haut » — « sur
   Android, même chose, mais c'est pas dégradé » — « une bande
   blanche au-dessus du vert ». Sur les deux téléphones, et
   uniquement une fois l'application installée.

   `theme-color` n'est pas la couleur de la page : c'est celle que le
   système peint DERRIÈRE l'heure et la batterie. On y mettait le fond
   de page, blanc cassé en thème clair. D'où la bande.
   ════════════════════════════════════════════════════════════════ */

describe("la barre système est de la couleur de l'en-tête", () => {
  it("ce n'est le fond d'AUCUN thème", () => {
    /* Le cœur du défaut : le fond de page n'a rien à faire là. Si
       quelqu'un rebranche C.bg, ce test saute. */
    const fonds = Object.values(PALETTES).map(p => p.bg.toUpperCase());
    expect(fonds).not.toContain(COULEUR_BARRE_SYSTEME.toUpperCase());
  });

  it("c'est bien le début du dégradé de l'en-tête", () => {
    // L'en-tête est ce qui touche cette zone. Les deux doivent s'accorder.
    expect(DEGRADE.toUpperCase()).toContain(COULEUR_BARRE_SYSTEME.toUpperCase());
  });

  it("l'en-tête est vert dans les deux thèmes, donc une seule couleur suffit", () => {
    // Si un jour l'en-tête change avec le thème, cette constante devra
    // suivre, et ce test rappellera pourquoi.
    expect(Object.keys(PALETTES).length).toBeGreaterThan(1);
    expect(DEGRADE).not.toMatch(/var\(/);
  });

  it("ce n'est pas un blanc : c'est tout l'objet de la correction", () => {
    const hex = COULEUR_BARRE_SYSTEME.replace("#", "");
    const clair = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
    expect(Math.max(...clair)).toBeLessThan(120);
  });

  it("index.html annonce la même couleur, pour le tout premier affichage", () => {
    /* Avant que le code démarre, c'est ce fichier qui parle. S'il
       annonçait autre chose, on verrait une couleur virer à une autre. */
    const html = lire("index.html");
    const m = html.match(/<meta name="theme-color" content="([^"]+)"/);
    expect(m).toBeTruthy();
    expect(m[1].toUpperCase()).toBe(COULEUR_BARRE_SYSTEME.toUpperCase());
  });

  it("le manifeste aussi : c'est lui qui sert au lancement de l'app installée", () => {
    const conf = lire("vite.config.js");
    const m = conf.match(/theme_color: '([^']+)'/);
    expect(m).toBeTruthy();
    expect(m[1].toUpperCase()).toBe(COULEUR_BARRE_SYSTEME.toUpperCase());
  });

  it("l'en-tête peint lui-même la zone sûre, au lieu de la laisser au fond", () => {
    /* L'autre moitié de la défense : même avec la bonne couleur
       annoncée, un en-tête qui ne couvrirait pas `--marge-haut`
       laisserait réapparaître le fond de page sous l'heure. */
    const app = lire("src/App.jsx");
    expect(app).toMatch(/paddingTop: "calc\(12px \+ var\(--marge-haut\)\)"/);
  });
});
