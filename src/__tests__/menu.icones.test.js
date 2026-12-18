/* LE MENU N'AFFICHE QUE DES ICÔNES.

   Chaque entrée du menu portait un champ `label` avec un emoji — « 🏠 »,
   « 📦 », « 🧾 ». Rien ne les affichait : la barre du bas et le menu « Plus »
   rendent tous les deux <Icone nom={tab.icone || tab.id} />, et `label`
   n'était lu nulle part, ni dans App.jsx ni ailleurs (les onglets ne sont
   passés à aucun composant).

   Trente-deux emojis morts dans le fichier le plus lu de l'application. Le
   risque n'est pas l'affichage, c'est la lecture : quelqu'un qui ouvre
   App.jsx croit que le menu marche par emoji et ajoute une entrée avec un
   emoji mais sans icône — elle sort vide, et rien ne prévient.

   Ce test verrouille les deux bouts : plus de champ `label` dans les onglets,
   et chaque identifiant d'onglet a bien une icône au catalogue. */
import { describe, it, expect } from "vitest";
import fs from "node:fs";

const APP = fs.readFileSync("src/App.jsx", "utf8");

// Le bloc des onglets : de « const tabsPatron » à « const tabs = ».
const blocOnglets = () => {
  const d = APP.indexOf("const tabsPatron");
  const f = APP.indexOf("const tabs =", d);
  expect(d).toBeGreaterThan(-1);
  expect(f).toBeGreaterThan(d);
  return APP.slice(d, f);
};

const idsOnglets = () => [...blocOnglets().matchAll(/\{\s*id:\s*"([a-z_]+)"/g)].map(m => m[1]);

describe("le menu n'affiche que des icônes", () => {
  it("aucune entrée de menu ne porte d'emoji", () => {
    const emoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/u;
    const fautives = blocOnglets().split("\n").filter(l => emoji.test(l));
    expect(fautives).toEqual([]);
  });

  it("aucune entrée ne porte de champ label, que rien ne lit", () => {
    expect(blocOnglets()).not.toMatch(/\blabel:/);
  });

  it("la barre du bas rend une icône, pas un libellé", () => {
    expect(APP).toContain("<Icone nom={tab.icone || tab.id}");
  });

  it("chaque onglet a une icône au catalogue, sinon il sortirait vide", () => {
    const src = fs.readFileSync("src/icones.jsx", "utf8");
    const bloc = src.slice(src.indexOf("const ICONES"), src.indexOf("\n};", src.indexOf("const ICONES")));
    const sansCommentaires = bloc.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
    const cles = new Set([...sansCommentaires.matchAll(/(\w+)\s*:/g)].map(m => m[1]));

    const ids = idsOnglets();
    expect(ids.length).toBeGreaterThan(10); // le bloc a bien été lu
    // Un onglet peut nommer son icône explicitement (icone: "...").
    const explicites = new Set([...blocOnglets().matchAll(/icone:\s*"(\w+)"/g)].map(m => m[1]));
    const orphelins = ids.filter(id => !cles.has(id) && !explicites.has(id));
    expect(orphelins).toEqual([]);
  });
});
