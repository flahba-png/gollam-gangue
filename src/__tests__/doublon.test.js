import { describe, it, expect, vi, beforeEach } from "vitest";

// Journal des écritures réellement parties vers la base.
let ecritures = [];
// Numéros d'opération que la base connaît déjà.
let dejaEnBase = new Set();
// Table qui refuse l'écriture (simulation de coupure).
let tableQuiEchoue = null;

const faireRequete = (table) => {
  let derniere = null, filtreOpId = null, charge = null;
  const b = {
    select() { return b; },
    eq(col, val) { if (col === "op_id") filtreOpId = val; return b; },
    ilike() { return b; },
    in() { return b; },
    limit() { return b; },
    order() { return b; },
    insert(v) { derniere = "insert"; charge = v; return b; },
    update(v) { derniere = "update"; charge = v; return b; },
    delete() { derniere = "delete"; return b; },
    async maybeSingle() {
      if (table === "produits") return { data: { id: "p1", nom: "PATIN CD110", stock: 100, prix_achat: 500, prix_vente: 1000 }, error: null };
      return { data: null, error: null };
    },
    then(resoudre) {
      // Lecture « cette opération est-elle déjà passée ? »
      if (table === "historique" && derniere === null && filtreOpId !== null) {
        return Promise.resolve({ data: dejaEnBase.has(filtreOpId) ? [{ id: 1 }] : [], error: null }).then(resoudre);
      }
      if (derniere === "insert" || derniere === "update") {
        if (tableQuiEchoue === table) {
          return Promise.resolve({ data: null, error: { message: "Failed to fetch" } }).then(resoudre);
        }
        ecritures.push({ table, type: derniere, charge });
        if (table === "historique" && charge?.op_id) dejaEnBase.add(charge.op_id);
      }
      /* `select()` ne marque rien : une recherche d'article arrive donc
         ici avec `derniere` à null. Depuis le 28 déc. 2026 elle passe par
         .limit(2) (src/articleParNom.js) et doit rendre l'article ENTIER. */
      if (table === "produits" && (derniere === "select" || derniere === null)) {
        return Promise.resolve({
          data: [{ id: "p1", nom: "PATIN CD110", stock: 100, prix_achat: 500, prix_vente: 1000 }],
          error: null,
        }).then(resoudre);
      }
      return Promise.resolve({ data: [{ id: "x1" }], error: null }).then(resoudre);
    },
  };
  return b;
};

vi.mock("../supabase", () => ({ supabase: { from: (t) => faireRequete(t) } }));

import { ecrireOperation } from "../operations";

const VENTE = { action: "vente", lignes: [{ nom: "PATIN CD110", quantite: 2, prixVente: 1000 }], modePaiement: "especes" };
const majStock = () => ecritures.filter(e => e.table === "produits" && e.type === "update" && "stock" in (e.charge || {}));
const ventesEcrites = () => ecritures.filter(e => e.table === "historique" && e.type === "insert");

beforeEach(() => { ecritures = []; dejaEnBase = new Set(); tableQuiEchoue = null; localStorage.clear(); });

describe("Une opération rejouée ne doit JAMAIS être comptée deux fois", () => {
  it("ne réécrit rien si la base connaît déjà ce numéro", async () => {
    dejaEnBase.add("op-123");
    const r = await ecrireOperation(VENTE, "b1", "Patron", "op-123");
    expect(r.ok).toBe(true);
    expect(r.deja).toBe(true);
    // Le cas réel : la vente était passée, la réponse s'était perdue.
    // Rejouer ne doit toucher ni au stock, ni à la recette.
    expect(ecritures).toEqual([]);
  });

  it("ne déduit pas le stock deux fois quand seul l'enregistrement avait raté", async () => {
    // 1er essai : le stock part, l'écriture de la vente échoue (coupure).
    tableQuiEchoue = "historique";
    const r1 = await ecrireOperation(VENTE, "b1", "Patron", "op-456");
    expect(r1.ok).toBe(false);
    expect(majStock().length).toBe(1);

    // 2e essai, même numéro, réseau revenu.
    ecritures = []; tableQuiEchoue = null;
    const r2 = await ecrireOperation(VENTE, "b1", "Patron", "op-456");
    expect(r2.ok).toBe(true);
    // Le stock avait déjà bougé : il ne doit PAS rebouger.
    expect(majStock().length).toBe(0);
    // Mais la vente, elle, doit enfin être enregistrée.
    expect(ventesEcrites().length).toBe(1);
  });

  it("pose bien le numéro sur la ligne enregistrée", async () => {
    await ecrireOperation(VENTE, "b1", "Patron", "op-789");
    expect(ventesEcrites()[0].charge.op_id).toBe("op-789");
  });

  it("fonctionne encore sans numéro (ancienne file d'attente)", async () => {
    const r = await ecrireOperation(VENTE, "b1", "Patron");
    expect(r.ok).toBe(true);
    expect(ventesEcrites().length).toBe(1);
  });

  it("signale une panne réseau comme réessayable", async () => {
    tableQuiEchoue = "historique";
    const r = await ecrireOperation(VENTE, "b1", "Patron", "op-abc");
    expect(r.ok).toBe(false);
    // C'est ce drapeau qui décide si la vente part en file au lieu d'être
    // perdue.
    expect(r.reseau).toBe(true);
  });
});
