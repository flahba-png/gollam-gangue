import { describe, it, expect, vi, beforeEach } from "vitest";
import { estPanneReseau, fetchAvecDelai } from "../reseau";

describe("Distinguer une panne de réseau d'un refus de la base", () => {
  it("reconnaît un abandon pour cause de délai dépassé", () => {
    const e = new Error("The operation was aborted"); e.name = "AbortError";
    expect(estPanneReseau(e)).toBe(true);
  });

  it("reconnaît une coupure pendant l'envoi", () => {
    expect(estPanneReseau(new TypeError("Failed to fetch"))).toBe(true);
    expect(estPanneReseau({ message: "NetworkError when attempting to fetch resource" })).toBe(true);
  });

  it("ne confond PAS un refus de la base avec une panne réseau", () => {
    // Rejouer celle-ci ne servirait à rien : la base a dit non, et elle
    // redira non. Le vendeur doit le voir tout de suite.
    expect(estPanneReseau({ code: "42501", message: "row-level security policy" })).toBe(false);
    expect(estPanneReseau({ code: "23505", message: "duplicate key" })).toBe(false);
    expect(estPanneReseau({ code: "PGRST204", message: "column not found" })).toBe(false);
  });

  it("ne voit pas de panne là où il n'y a pas d'erreur", () => {
    expect(estPanneReseau(null)).toBe(false);
  });
});

describe("Aucune requête ne doit attendre indéfiniment", () => {
  beforeEach(() => { vi.restoreAllMocks(); });

  it("abandonne la requête au bout du délai", async () => {
    vi.useFakeTimers();
    // Un serveur qui ne répond jamais : exactement le réseau faible.
    global.fetch = vi.fn((url, opts) => new Promise((_, rejeter) => {
      opts.signal.addEventListener("abort", () => {
        const e = new Error("aborted"); e.name = "AbortError"; rejeter(e);
      });
    }));
    const p = fetchAvecDelai(15000)("https://exemple.test/x", {});
    const attendu = expect(p).rejects.toThrow(/abort/i);
    await vi.advanceTimersByTimeAsync(15001);
    await attendu;
    vi.useRealTimers();
  });

  it("laisse passer normalement une requête qui répond", async () => {
    global.fetch = vi.fn(async () => ({ ok: true, status: 200 }));
    const r = await fetchAvecDelai(15000)("https://exemple.test/x", {});
    expect(r.status).toBe(200);
  });
});
