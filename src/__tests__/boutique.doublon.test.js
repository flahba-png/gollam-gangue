// -*- coding: utf-8 -*-
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

const lire = (p) => fs.readFileSync(path.resolve(process.cwd(), p), "utf-8");
const APP = lire("src/App.jsx");
const CSS = lire("src/index.css");

/* ════════════════════════════════════════════════════════════════
   LA BOUTIQUE EN DOUBLE — 27 décembre 2026.

   Vu sur le terrain : le sélecteur « Où travailles-tu ? » affichait
   DEUX FOIS « SUTURA GROUP ». Pas un défaut d'affichage — deux vraies
   boutiques en base, et donc un commerce coupé en deux.

   La cause : quand la lecture des boutiques échouait ET qu'aucune
   copie locale n'existait (téléphone neuf), l'app affichait quand
   même « Crée ta boutique ». Le commerçant retapait son nom.
   ════════════════════════════════════════════════════════════════ */
describe("un échec de lecture ne doit jamais se faire passer pour un compte vide", () => {
  it("l'échec sans copie locale est retenu", () => {
    expect(APP).toMatch(/setBoutiquesIllisibles\(true\)/);
  });

  it("une lecture réussie efface l'échec", () => {
    expect(APP).toMatch(/setBoutiquesIllisibles\(false\)/);
  });

  it("l'écran « Crée ta boutique » ne s'affiche plus après un échec", () => {
    const iEchec = APP.indexOf("boutiquesChargees && boutiquesIllisibles");
    const iCreer = APP.indexOf("boutiquesChargees && boutiques.length === 0");
    expect(iEchec).toBeGreaterThan(-1);
    expect(iCreer).toBeGreaterThan(-1);
    // L'écran d'échec rend AVANT celui de création : il lui coupe la route.
    expect(iEchec).toBeLessThan(iCreer);
  });

  it("on propose de réessayer, et on dit de ne pas recréer", () => {
    expect(APP).toMatch(/Réessayer/);
    expect(APP).toMatch(/Ne crée pas de nouvelle boutique/);
  });
});

/* ════════════════════════════════════════════════════════════════
   LA BARRE DU BAS QUI REMONTE AU MILIEU — 27 décembre 2026.

   `overflow-x: clip` ne crée pas de conteneur de défilement, mais il
   crée une région de DÉCOUPE, et un `position: fixed` est découpé par
   ses ancêtres. Posé sur `#root`, il attrapait la barre de navigation.
   ════════════════════════════════════════════════════════════════ */
describe("rien ne doit découper la barre du bas", () => {
  it("le clip horizontal ne porte plus sur #root ni sur body", () => {
    const lignes = CSS.split("\n").filter(
      (l) => /overflow-x:\s*(clip|hidden)/.test(l) && !l.trim().startsWith("/*")
    );
    expect(lignes.length).toBeGreaterThan(0);
    for (const l of lignes) {
      expect(l).not.toMatch(/#root/);
      expect(l).not.toMatch(/\bbody\b/);
    }
  });

  it("mais la page ne peut toujours pas se tirer de côté", () => {
    expect(CSS).toMatch(/html\s*\{\s*overflow-x:\s*clip;\s*\}/);
  });

  it("la barre du bas reste bien en position fixe", () => {
    expect(APP).toMatch(/className="app-nav"[^]{0,120}position:\s*"fixed"/);
  });
});
