import { describe, it, expect } from "vitest";
import { isoVersFr, frVersIso, ageEnJours, todayISO, today } from "../theme";
import { dateMetier } from "../operations";

// La date métier décide dans quelle recette une opération tombe.
// Si elle glisse, la caisse du soir ne tombe plus juste : ces tests la verrouillent.

describe("Conversion des dates", () => {
  it("passe de l'ISO au format lisible", () => {
    expect(isoVersFr("2026-11-28")).toBe("28/11/2026");
  });

  it("retombe sur aujourd'hui si l'ISO est absurde", () => {
    expect(isoVersFr("")).toBe(today());
    expect(isoVersFr("28/11/2026")).toBe(today());
  });

  it("fait l'aller-retour sans perte", () => {
    expect(frVersIso(isoVersFr("2026-01-05"))).toBe("2026-01-05");
  });

  it("refuse une date française mal formée", () => {
    expect(frVersIso("5/1/2026")).toBe("");
  });
});

describe("dateMetier — la date retenue à l'écriture", () => {
  it("garde la date saisie quand elle est valide et passée", () => {
    expect(dateMetier("2026-11-28")).toBe("2026-11-28");
  });

  it("retombe sur aujourd'hui quand rien n'est fourni", () => {
    expect(dateMetier(undefined)).toBe(todayISO());
    expect(dateMetier("")).toBe(todayISO());
  });

  it("refuse une date dans le futur, même venue de l'outbox", () => {
    // Un téléphone dont l'horloge avance ne doit pas créer une recette de demain
    expect(dateMetier("2099-01-01")).toBe(todayISO());
  });

  it("refuse un format inattendu", () => {
    expect(dateMetier("28/11/2026")).toBe(todayISO());
    expect(dateMetier("hier")).toBe(todayISO());
  });

  it("accepte aujourd'hui tel quel", () => {
    expect(dateMetier(todayISO())).toBe(todayISO());
  });
});

describe("ageEnJours — la date métier passe avant l'instant de saisie", () => {
  it("vieillit depuis la date de la boutique, pas depuis created_at", () => {
    // Crédit du 28/11 tapé aujourd'hui : il doit déjà avoir son âge réel
    const ilYA40Jours = new Date(Date.now() - 40 * 86400000);
    const [a, m, j] = ilYA40Jours.toISOString().split("T")[0].split("-");
    const rec = { date: `${j}/${m}/${a}`, created_at: new Date().toISOString() };
    expect(ageEnJours(rec)).toBeGreaterThanOrEqual(39);
  });

  it("utilise date_iso quand il n'y a pas de date française", () => {
    const iso = new Date(Date.now() - 10 * 86400000).toISOString().split("T")[0];
    expect(ageEnJours({ date_iso: iso })).toBeGreaterThanOrEqual(9);
  });

  it("se rabat sur created_at en dernier recours", () => {
    const il5j = new Date(Date.now() - 5 * 86400000).toISOString();
    expect(ageEnJours({ created_at: il5j })).toBe(5);
  });

  it("vaut 0 plutôt que de planter sur un enregistrement vide", () => {
    expect(ageEnJours({})).toBe(0);
    expect(ageEnJours(null)).toBe(0);
  });
});
