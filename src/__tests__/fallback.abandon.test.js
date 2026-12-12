import { describe, it, expect } from "vitest";
import { estIndisponible } from "../fallback";

// Ce que `fetchAvecDelai` produit quand les 15 secondes sont écoulées : le
// navigateur annule la requête. Le message ne contient ni « fetch » ni
// « network » — c'est le NOM qui dit ce qui s'est passé.
const ABANDON = Object.assign(new Error("signal is aborted without reason"), { name: "AbortError" });

describe("Réseau qui répond sans rien laisser passer", () => {
  it("reconnaît l'abandon au bout de 15 secondes", () => {
    // Sans ça, l'écran affichait une liste vide au lieu du stockage local :
    // « aucun bon de commande » alors que les siens existent.
    expect(estIndisponible(ABANDON)).toBe(true);
  });

  it("reconnaît aussi un TimeoutError", () => {
    expect(estIndisponible(Object.assign(new Error("The operation timed out"), { name: "TimeoutError" }))).toBe(true);
  });

  it("reconnaît l'abandon même sans nom, par son message", () => {
    // Selon le navigateur, le message varie : « The user aborted a request »,
    // « signal is aborted », « The operation was aborted ».
    expect(estIndisponible(new Error("The user aborted a request."))).toBe(true);
    expect(estIndisponible(new Error("The operation was aborted"))).toBe(true);
  });

  it("reconnaît toujours les pannes déjà couvertes", () => {
    expect(estIndisponible(new Error("Failed to fetch"))).toBe(true);
    expect(estIndisponible(new Error("NetworkError when attempting to fetch"))).toBe(true);
    expect(estIndisponible({ message: "Could not find the table 'public.promotions'" })).toBe(true);
  });

  it("ne confond PAS un refus de la base avec une panne", () => {
    // Celui-ci doit remonter au vendeur, pas partir en stockage local : le
    // rejouer plus tard ne servirait à rien.
    expect(estIndisponible({ code: "23505", message: "duplicate key value violates unique constraint" })).toBe(false);
    expect(estIndisponible({ code: "42501", message: "new row violates row-level security policy" })).toBe(false);
  });

  it("ne lève rien sur null", () => {
    expect(estIndisponible(null)).toBe(false);
    expect(estIndisponible(undefined)).toBe(false);
  });
});
