import { describe, it, expect } from "vitest";
import fs from "node:fs";

/* LA BARRE DE DÉFILEMENT À LA SOURIS.

   Le patron, 11 déc. 2026 : « dans l'écran à racheter, faut mettre un
   truc à l'extrémité droite pour faciliter le défilement », puis — et
   c'est ce qui a tout éclairci — « je parle dans un ordinateur,
   contrairement dans les téléphones c'est facile ».

   Sa boutique affichait « À racheter 611 ». La barre de défilement
   faisait 5 px, dans la couleur des bordures, sur fond transparent :
   invisible, et impossible à attraper à la souris. Au doigt, rien de
   tout cela ne se voit — on pousse la page directement. D'où le
   diagnostic qui demandait sa précision.

   Il avait demandé un ascenseur à glisser, et je l'avais construit. Une
   fois la vraie cause réparée, il faisait DOUBLON avec la barre du
   navigateur : deux barres côte à côte. Il a tranché — « si le problème
   est réglé, on est bon » — et l'ascenseur a été retiré. La réparation
   suffit. */

const css = fs.readFileSync("src/index.css", "utf8");

// Le bloc réservé aux appareils à souris ou stylet.
const blocSouris = (() => {
  const i = css.indexOf("@media (pointer: fine)");
  if (i === -1) return "";
  return css.slice(i, css.indexOf("\n}", css.indexOf("* { scrollbar-width", i)) + 2);
})();

describe("sur un ordinateur, la barre s'attrape", () => {
  it("le réglage ne vise QUE les appareils à souris", () => {
    // Sur un écran tactile, une barre large mangerait de la place pour
    // rien : le doigt pousse la page, il ne vise pas une barre.
    expect(css).toContain("@media (pointer: fine)");
  });

  it("elle est assez large pour la souris", () => {
    const m = blocSouris.match(/::-webkit-scrollbar\s*\{\s*width:\s*(\d+)px/);
    expect(m, "aucune largeur définie pour la souris").toBeTruthy();
    expect(Number(m[1]), "5 px était inattrapable").toBeGreaterThanOrEqual(10);
  });

  it("elle se voit : le rail n'est plus transparent", () => {
    /* Un curseur de la couleur des bordures sur un fond transparent, on
       ne sait même pas qu'il existe. */
    expect(blocSouris).toMatch(/::-webkit-scrollbar-track\s*\{[^}]*background:\s*var\(--surface2\)/);
    expect(blocSouris).not.toMatch(/::-webkit-scrollbar-track\s*\{[^}]*transparent/);
  });

  it("le curseur contraste avec le rail, et réagit au survol", () => {
    expect(blocSouris).toMatch(/scrollbar-thumb\s*\{[^}]*background:\s*var\(--muted\)/);
    expect(blocSouris).toMatch(/scrollbar-thumb:hover\s*\{[^}]*background:\s*var\(--text\)/);
  });

  it("Firefox est traité aussi : il ignore les règles -webkit-", () => {
    expect(blocSouris).toContain("scrollbar-width: auto");
    expect(blocSouris).toContain("scrollbar-color:");
  });

  it("les couleurs employées existent dans les deux thèmes", () => {
    // --surface2 et --muted sont définis clair ET sombre : sinon la barre
    // disparaîtrait dans l'un des deux.
    for (const v of ["--surface2", "--muted", "--text"]) {
      const occurrences = (css.match(new RegExp(`${v}:`, "g")) || []).length;
      expect(occurrences, `${v} n'est pas défini dans les deux thèmes`).toBeGreaterThanOrEqual(2);
    }
  });

  it("le réglage fin d'origine reste pour le tactile", () => {
    // Hors du bloc souris, la barre discrète de 5 px est conservée.
    const avant = css.slice(0, css.indexOf("@media (pointer: fine)"));
    expect(avant).toMatch(/::-webkit-scrollbar\s*\{\s*width:\s*5px/);
  });
});
