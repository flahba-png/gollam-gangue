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
    /* 30 DÉCEMBRE 2026 — cette garde visait l'expression exacte du
       filtre, écrite à l'époque dans Credits.jsx. Elle s'est brisée le
       jour où la règle a déménagé dans `src/dettes.js` pour que la
       pastille de l'onglet la partage : la pastille comptait les fiches
       brutes et ne redescendait jamais quand un client réglait.

       La règle n'a pas changé, son adresse si. On garde donc ce qui
       compte — le carnet lit la liste des dettes ouvertes, et cette
       liste a UNE seule définition — au lieu de la façon de l'écrire.
       Une garde qui crie à tort sur une correction juste finit
       désactivée, et c'est la cinquième fois cette semaine. */
    expect(CREDITS).toMatch(/toutesLesFiches/);
    expect(CREDITS).toMatch(/dettesOuvertes\(toutesLesFiches\)/);
    expect(CREDITS).toMatch(/from "\.\.\/dettes"/);
    // La définition vit à un seul endroit, et elle écarte bien les soldées.
    expect(lire("src/dettes.js"))
      .toMatch(/Number\(fiche\?\.reste_a_payer \|\| 0\) > 0/);
  });
});

/* ════════════════════════════════════════════════════════════════
   ANNULER UN RETOUR DOIT TOUT DÉFAIRE — 27 décembre 2026.

   Le patron : « On n'a pas le bouton de réajouter là-dessus dans
   l'application. » Le bouton existait, mais à moitié : supprimer un
   retour remettait le stock et laissait la dette effacée. Une
   annulation à moitié faite est pire que pas d'annulation, parce
   qu'elle a l'air finie.
   ════════════════════════════════════════════════════════════════ */
describe("annuler un retour rend le stock ET la dette", () => {
  it("le retour note quelles fiches il a fait baisser, et de combien", () => {
    expect(APP).toMatch(/fichesTouchees\.push\(\{ id: f\.id, montant: d \}\)/);
    expect(APP).toMatch(/fiches_touchees: fichesTouchees/);
  });

  it("l'annulation remonte le reste à payer et le total de chaque fiche", () => {
    expect(APP).toMatch(/reste_a_payer: \(f\.reste_a_payer \|\| 0\) \+ \(t\.montant \|\| 0\)/);
    expect(APP).toMatch(/total: \(f\.total \|\| 0\) \+ \(t\.montant \|\| 0\)/);
  });

  it("un retour trop ancien pour être défait le dit au lieu de deviner", () => {
    expect(APP).toMatch(/retour trop ancien pour savoir quelle fiche/);
  });

  it("une dette non remise est annoncée avant l'écart de stock", () => {
    const iDette = APP.indexOf("n'a pas été remise");
    // Libellé changé le 28 déc. 2026 : le message liste désormais des
    // RAISONS (« deux articles portent ce nom ») et non des noms nus.
    const iStock = APP.indexOf("le stock N'A PAS été réajusté");
    expect(iDette).toBeGreaterThan(-1);
    expect(iStock).toBeGreaterThan(-1);
    expect(iDette).toBeLessThan(iStock);
  });

  it("sur un retour, le bouton dit « annuler », pas « supprimer »", () => {
    expect(HISTO).toMatch(/Annuler ce retour/);
    expect(HISTO).toMatch(/sera <strong>remise au carnet<\/strong>/);
  });
});
