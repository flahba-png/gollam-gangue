/* L'ÉVENTAIL DES BOUTIQUES D'UNE MÊME VILLE.
   28 décembre 2026 — « les points un par un avec les noms de chaque
   entreprise ».

   Ce module invente un emplacement : c'est assumé, et c'est pour ça
   qu'il est prouvé ici ligne par ligne. Les deux garanties qui le
   rendent honnête sont testées en premier — l'écart est une vraie
   distance, et chaque point sorti est marqué `approx`. */
import { describe, it, expect } from "vitest";
import { positionsAutour, decalage, etalerVille, RAYON_METRES } from "../etaler";

const ville = (n) => ({
  cle: "bouake",
  coord: [7.69, -5.03],
  boutiques: Array.from({ length: n }, (_, i) => ({
    boutique_id: `b${i}`, nom: `Boutique ${String.fromCharCode(90 - i)}`,
    ville: "Bouaké", etat: i % 2 ? "actif" : "suspendu",
  })),
});

describe("l'écart est une vraie distance, pas un écart à l'écran", () => {
  it("400 m font environ 0,0036 degré de latitude", () => {
    const { dLat } = decalage(7.69, RAYON_METRES, Math.PI / 2);
    expect(dLat).toBeCloseTo(400 / 111320, 6);
  });

  it("s'élargit en longitude quand on s'éloigne de l'équateur", () => {
    // À 60° de latitude, un degré de longitude fait deux fois moins de
    // kilomètres : le décalage en degrés doit donc doubler.
    const equateur = decalage(0, RAYON_METRES, 0);
    const nord = decalage(60, RAYON_METRES, 0);
    expect(nord.dLon / equateur.dLon).toBeCloseTo(2, 1);
  });

  it("ne produit jamais de NaN près du pôle", () => {
    const { dLat, dLon } = decalage(89.9, RAYON_METRES, 1);
    expect(Number.isFinite(dLat)).toBe(true);
    expect(Number.isFinite(dLon)).toBe(true);
  });
});

describe("la disposition autour du centre", () => {
  it("laisse une boutique seule au centre exact", () => {
    // Rien à départager : l'écarter serait mentir pour rien.
    expect(positionsAutour(7.69, -5.03, 1)).toEqual([{ lat: 7.69, lon: -5.03 }]);
  });

  it("rend autant de places que de boutiques", () => {
    for (const n of [2, 3, 8, 9, 14, 21, 40]) {
      expect(positionsAutour(7.69, -5.03, n)).toHaveLength(n);
    }
  });

  it("ouvre un second anneau au-delà de huit", () => {
    const p = positionsAutour(7.69, -5.03, 14);
    const rayon = (q) => Math.hypot(q.lat - 7.69, q.lon + 5.03);
    const rayons = p.map(rayon);
    // Les neuf premières sur le premier anneau, le reste plus loin.
    expect(Math.max(...rayons)).toBeGreaterThan(Math.min(...rayons) * 1.5);
  });

  it("ne boucle pas sans fin sur un nombre absurde", () => {
    expect(positionsAutour(7.69, -5.03, 5000).length).toBeLessThanOrEqual(5000);
  });

  it("rend une liste vide pour zéro ou moins", () => {
    expect(positionsAutour(7.69, -5.03, 0)).toEqual([]);
    expect(positionsAutour(7.69, -5.03, -3)).toEqual([]);
  });
});

describe("un point par boutique, avec son nom", () => {
  it("porte le nom de l'entreprise, pas celui de la ville", () => {
    const pts = etalerVille(ville(3));
    expect(pts).toHaveLength(3);
    for (const p of pts) {
      expect(p.etiquette).toMatch(/^Boutique /);
      expect(p.etiquette).not.toBe("Bouaké");
    }
  });

  it("marque TOUS les points comme approximatifs", () => {
    /* La garantie qui empêche la carte de mentir. Si elle saute, un
       emplacement inventé devient indiscernable d'une position relevée
       au viseur, et marquer une position ne sert plus à rien. */
    for (const p of etalerVille(ville(7))) expect(p.approx).toBe(true);
  });

  it("garde un ordre stable d'un rafraîchissement à l'autre", () => {
    // Trié par nom : un éventail qui se redistribue donnerait
    // l'impression que les boutiques se déplacent toutes seules.
    const a = etalerVille(ville(5)).map((p) => p.etiquette);
    const b = etalerVille(ville(5)).map((p) => p.etiquette);
    expect(a).toEqual(b);
    expect(a).toEqual([...a].sort((x, y) => x.localeCompare(y)));
  });

  it("donne à chaque point une clé différente", () => {
    // Deux points de même clé et MapLibre n'en dessine qu'un.
    const cles = etalerVille(ville(9)).map((p) => p.cle);
    expect(new Set(cles).size).toBe(9);
  });

  it("ne tombe pas sur une ville sans coordonnées", () => {
    expect(etalerVille({ cle: "x", coord: null, boutiques: [{ nom: "A" }] })).toEqual([]);
    expect(etalerVille({ cle: "x", coord: [NaN, 3], boutiques: [{ nom: "A" }] })).toEqual([]);
    expect(etalerVille({ cle: "x", coord: [1, 2], boutiques: [] })).toEqual([]);
    expect(etalerVille(null)).toEqual([]);
  });
});
