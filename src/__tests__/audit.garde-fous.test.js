import { describe, it, expect, vi, beforeEach } from "vitest";

/* ===== Les garde-fous trouvés à l'audit du 12 décembre 2026 =====

   Deux d'entre eux échouaient OUVERT : quand la lecture ratait, le
   contrôle était sauté au lieu de refuser. Sur le réseau d'ici, un
   garde-fou qui s'efface dès qu'il y a du vent ne garde rien. */

// Quelle table rend une erreur EN LECTURE (et non en écriture).
let lectureQuiEchoue = null;

const faireRequete = (table) => {
  const echec = () => lectureQuiEchoue === table;
  const b = {
    select() { return b; },
    eq() { return b; },
    ilike() { return b; },
    in() { return b; },
    gte() { return b; },
    order() { return b; },
    limit() { return b; },
    range() { return b; },
    insert() { return b; },
    update() { return b; },
    delete() { return b; },
    async maybeSingle() {
      if (echec()) return { data: null, error: { message: "réseau coupé" } };
      if (table === "plafonds") return { data: { plafond: 10000 }, error: null };
      return { data: { id: "p1", stock: 100, prix_achat: 500, prix_vente: 1000, nom: "PATIN CD110" }, error: null };
    },
    then(resoudre) {
      if (echec()) {
        return Promise.resolve({ data: null, error: { message: "réseau coupé" } }).then(resoudre);
      }
      /* La recherche d'article passe désormais par .limit(2) et non plus
         par maybeSingle() (src/articleParNom.js) : elle arrive ici, et
         doit rendre l'article ENTIER — sans `stock`, la vente échouerait
         sur « stock insuffisant » avant d'atteindre le garde-fou visé. */
      if (table === "produits") {
        return Promise.resolve({
          data: [{ id: "p1", stock: 100, prix_achat: 500, prix_vente: 1000, nom: "PATIN CD110" }],
          error: null,
        }).then(resoudre);
      }
      // Aucune dette en cours, sauf si le test en veut.
      return Promise.resolve({ data: [{ id: "p1" }], error: null }).then(resoudre);
    },
  };
  return b;
};

vi.mock("../supabase", () => ({ supabase: { from: (t) => faireRequete(t) } }));

const { ecrireOperation } = await import("../operations");

const CREDIT = {
  action: "vente",
  lignes: [{ nom: "PATIN CD110", quantite: 1, prixVente: 1000 }],
  modePaiement: "especes",
  isCredit: true, client: "AMAD", avance: 0,
};

beforeEach(() => { lectureQuiEchoue = null; });

describe("le plafond de crédit doit échouer FERMÉ", () => {
  it("refuse la vente à crédit quand le plafond est illisible", async () => {
    /* AVANT : l'erreur était ignorée, `pl` arrivait null, plafond = 0,
       et le `if (plafond > 0)` sautait TOUT le contrôle. La vente à
       crédit passait quel que soit le plafond posé par le patron. */
    lectureQuiEchoue = "plafonds";
    const r = await ecrireOperation(CREDIT, "b1", "Patron");
    expect(r.ok).toBe(false);
    expect(r.err).toMatch(/Plafond de crédit illisible/);
  });

  it("refuse la vente à crédit quand la dette en cours est illisible", async () => {
    // Sinon un client déjà au plafond peut racheter : dette comptée à 0.
    lectureQuiEchoue = "credits";
    const r = await ecrireOperation(CREDIT, "b1", "Patron");
    expect(r.ok).toBe(false);
    expect(r.err).toMatch(/illisible/);
  });

  it("dit au commerçant quoi faire, au lieu de juste refuser", async () => {
    /* Un refus sec devant un client laisse le commerçant bloqué. Il
       peut encaisser comptant : c'est lui qui décide, informé. */
    lectureQuiEchoue = "plafonds";
    const r = await ecrireOperation(CREDIT, "b1", "Patron");
    expect(r.err).toMatch(/comptant/);
  });

  it("une vente comptant n'est pas gênée par un plafond illisible", async () => {
    // Le plafond ne concerne que le crédit : rien ne doit se durcir ailleurs.
    lectureQuiEchoue = "plafonds";
    const r = await ecrireOperation(
      { action: "vente", lignes: [{ nom: "PATIN CD110", quantite: 1, prixVente: 1000 }], modePaiement: "especes" },
      "b1", "Patron");
    expect(r.ok).toBe(true);
  });
});

describe("une entrée de stock doit être positive", () => {
  const AJOUT = (quantite) => ({ action: "ajout", nom: "PATIN CD110", quantite, prixAchat: 500, prixVente: 1000 });

  it("refuse une quantité négative", async () => {
    /* AVANT : stock = (existant.stock || 0) + quantite. Une quantité
       négative BAISSAIT le stock sous une ligne verte « 🟢 Reçu +-5x »
       au journal — exactement ce que le journal est censé attraper. */
    const r = await ecrireOperation(AJOUT(-5), "b1", "Vendeur");
    expect(r.ok).toBe(false);
    expect(r.err).toMatch(/positive/);
  });

  it("refuse une quantité nulle", async () => {
    const r = await ecrireOperation(AJOUT(0), "b1", "Vendeur");
    expect(r.ok).toBe(false);
  });

  it("accepte une entrée normale", async () => {
    const r = await ecrireOperation(AJOUT(12), "b1", "Vendeur");
    expect(r.ok).toBe(true);
  });
});
