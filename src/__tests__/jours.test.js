import { describe, it, expect } from "vitest";
import { etiquetteJour, memeJour } from "../theme";

const ilYA = (jours, h = 12) => {
  const d = new Date();
  d.setDate(d.getDate() - jours);
  d.setHours(h, 0, 0, 0);
  return d.toISOString();
};

describe("etiquette de jour dans le chat", () => {
  it("nomme aujourd'hui et hier", () => {
    expect(etiquetteJour(ilYA(0))).toBe("Aujourd'hui");
    expect(etiquetteJour(ilYA(1))).toBe("Hier");
  });

  it("compte les jours, pas les heures : minuit passe change le jour", () => {
    // Un message a 23h hier et un a 1h ce matin ne sont separes que de deux
    // heures, mais ce sont bien deux jours. C'est l'erreur classique.
    expect(etiquetteJour(ilYA(1, 23))).toBe("Hier");
    expect(etiquetteJour(ilYA(0, 1))).toBe("Aujourd'hui");
  });

  it("nomme le jour dans la semaine ecoulee, avec une majuscule", () => {
    const e = etiquetteJour(ilYA(3));
    expect(e).toMatch(/^(Lundi|Mardi|Mercredi|Jeudi|Vendredi|Samedi|Dimanche)$/);
  });

  it("donne la date complete au-dela d'une semaine", () => {
    expect(etiquetteJour(ilYA(40))).toMatch(/^\d{2} \S+ \d{4}$/);
  });

  it("ne casse pas sur une date absente ou illisible", () => {
    expect(etiquetteJour(null)).toBe("");
    expect(etiquetteJour("pas une date")).toBe("");
  });
});

describe("meme jour", () => {
  it("rapproche deux messages du meme jour, meme a des heures eloignees", () => {
    expect(memeJour(ilYA(0, 1), ilYA(0, 23))).toBe(true);
  });

  it("separe deux messages a cheval sur minuit", () => {
    expect(memeJour(ilYA(1, 23), ilYA(0, 1))).toBe(false);
  });

  it("refuse une date illisible plutot que de tout regrouper", () => {
    expect(memeJour("x", ilYA(0))).toBe(false);
  });
});
