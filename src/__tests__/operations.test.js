import { describe, it, expect, beforeEach, vi } from "vitest";

// Supabase mocké : petit moteur de requêtes en mémoire qui enregistre les écritures.
const etat = { produits: {}, plafond: null, dettes: [], inserts: [], updates: [], collision: 0 };

vi.mock("../supabase", () => ({
  supabase: {
    from: (table) => {
      const b = { _table: table, _ilike: null };
      b.select = () => b;
      b.eq = (col, val) => { if (col === "id") b._id = val; return b; };
      b.ilike = (_col, val) => { b._ilike = String(val || "").replace(/%/g, ""); return b; };
      b.maybeSingle = async () => {
        if (table === "produits") {
          const parNom = etat.produits[b._ilike];
          const parId = Object.values(etat.produits).find(p => p.id === b._id);
          return { data: parNom || parId || null };
        }
        if (table === "plafonds") return { data: etat.plafond };
        return { data: null };
      };
      /* `.limit()` : depuis le 28 déc. 2026, la recherche d'un article par
         son nom passe par src/articleParNom.js, qui demande DEUX lignes au
         lieu d'un maybeSingle() — c'est ainsi qu'il distingue « absent » de
         « deux articles du même nom », au lieu de confondre les deux. */
      b.limit = () => b;
      // `await builder` direct (liste des dettes du client, ou recherche d'article)
      b.then = (resolve) => {
        if (table === "credits") return Promise.resolve({ data: etat.dettes }).then(resolve);
        if (table === "produits") {
          const parNom = etat.produits[b._ilike];
          const parId = Object.values(etat.produits).find(p => p.id === b._id);
          const trouve = parNom || parId;
          return Promise.resolve({ data: trouve ? [trouve] : [], error: null }).then(resolve);
        }
        return Promise.resolve({ data: [] }).then(resolve);
      };
      // insert(...) s'attend directement, ou se chaîne en .select("id") quand
      // l'appelant a besoin de l'id créé (réception d'un produit nouveau).
      b.insert = (row) => {
        etat.inserts.push({ table, row });
        const res = { data: [{ id: 999 }], error: null };
        return {
          select: async () => res,
          then: (resolve) => Promise.resolve({ error: null }).then(resolve),
        };
      };
      // update(...).eq(...).eq(...).select() : écriture conditionnelle.
      // `etat.collision` simule une autre caisse passée entre la lecture et l'écriture.
      b.update = (patch) => {
        const u = { _table: table, _conds: {} };
        u.eq = (col, val) => { u._conds[col] = val; return u; };
        u.in = (col, vals) => { u._conds[col] = vals; return u; };
        u.select = async () => {
          if (table === "produits" && etat.collision > 0) { etat.collision--; return { data: [], error: null }; }
          etat.updates.push({ table, patch });
          return { data: [{ id: u._conds.id ?? 1 }], error: null };
        };
        u.then = (res) => { etat.updates.push({ table, patch }); return Promise.resolve({ error: null }).then(res); };
        return u;
      };
      return b;
    },
  },
}));

import { ecrireOperation } from "../operations";

const insere = (table) => etat.inserts.filter(i => i.table === table);

beforeEach(() => {
  etat.produits = {};
  etat.plafond = null;
  etat.dettes = [];
  etat.inserts = [];
  etat.updates = [];
  etat.collision = 0;
});

describe("ecrireOperation — saisies simultanees (deux caisses)", () => {
  it("recommence si une autre caisse a modifie le stock entre-temps", async () => {
    etat.produits["Pneu"] = { id: 1, nom: "Pneu", stock: 10, prix_vente: 1000, prix_achat: 600 };
    etat.collision = 2; // deux tentatives echouent avant de passer
    const r = await ecrireOperation({ action: "vente", lignes: [{ nom: "Pneu", quantite: 2, prixVente: 1000 }], isCredit: false, client: "", avance: 0 }, "b1");
    expect(r.ok).toBe(true);
    expect(etat.updates.find(u => u.table === "produits").patch.stock).toBe(8);
  });

  it("abandonne proprement si le stock reste sollicite", async () => {
    etat.produits["Pneu"] = { id: 1, nom: "Pneu", stock: 10, prix_vente: 1000, prix_achat: 600 };
    etat.collision = 99; // personne ne laisse jamais la place
    const r = await ecrireOperation({ action: "vente", lignes: [{ nom: "Pneu", quantite: 2, prixVente: 1000 }], isCredit: false, client: "", avance: 0 }, "b1");
    expect(r.ok).toBe(false);
    expect(etat.inserts).toHaveLength(0); // aucune vente enregistree
  });
});

describe("ecrireOperation — vente comptant", () => {
  it("décrémente le stock et journalise montant + bénéfice", async () => {
    etat.produits["Pneu"] = { id: 1, nom: "Pneu", stock: 10, prix_vente: 1000, prix_achat: 600, frais_unitaire: 50 };
    const r = await ecrireOperation({ action: "vente", lignes: [{ nom: "Pneu", quantite: 2, prixVente: 1000 }], isCredit: false, client: "", avance: 0 }, "b1", "Amadou");
    expect(r.ok).toBe(true);
    // Stock : 10 − 2 = 8
    expect(etat.updates.find(u => u.table === "produits").patch.stock).toBe(8);
    // Historique : total 2000, marge (1000−650)×2 = 700, vendeur étiqueté
    const log = insere("historique")[0].row;
    expect(log.montant).toBe(2000);
    expect(log.benefice_etabli).toBe(700);
    expect(log.vendeur_nom).toBe("Amadou");
  });

  it("refuse la vente si le stock est insuffisant, sans rien écrire", async () => {
    etat.produits["Filtre"] = { id: 2, nom: "Filtre", stock: 1, prix_vente: 500, prix_achat: 300 };
    const r = await ecrireOperation({ action: "vente", lignes: [{ nom: "Filtre", quantite: 5 }], isCredit: false, client: "", avance: 0 }, "b1");
    expect(r.ok).toBe(false);
    expect(r.err).toContain("Stock insuffisant");
    expect(etat.updates).toHaveLength(0);
    expect(etat.inserts).toHaveLength(0);
  });

  it("refuse un produit introuvable", async () => {
    const r = await ecrireOperation({ action: "vente", lignes: [{ nom: "Fantôme", quantite: 1 }], isCredit: false, client: "", avance: 0 }, "b1");
    expect(r.ok).toBe(false);
    expect(r.err).toContain("introuvable");
  });

  it("la remise sort du total ET de la marge", async () => {
    etat.produits["Pneu"] = { id: 1, nom: "Pneu", stock: 10, prix_vente: 1000, prix_achat: 600 };
    await ecrireOperation({ action: "vente", lignes: [{ nom: "Pneu", quantite: 1, prixVente: 1000 }], remise: 100, isCredit: false, client: "", avance: 0 }, "b1");
    const log = insere("historique")[0].row;
    expect(log.montant).toBe(900);          // 1000 − 100
    expect(log.benefice_etabli).toBe(300);  // 400 − 100
  });
});

describe("ecrireOperation — crédit et plafond", () => {
  it("bloque un crédit qui dépasse le plafond du client", async () => {
    etat.produits["Pneu"] = { id: 1, nom: "Pneu", stock: 10, prix_vente: 1000, prix_achat: 600 };
    etat.plafond = { plafond: 5000 };
    etat.dettes = [{ reste_a_payer: 4500 }];
    const r = await ecrireOperation({ action: "vente", lignes: [{ nom: "Pneu", quantite: 1, prixVente: 1000 }], isCredit: true, client: "Koffi", avance: 0 }, "b1");
    expect(r.ok).toBe(false);
    expect(r.err).toContain("Plafond dépassé");
    expect(etat.updates).toHaveLength(0); // le stock n'a pas bougé
  });

  it("accepte un crédit sous le plafond et crée la fiche de dette", async () => {
    etat.produits["Pneu"] = { id: 1, nom: "Pneu", stock: 10, prix_vente: 1000, prix_achat: 600 };
    etat.plafond = { plafond: 5000 };
    etat.dettes = [];
    const r = await ecrireOperation({ action: "vente", lignes: [{ nom: "Pneu", quantite: 1, prixVente: 1000 }], isCredit: true, client: "Koffi", avance: 200, clientPhone: "07" }, "b1");
    expect(r.ok).toBe(true);
    const credit = insere("credits")[0].row;
    expect(credit.reste_a_payer).toBe(800); // 1000 − 200 d'avance
    expect(credit.client).toBe("Koffi");
  });
});

describe("ecrireOperation — réception stock", () => {
  it("additionne au stock d'un produit existant", async () => {
    etat.produits["Pneu"] = { id: 1, nom: "Pneu", stock: 5, prix_vente: 1000, prix_achat: 600 };
    const r = await ecrireOperation({ action: "ajout", nom: "Pneu", quantite: 7, prixAchat: 650, prixVente: 1100 }, "b1");
    expect(r.ok).toBe(true);
    const patch = etat.updates.find(u => u.table === "produits").patch;
    expect(patch.stock).toBe(12);           // 5 + 7
    expect(patch.prix_achat).toBe(650);     // prix mis à jour
  });

  it("crée le produit s'il n'existe pas", async () => {
    const r = await ecrireOperation({ action: "ajout", nom: "Bougie", quantite: 10, prixAchat: 200, prixVente: 400 }, "b1");
    expect(r.ok).toBe(true);
    const prod = insere("produits")[0].row;
    expect(prod.nom).toBe("Bougie");
    expect(prod.stock).toBe(10);
  });
});

describe("ecrireOperation — date métier de l'opération", () => {
  const auj = new Date().toISOString().split("T")[0];

  it("fait tomber la vente au jour saisi, pas au jour de la frappe", async () => {
    etat.produits["Pneu"] = { id: 1, nom: "Pneu", stock: 10, prix_vente: 1000, prix_achat: 600 };
    await ecrireOperation({ dateOp: "2026-11-28", action: "vente", lignes: [{ nom: "Pneu", quantite: 1, prixVente: 1000 }], isCredit: false, client: "", avance: 0 }, "b1");
    const log = insere("historique")[0].row;
    expect(log.date_iso).toBe("2026-11-28"); // la recette du 28, pas celle du jour
    expect(log.heure).toMatch(/^\d{2}:\d{2}$/); // l'heure reste la trace réelle
  });

  it("datera la créance au même jour que la vente", async () => {
    etat.produits["Pneu"] = { id: 1, nom: "Pneu", stock: 10, prix_vente: 1000, prix_achat: 600 };
    await ecrireOperation({ dateOp: "2026-11-28", action: "vente", lignes: [{ nom: "Pneu", quantite: 1, prixVente: 1000 }], isCredit: true, client: "Koffi", avance: 0 }, "b1");
    expect(insere("credits")[0].row.date).toBe("28/11/2026");
  });

  it("retombe sur aujourd'hui quand la saisie ne donne pas de date", async () => {
    await ecrireOperation({ action: "depense", nom: "Carburant", montantDepense: 5000 }, "b1");
    expect(insere("historique")[0].row.date_iso).toBe(auj);
  });

  it("refuse une date future venue d'un appareil mal réglé", async () => {
    await ecrireOperation({ dateOp: "2099-01-01", action: "depense", nom: "Loyer", montantDepense: 1000 }, "b1");
    expect(insere("historique")[0].row.date_iso).toBe(auj);
  });

  it("marque le dernier mouvement du produit vendu", async () => {
    etat.produits["Pneu"] = { id: 1, nom: "Pneu", stock: 10, prix_vente: 1000, prix_achat: 600 };
    await ecrireOperation({ dateOp: "2026-11-28", action: "vente", lignes: [{ nom: "Pneu", quantite: 1, prixVente: 1000 }], isCredit: false, client: "", avance: 0 }, "b1");
    const marque = etat.updates.find(u => u.patch.dernier_mouvement);
    expect(marque.patch.dernier_mouvement).toBe("2026-11-28");
  });

  it("marque aussi le dernier mouvement à la réception de stock", async () => {
    etat.produits["Pneu"] = { id: 1, nom: "Pneu", stock: 5, prix_vente: 1000, prix_achat: 600 };
    await ecrireOperation({ dateOp: "2026-11-28", action: "ajout", nom: "Pneu", quantite: 3 }, "b1");
    expect(etat.updates.find(u => u.patch.dernier_mouvement).patch.dernier_mouvement).toBe("2026-11-28");
  });
});

describe("ecrireOperation — paiement mixte", () => {
  it("étiquette 'mixte' quand plusieurs modes sont répartis", async () => {
    etat.produits["Pneu"] = { id: 1, nom: "Pneu", stock: 10, prix_vente: 1000, prix_achat: 600 };
    await ecrireOperation({ action: "vente", lignes: [{ nom: "Pneu", quantite: 1, prixVente: 1000 }], isCredit: false, client: "", avance: 0, paiements: { especes: 600, wave: 400 } }, "b1");
    const log = insere("historique")[0].row;
    expect(log.mode_paiement).toBe("mixte");
    expect(log.paiements).toEqual({ especes: 600, wave: 400 });
  });
});
