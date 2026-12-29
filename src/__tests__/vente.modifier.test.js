// -*- coding: utf-8 -*-
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

const lire = (p) => fs.readFileSync(path.resolve(process.cwd(), p), "utf-8");
const APP = lire("src/App.jsx");
const HISTO = lire("src/components/Historique.jsx");
const PANNEAU = lire("src/components/ModifierVente.jsx");
/* 29 décembre 2026 : les actions d'une ligne du journal ont quitté la
   grappe de cinq icônes de 11 px pour une fiche qui les nomme. Ces
   gardes visaient le FICHIER où le bouton se trouvait ; elles visent
   maintenant l'endroit où le comportement vit. C'est la quatrième fois
   cette semaine qu'un garde-fou se brise sur un déplacement correct —
   et un garde-fou qui crie à tort finit désactivé. */
const FICHE = lire("src/components/FicheOperation.jsx");

/* ════════════════════════════════════════════════════════════════
   LE BOUTON DE MODIFICATION DES VENTES — 27 décembre 2026.

   « On doit avoir un bouton de modification des ventes. »

   Avant, corriger une vente n'offrait que la supprimer ou en
   retourner des articles. Ce vide a poussé un vendeur à détourner le
   retour, et à effacer la dette d'un client sans le vouloir.
   ════════════════════════════════════════════════════════════════ */

describe("le bouton est là, et au bon endroit", () => {
  it("une ligne du journal mène à la correction", () => {
    // L'historique ouvre la fiche, la fiche porte l'action.
    expect(HISTO).toMatch(/onModifier=\{onModifier\}/);
    expect(FICHE).toMatch(/Corriger cette vente/);
    expect(FICHE).toMatch(/onClick=\{fait\(onModifier\)\}/);
  });

  it("corriger passe avant supprimer", () => {
    /* Corriger garde la trace, supprimer l'efface. Pour une vente mal
       saisie, corriger est presque toujours le bon geste : il doit
       tomber sous le doigt en premier. */
    expect(FICHE.indexOf("Corriger cette vente"))
      .toBeLessThan(FICHE.indexOf("Supprimer cette ligne"));
  });

  it("une vente sans détail ne se corrige pas, et la fiche dit pourquoi", () => {
    /* La garde ne disparaît pas, elle devient lisible : au lieu d'un
       bouton absent qu'on cherche, une ligne qui explique. */
    expect(FICHE).toMatch(/lignes\.length === 0 \? "Cette vente n'a pas de détail à corriger\."/);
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
