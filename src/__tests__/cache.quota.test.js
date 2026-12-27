import { describe, it, expect, beforeEach, vi } from "vitest";
import { sauverCache, lireCache, ecourterPourCache, LIGNES_CACHE_MAX, PALIERS, alegerFacture, alegerPourCache } from "../cache";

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

  it("descend d'un palier quand le quota refuse, pas jusqu'en bas", () => {
    /* L'ancien repli tombait de 3 000 lignes à 300 d'un seul coup. Entre
       les deux il y a pourtant beaucoup de place : un téléphone qui
       refuse 3 000 opérations en accepte souvent 1 500. Le commerçant
       perdait cinq mois de consultation hors ligne pour rien. */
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
    // Le palier juste en dessous, et non le plus petit de tous.
    expect(lireCache("b1").historique).toHaveLength(1500);
    espion.mockRestore();
  });

  it("efface l'ancien instantané en tout dernier recours", () => {
    /* L'instantané précédent occupe peut-être justement la place qui
       manque. On ne l'efface qu'une fois TOUS les paliers refusés : le
       faire d'abord laisserait le commerçant sans aucun hors-ligne à la
       moindre erreur passagère. */
    const vraiSet = Storage.prototype.setItem;
    const vraiRm = Storage.prototype.removeItem;
    let efface = false;
    let essaisAvantEffacement = 0;

    const espionRm = vi.spyOn(Storage.prototype, "removeItem").mockImplementation(function (k) {
      efface = true;
      return vraiRm.call(this, k);
    });
    const espionSet = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (k, v) {
      // Le stockage refuse tout tant que la place n'a pas été libérée.
      if (!efface) { essaisAvantEffacement += 1; throw new DOMException("quota", "QuotaExceededError"); }
      return vraiSet.call(this, k, v);
    });

    expect(sauverCache("b1", { historique: faireLignes(5000) })).toBe(true);
    expect(efface).toBe(true);
    // Tous les paliers ont été tentés AVANT d'effacer quoi que ce soit.
    expect(essaisAvantEffacement).toBe(PALIERS.length);

    espionSet.mockRestore();
    espionRm.mockRestore();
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

/* ════════════════════════════════════════════════════════════════
   ON N'EMPORTE PAS LA FACTURE ENTIÈRE — 27 décembre 2026.

   « Mémoire du téléphone pleine », sur un catalogue de 487 articles.
   Le poids venait de `details_facture` : chaque opération emportait
   le détail complet de sa facture, ligne par ligne. Inutile hors
   ligne — imprimer un reçu, faire un retour ou corriger une vente
   réclament le réseau de toute façon.
   ════════════════════════════════════════════════════════════════ */
describe("alléger les factures", () => {
  const facture = {
    client: "Ali", clientPhone: "0700000000", article: "2x Capot", total: 6000,
    reste: 4000, type: "Vente à Crédit", remise: 0,
    lignes: [{ produitId: "p1", nom: "Capot batterie AP125-30 noire", qte: 2, pu: 3000, total: 6000 }],
  };

  it("le détail des lignes ne part pas dans le cache", () => {
    expect(alegerFacture(facture).lignes).toBeUndefined();
  });

  it("ce qui s'affiche hors ligne reste", () => {
    const a = alegerFacture(facture);
    expect(a.client).toBe("Ali");
    expect(a.total).toBe(6000);
    expect(a.reste).toBe(4000);
    expect(a.type).toBe("Vente à Crédit");
  });

  it("l'absence du détail est DITE, pas déguisée en vente vide", () => {
    /* « il n'y a pas d'articles » et « je n'ai pas emporté le détail »
       ne sont pas la même chose. Un écran doit pouvoir faire la
       différence. */
    expect(alegerFacture(facture)._detailAbsent).toBe(true);
    expect(alegerFacture({ client: "Ali" })._detailAbsent).toBeUndefined();
  });

  it("un champ lourd ajouté demain n'entre pas par surprise", () => {
    // La liste dit ce qu'on GARDE, pas ce qu'on jette.
    expect(alegerFacture({ ...facture, photos: ["…"] }).photos).toBeUndefined();
  });

  it("l'instantané entier s'allège, et le reste ne bouge pas", () => {
    const data = { historique: [{ id: 1, texte: "vente", details_facture: facture }], produits: [{ id: "p1" }], kpi: { ca: 42 } };
    const r = alegerPourCache(data);
    expect(r.historique[0].details_facture.lignes).toBeUndefined();
    expect(r.historique[0].texte).toBe("vente");
    expect(r.produits).toHaveLength(1);
    expect(r.kpi).toEqual({ ca: 42 });
  });

  it("une opération sans facture traverse sans dommage", () => {
    const data = { historique: [{ id: 1, type: "depense", montant: 500 }] };
    expect(alegerPourCache(data).historique[0].montant).toBe(500);
  });

  it("l'instantané écrit est bien allégé", () => {
    sauverCache("b2", { historique: [{ id: 1, details_facture: facture }] });
    expect(lireCache("b2").historique[0].details_facture.lignes).toBeUndefined();
    expect(lireCache("b2").historique[0].details_facture.client).toBe("Ali");
  });
});
