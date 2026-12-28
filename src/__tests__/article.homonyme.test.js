/* DEUX ARTICLES DU MÊME NOM — 28 décembre 2026.

   `maybeSingle()` ÉCHOUE quand deux lignes correspondent. Dix-huit
   appels ne récupéraient que `data` et jetaient l'erreur : la correction
   de stock était sautée en silence, ou une TROISIÈME ligne du même nom
   était insérée. Un client rendait un article, le stock ne revenait
   jamais, et l'écran affichait « ✅ ».

   Ces tests gardent la règle : on ne devine pas lequel des deux articles
   reçoit la marchandise — on refuse et on dit quoi corriger. */
import { describe, it, expect, vi, beforeEach } from "vitest";

const etat = { lignes: [], erreur: null, inserts: [], updates: [] };

vi.mock("../supabase", () => ({
  supabase: {
    from: (table) => {
      const b = {};
      b.select = () => b; b.eq = () => b; b.ilike = () => b; b.order = () => b;
      b.in = () => b; b.gte = () => b; b.limit = () => b;
      b.maybeSingle = async () => ({ data: null, error: null });
      b.single = async () => ({ data: { id: 1 }, error: null });
      b.insert = (row) => {
        etat.inserts.push({ table, row });
        const r = { data: [{ id: 1 }], error: null };
        return { select: () => ({ single: async () => r, then: (f) => Promise.resolve(r).then(f) }),
                 then: (f) => Promise.resolve(r).then(f) };
      };
      b.update = (row) => {
        etat.updates.push({ table, row });
        const u = { eq: () => u, in: () => u, select: async () => ({ data: [{ id: 1 }], error: null }),
                    then: (f) => Promise.resolve({ error: null }).then(f) };
        return u;
      };
      b.then = (f) => {
        if (table === "produits") {
          return Promise.resolve({ data: etat.lignes, error: etat.erreur }).then(f);
        }
        return Promise.resolve({ data: [], error: null }).then(f);
      };
      return b;
    },
  },
}));

import { trouverArticleParNom, raisonIntrouvable } from "../articleParNom";
import { ecrireOperation } from "../operations";

const ARTICLE = { id: "p1", nom: "CASQUE SONLINK", stock: 10, prix_achat: 3000, prix_vente: 5000 };

beforeEach(() => {
  etat.lignes = []; etat.erreur = null; etat.inserts = []; etat.updates = [];
});

describe("retrouver un article par son nom", () => {
  it("le rend quand il est seul", async () => {
    etat.lignes = [ARTICLE];
    const r = await trouverArticleParNom("b1", "CASQUE SONLINK");
    expect(r.produit?.id).toBe("p1");
    expect(r.plusieurs).toBe(false);
    expect(r.erreur).toBe(null);
  });

  it("dit « plusieurs » au lieu de dire « rien »", async () => {
    // C'est TOUT le défaut : deux lignes se lisaient « article inconnu ».
    etat.lignes = [ARTICLE, { ...ARTICLE, id: "p2" }];
    const r = await trouverArticleParNom("b1", "CASQUE SONLINK");
    expect(r.plusieurs).toBe(true);
    expect(r.produit).toBe(null);
  });

  it("distingue l'absence de l'ambiguïté", async () => {
    etat.lignes = [];
    const r = await trouverArticleParNom("b1", "INCONNU");
    expect(r.produit).toBe(null);
    expect(r.plusieurs).toBe(false);
    expect(r.erreur).toBe(null);
  });

  it("remonte une panne de lecture au lieu de l'avaler", async () => {
    etat.erreur = { message: "réseau coupé" };
    const r = await trouverArticleParNom("b1", "CASQUE SONLINK");
    expect(r.erreur).toBe("réseau coupé");
    expect(r.produit).toBe(null);
  });

  it("ne lit rien sans boutique ni nom", async () => {
    etat.lignes = [ARTICLE];
    expect((await trouverArticleParNom(null, "CASQUE")).produit).toBe(null);
    expect((await trouverArticleParNom("b1", "   ")).produit).toBe(null);
  });
});

describe("expliquer l'échec en français de commerçant", () => {
  it("ne dit rien quand l'article est trouvé", () => {
    expect(raisonIntrouvable({ produit: ARTICLE }, "CASQUE")).toBe(null);
  });

  it("nomme l'ambiguïté, et pas une absence", () => {
    const m = raisonIntrouvable({ produit: null, plusieurs: true }, "CASQUE");
    expect(m).toMatch(/deux articles portent ce nom/i);
    expect(m).not.toMatch(/absent/i);
  });

  it("nomme la panne de réseau", () => {
    const m = raisonIntrouvable({ produit: null, erreur: "réseau coupé" }, "CASQUE");
    expect(m).toMatch(/n'a pas répondu/i);
  });

  it("nomme l'absence réelle", () => {
    const m = raisonIntrouvable({ produit: null, plusieurs: false, erreur: null }, "CASQUE");
    expect(m).toMatch(/absent du catalogue/i);
  });
});

describe("une vente refuse d'avancer sur un nom ambigu", () => {
  it("refuse, et dit quoi corriger", async () => {
    etat.lignes = [ARTICLE, { ...ARTICLE, id: "p2" }];
    const r = await ecrireOperation(
      { action: "vente", lignes: [{ nom: "CASQUE SONLINK", quantite: 1, prixVente: 5000 }], modePaiement: "especes" },
      "b1", "Amadou");
    expect(r.ok).toBe(false);
    expect(r.err).toMatch(/[Dd]eux articles portent le nom/);
  });

  it("ne dit plus « introuvable » pour un article bien présent", async () => {
    etat.lignes = [ARTICLE, { ...ARTICLE, id: "p2" }];
    const r = await ecrireOperation(
      { action: "vente", lignes: [{ nom: "CASQUE SONLINK", quantite: 1, prixVente: 5000 }], modePaiement: "especes" },
      "b1", "Amadou");
    expect(r.err).not.toMatch(/introuvable/i);
  });

  it("n'écrit rien en base dans ce cas", async () => {
    etat.lignes = [ARTICLE, { ...ARTICLE, id: "p2" }];
    await ecrireOperation(
      { action: "vente", lignes: [{ nom: "CASQUE SONLINK", quantite: 1, prixVente: 5000 }], modePaiement: "especes" },
      "b1", "Amadou");
    expect(etat.inserts.filter(i => i.table === "historique")).toHaveLength(0);
  });
});

describe("une entrée de stock ne crée pas une ligne de plus", () => {
  it("refuse quand deux articles portent le nom", async () => {
    etat.lignes = [ARTICLE, { ...ARTICLE, id: "p2" }];
    const r = await ecrireOperation(
      { action: "stock", nom: "CASQUE SONLINK", quantite: 5, prixVente: 5000, prixAchat: 3000 },
      "b1", "Amadou");
    expect(r.ok).toBe(false);
    expect(r.err).toMatch(/[Dd]eux articles portent le nom/);
  });

  it("et surtout : n'insère AUCUN nouvel article", async () => {
    // Le doublon se multipliait à chaque réception : la branche
    // « article inconnu » insérait une ligne de plus.
    etat.lignes = [ARTICLE, { ...ARTICLE, id: "p2" }];
    await ecrireOperation(
      { action: "stock", nom: "CASQUE SONLINK", quantite: 5 },
      "b1", "Amadou");
    expect(etat.inserts.filter(i => i.table === "produits")).toHaveLength(0);
  });

  it("refuse aussi quand le catalogue ne répond pas", async () => {
    etat.erreur = { message: "réseau coupé" };
    const r = await ecrireOperation(
      { action: "stock", nom: "CASQUE SONLINK", quantite: 5 },
      "b1", "Amadou");
    expect(r.ok).toBe(false);
    expect(etat.inserts.filter(i => i.table === "produits")).toHaveLength(0);
  });
});
