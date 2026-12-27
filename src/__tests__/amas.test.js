/* REGROUPER LES PASTILLES — LES GARDES.

   Un amas mal compté affiche un nombre faux SUR UNE CARTE, à côté
   d'un compteur qui, lui, dit vrai. Deux chiffres qui se contredisent
   dans le même écran : plus personne ne croit ni l'un ni l'autre. */
import { describe, it, expect } from "vitest";
import { grouperEnAmas, nommerAmas, degresParPixel, facteurLatitude,
         RAYON_AMAS } from "../amas";

const P = (cle, lat, lon, texte = "1", etiquette = cle, vif = true) =>
  ({ cle, lat, lon, texte, etiquette, vif, couleur: "#1E8A5A" });

/* Quatre villes ivoiriennes, à leurs vraies coordonnées. */
const ABIDJAN = P("abidjan", 5.35, -4.02, "3", "Abidjan");
const BOUAKE = P("bouake", 7.69, -5.03, "2", "Bouaké");
const YAMOU = P("yamoussoukro", 6.82, -5.28, "1", "Yamoussoukro");
const DALOA = P("daloa", 6.88, -6.45, "1", "Daloa");
const BAMAKO = P("bamako", 12.65, -8.0, "2", "Bamako");

describe("le seuil suit le zoom", () => {
  it("un pixel couvre moins de terrain quand on approche", () => {
    expect(degresParPixel(2)).toBeGreaterThan(degresParPixel(6));
    expect(degresParPixel(6)).toBeGreaterThan(degresParPixel(12));
  });

  it("chaque cran de zoom divise par deux", () => {
    expect(degresParPixel(5) / degresParPixel(6)).toBeCloseTo(2, 6);
  });

  it("la correction Mercator vaut presque 1 sur l'équateur", () => {
    expect(facteurLatitude(0)).toBeCloseTo(1, 6);
    expect(facteurLatitude(7.69)).toBeGreaterThan(0.98);
    /* Et elle ne tombe JAMAIS à zéro : une division par zéro mettrait
       tout l'hémisphère dans un seul amas. */
    expect(facteurLatitude(90)).toBeGreaterThan(0);
    expect(facteurLatitude(-90)).toBeGreaterThan(0);
  });
});

describe("regrouper selon la distance à l'écran", () => {
  const villes = [ABIDJAN, BOUAKE, YAMOU, DALOA, BAMAKO];

  it("DE LOIN, TOUT SE RÉUNIT", () => {
    /* Zoom 1 : un pixel couvre 0,35° et le seuil de 46 px vaut 16°.
       Abidjan–Bamako font 8,3° : largement dedans.

       Écrit d'abord avec un zoom 2, le test échouait — seuil 8,09°
       contre 8,31° d'écart. C'était le TEST qui avait tort : à cette
       distance les deux pastilles ne se touchent pas à l'écran, et
       les réunir aurait été le défaut. */
    const a = grouperEnAmas(villes, 1);
    expect(a).toHaveLength(1);
    expect(a[0].texte).toBe("9");
  });

  it("DE PRÈS, CHACUNE REPREND SA PLACE", () => {
    const a = grouperEnAmas(villes, 12);
    expect(a).toHaveLength(5);
    expect(a.every((x) => x.membres.length === 1)).toBe(true);
  });

  it("LE TOTAL NE SE PERD JAMAIS, À AUCUN ZOOM", () => {
    /* C'est LE garde-fou. Le chiffre sur la carte doit toujours
       s'additionner au total affiché en haut de l'écran. */
    for (const z of [0, 1, 2, 3, 5, 7, 9, 11, 14, 18]) {
      const a = grouperEnAmas(villes, z);
      const somme = a.reduce((n, x) => n + Number(x.texte), 0);
      expect(somme, `au zoom ${z}`).toBe(9);
      const membres = a.reduce((n, x) => n + x.membres.length, 0);
      expect(membres, `au zoom ${z}`).toBe(5);
    }
  });

  it("aucune ville ne se retrouve dans deux amas", () => {
    for (const z of [2, 4, 6, 8, 10]) {
      const vues = grouperEnAmas(villes, z).flatMap((x) => x.membres.map((m) => m.cle));
      expect(new Set(vues).size, `au zoom ${z}`).toBe(vues.length);
    }
  });

  it("ne tombe pas sur une liste vide ni sur des coordonnées absentes", () => {
    expect(grouperEnAmas([], 5)).toEqual([]);
    expect(grouperEnAmas(null, 5)).toEqual([]);
    expect(grouperEnAmas([{ cle: "x", lat: null, lon: null }], 5)).toEqual([]);
  });

  it("le point d'un amas tombe ENTRE ses membres", () => {
    /* Zoom 5 : seuil 1,01°, écart Bouaké–Yamoussoukro 0,91°. Au zoom
       6 le seuil tombe à 0,51° et les deux se séparent — ce qui est
       juste, elles sont alors à plus d'un doigt l'une de l'autre. */
    const [a] = grouperEnAmas([BOUAKE, YAMOU], 5);
    expect(a.membres).toHaveLength(2);
    expect(a.lat).toBeGreaterThan(Math.min(BOUAKE.lat, YAMOU.lat));
    expect(a.lat).toBeLessThan(Math.max(BOUAKE.lat, YAMOU.lat));
  });
});

describe("un amas porte un nom, pas seulement un chiffre", () => {
  it("UNE VILLE SEULE GARDE SON NOM, SANS SUFFIXE", () => {
    expect(nommerAmas([BOUAKE])).toBe("Bouaké");
    expect(nommerAmas([BOUAKE])).not.toMatch(/\+/);
  });

  it("un amas prend le nom de la ville qui pèse le plus", () => {
    expect(nommerAmas([YAMOU, ABIDJAN, DALOA])).toBe("Abidjan + 2");
  });

  it("À POIDS ÉGAL, LE NOM NE DÉPEND PAS DE L'ORDRE D'ARRIVÉE", () => {
    /* Un amas qui change de nom au rafraîchissement donnerait
       l'impression que la carte bouge toute seule. */
    const a = nommerAmas([YAMOU, DALOA]);
    const b = nommerAmas([DALOA, YAMOU]);
    expect(a).toBe(b);
    expect(a).toBe("Daloa + 1");
  });

  it("ne rend rien plutôt qu'un nom inventé", () => {
    expect(nommerAmas([])).toBe("");
  });

  it("chaque amas produit porte une étiquette", () => {
    for (const x of grouperEnAmas([ABIDJAN, BOUAKE, YAMOU, DALOA, BAMAKO], 5)) {
      expect(x.etiquette.length).toBeGreaterThan(0);
    }
  });
});

describe("la couleur d'un amas", () => {
  it("EST VIVE DÈS QU'UNE SEULE BOUTIQUE TRAVAILLE", () => {
    /* Le gris voudrait dire que tous se sont tus. Dans un amas de
       cinq commerçants, ce serait faux et ça enverrait téléphoner à
       quelqu'un qui vend tous les jours. */
    const mort = P("mort", 7.0, -5.0, "1", "Mort", false);
    mort.couleur = "#8A8F8C";
    const [a] = grouperEnAmas([mort, BOUAKE], 5);
    expect(a.membres.length).toBe(2);
    expect(a.vif).toBe(true);
    expect(a.couleur).toBe("#1E8A5A");
  });

  it("reste grise quand personne ne travaille", () => {
    const m1 = { ...P("a", 7.0, -5.0, "1", "A", false), couleur: "#8A8F8C" };
    const m2 = { ...P("b", 7.1, -5.1, "1", "B", false), couleur: "#8A8F8C" };
    const [a] = grouperEnAmas([m1, m2], 5);
    expect(a.vif).toBe(false);
    expect(a.couleur).toBe("#8A8F8C");
  });
});

describe("le rayon est une mesure de doigt", () => {
  it("vaut au moins 40 px", () => {
    /* Plus petit, deux pastilles se touchent sans se réunir et on ne
       peut plus en viser une seule au pouce. */
    expect(RAYON_AMAS).toBeGreaterThanOrEqual(40);
  });
});
