// -*- coding: utf-8 -*-
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

const lire = (p) => fs.readFileSync(path.resolve(process.cwd(), p), "utf-8");
const APP = lire("src/App.jsx");
const CREDITS = lire("src/components/Credits.jsx");
const SUIVI = lire("src/components/SuiviClient.jsx");
const HISTO = lire("src/components/Historique.jsx");

/* ════════════════════════════════════════════════════════════════
   LE CRÉDIT QUI DISPARAÎT APRÈS UN RETOUR — 27 décembre 2026.

   Raconté par le patron : une vente à crédit, le client rapporte UNE
   pièce, et le nom du client s'efface du carnet de crédits et du
   suivi des clients. « On dirait quelqu'un qui a soldé. »

   Deux fautes qui s'additionnaient :
     1. le panneau de retour ouvrait avec toutes les quantités déjà
        remplies au total vendu — la vente entière revenait ;
     2. une dette tombée à zéro n'était pas marquée soldée, elle
        était SUPPRIMÉE.
   ════════════════════════════════════════════════════════════════ */

describe("un retour ne propose rien par défaut", () => {
  it("les quantités s'ouvrent à zéro, pas au total vendu", () => {
    expect(HISTO).toMatch(/lignes\.forEach\(\(l, i\) => \{ init\[i\] = 0; \}\)/);
    expect(HISTO).not.toMatch(/init\[i\] = l\.qte/);
  });

  it("la case vide vaut zéro, elle ne retombe pas sur la quantité vendue", () => {
    expect(HISTO).toMatch(/value=\{retourQtes\[i\] \?\? 0\}/);
  });

  it("rendre toute la vente reste possible, mais c'est un geste voulu", () => {
    expect(HISTO).toMatch(/Tout retourner/);
  });

  it("on ne peut pas valider un retour vide", () => {
    expect(HISTO).toMatch(/disabled=\{r\.pieces === 0\}/);
  });

  it("on annonce ce qui va être rendu avant d'appuyer", () => {
    expect(HISTO).toMatch(/c'est la vente entière/);
  });
});

describe("une dette soldée reste inscrite", () => {
  const sansDelete = (src, nom) => {
    const lignes = src.split("\n").filter(
      (l) => /from\("credits"\)\.delete\(\)/.test(l) && !l.trim().startsWith("//")
    );
    return { lignes, nom };
  };

  it("le retour ne supprime plus la fiche de crédit", () => {
    // La seule suppression qui reste dans App.jsx est celle de
    // l'ANNULATION d'une vente : là, la vente n'a jamais existé.
    const lignes = sansDelete(APP).lignes;
    expect(lignes.length).toBe(1);
    const i = APP.indexOf('from("credits").delete()');
    // Elle vit bien dans le bloc d'annulation, pas dans le retour.
    expect(APP.slice(Math.max(0, i - 3000), i)).toMatch(/annul/i);
  });

  it("un versement qui solde ne supprime plus la fiche", () => {
    expect(sansDelete(CREDITS).lignes.length).toBe(0);
    expect(sansDelete(SUIVI).lignes.length).toBe(0);
  });

  it("le carnet de crédits n'affiche que les dettes encore ouvertes", () => {
    expect(CREDITS).toMatch(/toutesLesFiches/);
    expect(CREDITS).toMatch(/filter\(c => \(c\.reste_a_payer \|\| 0\) > 0\)/);
  });
});
