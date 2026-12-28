/* CE QUI CHANGE DANS LES AMAS QUAND CHAQUE BOUTIQUE A SON POINT.
   28 décembre 2026.

   Depuis etaler.js, les membres d'un amas ne sont plus des villes mais
   des commerces, chacun portant son propre nom. Deux conséquences qu'il
   fallait traiter, et qui sont verrouillées ici. */
import { describe, it, expect } from "vitest";
import { grouperEnAmas, nommerAmas } from "../amas";

const boutique = (nom, ville, lat, lon, extra = {}) => ({
  cle: `b:${nom}`, etiquette: nom, ville, texte: "1",
  lat, lon, couleur: "#0a0", vif: true, ...extra,
});

describe("le nom d'un amas de boutiques", () => {
  it("prend la VILLE quand elles y sont toutes", () => {
    /* Sans cette règle, quatorze boutiques de Bouaké vues depuis le
       pays s'appelleraient du nom d'une seule d'entre elles, tiré par
       l'ordre alphabétique et collé sur les treize autres. */
    const membres = ["Alpha", "Beta", "Gamma"].map((n) => boutique(n, "Bouaké", 7.69, -5.03));
    expect(nommerAmas(membres)).toBe("Bouaké");
  });

  it("et n'écrit pas « + 2 » : le nombre est déjà dans la pastille", () => {
    // « Bouaké + 2 » laisserait croire à Bouaké PLUS deux autres villes.
    const membres = ["Alpha", "Beta", "Gamma"].map((n) => boutique(n, "Bouaké", 7.69, -5.03));
    expect(nommerAmas(membres)).not.toMatch(/\+/);
  });

  it("garde l'ancien comportement quand les villes diffèrent", () => {
    const membres = [boutique("A", "Daloa", 6.9, -6.4), boutique("B", "Man", 7.4, -7.5)];
    expect(nommerAmas(membres)).toMatch(/\+ 1$/);
  });

  it("une boutique seule garde son propre nom", () => {
    expect(nommerAmas([boutique("Alpha", "Bouaké", 7.69, -5.03)])).toBe("Alpha");
  });

  it("ne casse pas si la ville manque", () => {
    const membres = [boutique("A", "", 7.69, -5.03), boutique("B", "", 7.69, -5.04)];
    expect(typeof nommerAmas(membres)).toBe("string");
  });
});

describe("l'amas et l'emplacement approximatif", () => {
  const serres = (approx) => [
    boutique("Alpha", "Bouaké", 7.6900, -5.0300, { approx }),
    boutique("Beta", "Bouaké", 7.6901, -5.0301, { approx }),
  ];

  it("reste approximatif si TOUT ce qu'il contient l'est", () => {
    const [a] = grouperEnAmas(serres(true), 6);
    expect(a.membres).toHaveLength(2);
    expect(a.approx).toBe(true);
  });

  it("redevient plein dès qu'une position est relevée dedans", () => {
    /* On n'efface pas ce qu'on sait parce qu'on l'a mis à côté de ce
       qu'on ignore : une seule position marquée au viseur suffit. */
    const membres = [
      boutique("Alpha", "Bouaké", 7.6900, -5.0300, { approx: true }),
      boutique("Beta", "Bouaké", 7.6901, -5.0301), // relevée au viseur
    ];
    const [a] = grouperEnAmas(membres, 6);
    expect(a.membres).toHaveLength(2);
    expect(a.approx).toBe(false);
  });

  it("additionne bien les boutiques d'une ville", () => {
    const membres = Array.from({ length: 14 }, (_, i) =>
      boutique(`B${i}`, "Bouaké", 7.69 + i * 0.00001, -5.03, { approx: true }));
    const [a] = grouperEnAmas(membres, 6);
    expect(a.texte).toBe("14");
    expect(a.etiquette).toBe("Bouaké");
  });
});
