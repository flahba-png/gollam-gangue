/* LA FILE HORS-LIGNE : NE RIEN PERDRE, NE RIEN COMPTER DEUX FOIS.

   Deux défauts trouvés en revérifiant tous les coins, dans le chemin qui
   compte le plus ici — celui du réseau faible.

   1. L'ÉCRITURE DANS LA FILE POUVAIT ÉCHOUER EN SILENCE. fallback.js et
      idempotence.js protègent tous deux leur setItem contre un stockage
      plein ; outbox.js, non — et c'est le seul dont la perte coûte une
      vente. cache.js documente lui-même la limite d'environ 5 Mo et la
      remplit volontairement pour permettre le hors-ligne. Le cache sature,
      et la vente suivante ne rentre pas en file : avant, l'exception
      remontait hors de la mise en file, donc ni message, ni bip, et une
      vente qui n'a jamais existé.

   2. LA SYNCHRONISATION POUVAIT REPARTIR SUR ELLE-MÊME (testé dans
      boutons.vides, sur le source d'App.jsx). */
import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { lireOutbox, ajouterOutbox, retirerOutbox, tailleOutbox } from "../outbox";

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("mettre une opération en file", () => {
  it("une opération acceptée est bien en file, et le dit", () => {
    const r = ajouterOutbox({ id: "op1", donnees: { action: "vente" } });
    expect(r.ok).toBe(true);
    expect(r.taille).toBe(1);
    expect(lireOutbox()).toHaveLength(1);
  });

  it("QUAND LA MÉMOIRE EST PLEINE, la file le dit au lieu de faire semblant", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      const e = new Error("QuotaExceededError"); e.name = "QuotaExceededError"; throw e;
    });
    const r = ajouterOutbox({ id: "op1", donnees: { action: "vente" } });
    // Avant : l'exception remontait et la vente disparaissait sans un mot.
    expect(r.ok).toBe(false);
  });

  it("et elle ne lève pas : l'écran doit pouvoir afficher son message", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    expect(() => ajouterOutbox({ id: "op1", donnees: {} })).not.toThrow();
  });

  it("retirer une opération ne touche pas aux autres", () => {
    ajouterOutbox({ id: "a" }); ajouterOutbox({ id: "b" });
    retirerOutbox("a");
    expect(lireOutbox().map(x => x.id)).toEqual(["b"]);
    expect(tailleOutbox()).toBe(1);
  });

  it("un stockage illisible ne fait pas planter la lecture", () => {
    localStorage.setItem("gangue_outbox", "{ pas du json");
    expect(lireOutbox()).toEqual([]);
  });
});
