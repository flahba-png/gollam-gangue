/* LE PATRON A UN NOM, LUI AUSSI — 24 décembre 2026.

   Sur ses propres boutiques, le propriétaire s'appelait « Patron ».
   Ça ne gênait personne tant que ce nom ne servait qu'à des journaux
   internes. Depuis que les DOCUMENTS portent le nom du vendeur
   (migration 68), le bon part chez un client avec « Patron » dessus —
   alors que celui de son gérant portera « AMADOU GANGUE ». Deux
   papiers de la même maison, deux façons de nommer les gens. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const S = readFileSync("src/App.jsx", "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

describe("Le nom du propriétaire", () => {
  it("« PATRON » EST LE DERNIER RECOURS, PLUS LE PREMIER", () => {
    /* Avant : `if (proprietaire) { setMonNom("Patron"); return; }` —
       on sortait AVANT même d'avoir cherché son nom. */
    expect(S).not.toMatch(/setMonRole\("proprietaire"\); setMonNom\("Patron"\); return; \}\s*\n\s*const m = mesMembres/);
    expect(S).toMatch(/setMonNom\(nomSaisi\(ici\) \|\| nomSaisi\(ailleurs\)/);
  });

  it("ON LIT CE QU'IL A DÉJÀ SAISI, ON N'INVENTE RIEN", () => {
    /* Son nom existe en base : il est gérant d'autres boutiques du
       compte, donc `membres` le connaît. On ne lui demande rien de
       plus. */
    expect(S).toMatch(/const ailleurs = mesMembres\.find\(x => nomSaisi\(x\)\)/);
  });

  it("SA BOUTIQUE D'ABORD, LES AUTRES ENSUITE", () => {
    /* S'il s'est nommé différemment sur cette boutique-là, c'est ce
       nom-là qui compte pour les papiers qui en sortent. */
    const ligne = S.match(/setMonNom\(nomSaisi\(ici\)[^;]*/)[0];
    expect(ligne.indexOf("ici")).toBeLessThan(ligne.indexOf("ailleurs"));
  });

  it("et un nom vide ou fait d'espaces ne compte pas", () => {
    /* Sans le `.trim()`, un membre nommé « " " » gagnerait contre un
       vrai nom saisi ailleurs. */
    expect(S).toMatch(/const nomSaisi = \(x\) => \(x\?\.nom \|\| ""\)\.trim\(\)/);
  });

  it("LE VENDEUR, LUI, N'HÉRITE PAS DU NOM D'UNE AUTRE BOUTIQUE", () => {
    /* Un employé ne doit porter que le nom qu'on lui a donné SUR CETTE
       boutique : un gérant ailleurs n'est pas forcément la même
       personne aux yeux de cette équipe-là. */
    expect(S).toMatch(/setMonNom\(nomSaisi\(ici\) \|\| session\.user\.email\?\.split\("@"\)\[0\] \|\| "Vendeur"\)/);
  });
});
