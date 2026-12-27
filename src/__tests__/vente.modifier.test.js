// -*- coding: utf-8 -*-
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

const lire = (p) => fs.readFileSync(path.resolve(process.cwd(), p), "utf-8");
const APP = lire("src/App.jsx");
const HISTO = lire("src/components/Historique.jsx");
const PANNEAU = lire("src/components/ModifierVente.jsx");

/* ════════════════════════════════════════════════════════════════
   LE BOUTON DE MODIFICATION DES VENTES — 27 décembre 2026.

   « On doit avoir un bouton de modification des ventes. »

   Avant, corriger une vente n'offrait que la supprimer ou en
   retourner des articles. Ce vide a poussé un vendeur à détourner le
   retour, et à effacer la dette d'un client sans le vouloir.
   ════════════════════════════════════════════════════════════════ */

describe("le bouton est là, et au bon endroit", () => {
  it("l'historique propose de corriger une vente", () => {
    expect(HISTO).toMatch(/onModifier\(h\)/);
    expect(HISTO).toMatch(/Corriger cette vente/);
  });

  it("corriger passe avant supprimer", () => {
    expect(HISTO.indexOf("Corriger cette vente")).toBeLessThan(HISTO.indexOf('title={h.type === "retour"'));
  });

  it("seules les ventes avec des lignes sont corrigeables", () => {
    expect(HISTO).toMatch(/h\.type === "vente" && \(h\.details_facture\?\.lignes \|\| \[\]\)\.length > 0/);
  });

  it("le droit est le même que pour supprimer : patron et gérants", () => {
    expect(APP).toMatch(/peutModifier=\{perms\.vente_modifier \|\| estPatron\}[^]{0,160}onModifier=\{ouvrirCorrection\}/);
  });
});

describe("l'ordre des écritures protège le commerçant", () => {
  it("le stock passe en premier : c'est la seule étape qu'on sait défaire", () => {
    const iStock = APP.indexOf("const faits = [];");
    const iHisto = APP.indexOf("// 4. La ligne d'historique.");
    const iDette = APP.indexOf("let detteMsg");
    expect(iStock).toBeGreaterThan(-1);
    expect(iStock).toBeLessThan(iHisto);
    expect(iHisto).toBeLessThan(iDette);
  });

  it("un article qui manque annule tout ce qui a déjà bougé", () => {
    expect(APP).toMatch(/for \(const f of faits\)/);
    expect(APP).toMatch(/RIEN n'a été modifié/);
  });

  it("la trace d'audit est écrite avant la modification, avec l'ancienne valeur", () => {
    const iAudit = APP.indexOf('action: "modification", ancien: venteLog');
    const iEcrit = APP.indexOf('await supabase.from("historique").update({\n      texte: maj.credit');
    expect(iAudit).toBeGreaterThan(-1);
    expect(iAudit).toBeLessThan(iEcrit === -1 ? APP.length : iEcrit);
  });

  it("une dette qui n'a pas suivi se crie, elle ne se tait pas", () => {
    expect(APP).toMatch(/Vente modifiée, MAIS \$\{detteMsg\}/);
  });
});

describe("le passage entre comptant et crédit", () => {
  it("passer à crédit crée la fiche si elle n'existe pas", () => {
    expect(APP).toMatch(/n'a pas été créée/);
  });

  it("passer à comptant SOLDE la fiche au lieu de la supprimer", () => {
    const i = APP.indexOf("La vente passe à comptant");
    expect(i).toBeGreaterThan(-1);
    const bloc = APP.slice(i, i + 700);
    expect(bloc).toMatch(/reste_a_payer: 0/);
    expect(bloc).not.toMatch(/\.delete\(\)/);
  });

  it("l'identifiant de la fiche est rangé dans la vente, pour la prochaine fois", () => {
    expect(APP).toMatch(/credit_id: creditId/);
  });
});

describe("rien n'est enregistré sans être montré", () => {
  it("le panneau écrit ce qui va changer", () => {
    expect(PANNEAU).toMatch(/Ce qui va changer/);
  });

  it("on ne peut pas valider si quelque chose l'empêche", () => {
    expect(PANNEAU).toMatch(/disabled=\{refus\.length > 0 \|\| change\.length === 0 \|\| enCours\}/);
  });

  it("les raisons de refuser s'affichent en toutes lettres", () => {
    expect(PANNEAU).toMatch(/refus\.map\(/);
  });

  it("un jour déjà clôturé est signalé, pas bloqué", () => {
    expect(PANNEAU).toMatch(/déjà été clôturée/);
    // Et l'avertissement est réellement alimenté, pas une promesse morte.
    expect(APP).toMatch(/setJourCloture\(!!\(data && data\.length\)\)/);
    expect(APP).toMatch(/jourCloture=\{jourCloture\}/);
    expect(PANNEAU).not.toMatch(/jourCloture \&\& return/);
  });

  it("le calcul vient du module testable, pas de l'écran", () => {
    expect(PANNEAU).toMatch(/from "\.\.\/modifVente"/);
  });
});
