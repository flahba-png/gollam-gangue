import { describe, it, expect, beforeEach, vi } from "vitest";
import { sauverCache, lireCache, ecourterPourCache, LIGNES_CACHE_MAX } from "../cache";

/* ===== LE CACHE HORS-LIGNE FACE AU QUOTA =====

   Tant que PostgREST plafonnait le chargement à 1 000 lignes, le cache
   ne pouvait pas déborder. En réparant ce plafond (pagination.js), on a
   rendu possible un instantané de dizaines de milliers de lignes — donc
   un dépassement du quota de localStorage, environ 5 Mo.

   Et `setItem` était enveloppé dans un try/catch vide : le hors-ligne
   cessait simplement d'être mis à jour, en silence. Un commerçant sans
   réseau l'aurait découvert au pire moment.

   Réparer un mensonge en en créant un autre n'aurait rien réparé. */

const faireLignes = (n) => Array.from({ length: n }, (_, i) => ({ id: i, type: "vente", montant: 1000 }));

beforeEach(() => { localStorage.clear(); });

describe("écourter l'instantané", () => {
  it("laisse un petit historique intact", () => {
    const data = { historique: faireLignes(50), produits: [] };
    expect(ecourterPourCache(data).historique).toHaveLength(50);
    expect(ecourterPourCache(data)._ecourte).toBeUndefined();
  });

  it("écourte un gros historique et dit de combien", () => {
    const data = { historique: faireLignes(20000), produits: [] };
    const r = ecourterPourCache(data);
    expect(r.historique).toHaveLength(LIGNES_CACHE_MAX);
    // Le nombre réel est conservé : l'écran peut le dire au commerçant.
    expect(r._ecourte).toBe(20000);
  });

  it("garde les lignes LES PLUS RÉCENTES", () => {
    /* L'historique arrive trié du plus récent au plus ancien. Garder la
       fin au lieu du début donnerait au commerçant hors ligne les
       opérations de l'an dernier au lieu de celles d'hier. */
    const data = { historique: faireLignes(20000) };
    expect(ecourterPourCache(data).historique[0].id).toBe(0);
  });

  it("ne touche à rien d'autre que l'historique", () => {
    const data = { historique: faireLignes(20000), produits: [{ id: "p1" }], kpi: { ca: 42 } };
    const r = ecourterPourCache(data);
    expect(r.produits).toHaveLength(1);
    expect(r.kpi).toEqual({ ca: 42 });
  });
});

describe("écrire l'instantané", () => {
  it("dit true quand il est écrit, et se relit", () => {
    expect(sauverCache("b1", { produits: [{ id: "p1" }], historique: [] })).toBe(true);
    expect(lireCache("b1").produits).toHaveLength(1);
  });

  it("les totaux rangés ne sont PAS écourtés", () => {
    /* Le cœur du correctif : l'historique affiché est réduit, mais les
       totaux calculés sur la totalité sont conservés tels quels. Sans
       cela, le hors-ligne recalculerait sur les lignes gardées et
       afficherait un chiffre d'affaires amputé. */
    sauverCache("b1", { historique: faireLignes(20000), kpi: { ca: 9999999, benefice: 500000 } });
    const c = lireCache("b1");
    expect(c.historique).toHaveLength(LIGNES_CACHE_MAX);
    expect(c.kpi.ca).toBe(9999999);
  });

  it("retente en plus petit quand le quota refuse", () => {
    // Mieux vaut un hors-ligne partiel que pas de hors-ligne du tout.
    let appels = 0;
    /* L'espion se pose sur Storage.prototype et non sur localStorage :
       jsdom enveloppe l'instance dans un proxy, où une propriété propre
       ajoutée par spyOn n'est jamais consultée. */
    const vrai = Storage.prototype.setItem;
    const espion = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (k, v) {
      appels += 1;
      if (appels === 1) throw new DOMException("quota", "QuotaExceededError");
      return vrai.call(this, k, v);
    });
    expect(sauverCache("b1", { historique: faireLignes(5000) })).toBe(true);
    expect(appels).toBe(2);
    expect(lireCache("b1")._reduit).toBe(true);
    expect(lireCache("b1").historique).toHaveLength(300);
    espion.mockRestore();
  });

  it("DIT FALSE quand il ne peut rien écrire, au lieu de se taire", () => {
    /* C'était le défaut : un try/catch vide. L'appelant ne pouvait pas
       savoir que le hors-ligne avait cessé de se mettre à jour. */
    const espion = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("quota", "QuotaExceededError");
    });
    expect(sauverCache("b1", { historique: faireLignes(5000) })).toBe(false);
    espion.mockRestore();
  });
});
