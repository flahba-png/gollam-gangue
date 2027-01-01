/* PERMS_TOUT = l'accès complet de l'administrateur — 1er janvier 2027.
   Source de vérité partagée avec le verrou base (migration 77). */
import { describe, it, expect } from "vitest";
import { PERMS_TOUT, PERMS_GERANT, TOUTES_PERMS } from "../permissions";

describe("PERMS_TOUT", () => {
  it("donne TOUTES les permissions, sans exception", () => {
    expect(TOUTES_PERMS.length).toBeGreaterThan(0);
    for (const k of TOUTES_PERMS) expect(PERMS_TOUT[k]).toBe(true);
    expect(Object.keys(PERMS_TOUT).sort()).toEqual([...TOUTES_PERMS].sort());
  });
  it("va plus loin que le gérant : journal + vue d'ensemble compris", () => {
    // C'est la différence voulue avec PERMS_GERANT.
    expect(PERMS_GERANT.journal_voir).toBe(false);
    expect(PERMS_GERANT.boutiques_toutes_voir).toBe(false);
    expect(PERMS_TOUT.journal_voir).toBe(true);
    expect(PERMS_TOUT.boutiques_toutes_voir).toBe(true);
  });
});
