/* UNE ÉCRITURE QUI RATE DOIT SE DIRE.

   Deux écritures partaient sans qu'on lise leur échec. Trouvées en balayant
   tous les écrans après la correction des montants absurdes.

   1. LA RÉCEPTION DE STOCK. L'application annonçait « Reçu 10x », le journal
      l'écrivait, et le stock n'avait pas bougé. La marchandise est sur
      l'étagère, absente de l'application — un écart sans cause visible, que
      l'inventaire découvre des semaines plus tard.

   2. L'ANNULATION D'UNE VENTE À CRÉDIT (testée dans annulation.credit).
      C'est le pire moment pour un échec muet : le stock est déjà remis et la
      ligne du journal effacée. Si la dette reste au carnet, le commerçant
      réclame à son client l'argent d'une vente qui n'existe plus.

   La règle de la maison : quand l'argent ou le stock sont en jeu, on ne dit
   « c'est fait » que si c'est fait. */
import { describe, it, expect, beforeEach, vi } from "vitest";

const etat = { produits: {}, inserts: [], echecStock: false };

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
          return { data: parNom || null };
        }
        return { data: null };
      };
      /* `.limit()` : depuis le 28 déc. 2026, la recherche d'un article par
         son nom passe par src/articleParNom.js, qui demande DEUX lignes au
         lieu d'un maybeSingle() — c'est ainsi qu'il distingue « absent » de
         « deux articles du même nom ». */
      b.limit = () => b;
      b.then = (resolve) => {
        if (table === "produits") {
          const parNom = etat.produits[b._ilike];
          return Promise.resolve({ data: parNom ? [parNom] : [], error: null }).then(resolve);
        }
        return Promise.resolve({ data: [] }).then(resolve);
      };
      b.insert = (row) => {
        etat.inserts.push({ table, row });
        return { select: async () => ({ data: [{ id: 999 }], error: null }),
                 then: (r) => Promise.resolve({ error: null }).then(r) };
      };
      b.update = () => {
        const u = { _conds: {} };
        const panne = table === "produits" && etat.echecStock
          ? { error: { message: "réseau coupé" } } : { error: null, data: [{ id: 1 }] };
        u.eq = () => u; u.in = () => u;
        u.select = async () => panne;
        u.then = (r) => Promise.resolve(panne).then(r);
        return u;
      };
      return b;
    },
  },
}));

import { ecrireOperation } from "../operations";

beforeEach(() => {
  etat.produits = { "Pneu": { id: 1, nom: "Pneu", stock: 10, prix_vente: 8000, prix_achat: 5000 } };
  etat.inserts = [];
  etat.echecStock = false;
});

const receptionner = () => ecrireOperation({
  action: "ajout", nom: "Pneu", quantite: 10, prixVente: 8000, prixAchat: 5000,
  isCredit: false, client: "", avance: 0,
}, "b1");

describe("une réception de stock qui rate ne s'annonce pas réussie", () => {
  it("quand tout va bien, la réception est enregistrée", async () => {
    const r = await receptionner();
    expect(r.ok).toBe(true);
    expect(etat.inserts.some(i => i.table === "historique")).toBe(true);
  });

  it("SI LE STOCK NE S'ÉCRIT PAS, l'opération échoue au lieu de dire « reçu »", async () => {
    etat.echecStock = true;
    const r = await receptionner();
    expect(r.ok).toBe(false);
  });

  it("et le message nomme l'article, pour que le commerçant sache quoi reprendre", async () => {
    etat.echecStock = true;
    const r = await receptionner();
    expect(r.err).toMatch(/Pneu/);
  });

  it("et AUCUNE ligne de journal n'est écrite : pas de réception fantôme", async () => {
    etat.echecStock = true;
    await receptionner();
    expect(etat.inserts.filter(i => i.table === "historique")).toHaveLength(0);
  });
});
