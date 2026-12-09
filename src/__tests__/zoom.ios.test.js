import { describe, it, expect } from "vitest";
import fs from "node:fs";

/* Photo du patron, 9 déc. 2026, écran Crédits : la barre du bas apparaît au
   MILIEU de l'écran et l'entête a disparu. Capture normale, pas une capture
   longue. Cause : Safari sur iPhone zoome la page de lui-même dès qu'on
   touche un champ dont le texte fait moins de 16 px, et ne dézoome pas. La
   page reste agrandie ; la barre du bas, accrochée au bas de la PAGE, se
   retrouve au milieu de l'écran visible, et l'entête collante en sort.
   Il avait touché « Somme reçue », un champ à 13 px.

   Deux règles tiennent la correction. Elles sont dans la feuille de style et
   non dans les composants, parce que les tailles sont posées en style en
   ligne depuis React — d'où le !important, sans lequel la règle perdrait. */

const css = fs.readFileSync("src/index.css", "utf8");
const sansEspaces = (s) => s.replace(/\s+/g, " ");

describe("Safari iPhone ne doit plus zoomer tout seul", () => {
  it("les champs font au moins 16px sur écran tactile", () => {
    expect(css).toContain("(hover: none) and (pointer: coarse)");
    const bloc = sansEspaces(css.slice(css.indexOf("(hover: none) and (pointer: coarse)")));
    expect(bloc, "la règle doit viser input, select ET textarea")
      .toMatch(/input, select, textarea \{ font-size: 16px !important/);
  });

  it("!important est présent : sans lui le style en ligne de React gagne", () => {
    expect(sansEspaces(css)).toContain("font-size: 16px !important");
  });

  it("les champs acceptent de rétrécir, sinon les grilles débordent", () => {
    // Un champ refuse par défaut d'être plus étroit que ~20 caractères, et
    // bloque alors toute la colonne d'une grille « 1fr 1fr ». 24 grilles de
    // l'app sont dans ce cas ; grossir les champs à 16px aggraverait cela.
    expect(sansEspaces(css)).toMatch(/input, select, textarea \{ min-width: 0/);
  });
});
