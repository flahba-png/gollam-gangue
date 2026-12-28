import { describe, it, expect, vi, beforeEach } from "vitest";

// On simule une base qui accepte tout SAUF la table qu'on vise, pour vérifier
// que l'échec remonte au lieu d'être avalé.
let tableQuiEchoue = null;

// Faux client Supabase : chaîne d'appels fluide, « awaitable » à n'importe
// quel maillon, comme le vrai. `tableQuiEchoue` fait rater les écritures
// d'une seule table.
const ARTICLE = { id: "p1", stock: 100, prix_achat: 500, prix_vente: 1000, nom: "PATIN CD110" };

const faireRequete = (table) => {
  const echec = () => tableQuiEchoue === table;
  let derniere = null;                       // "insert" | "update" | "select"
  const b = {
    select() { return b; },
    eq() { return b; },
    ilike() { return b; },
    in() { return b; },
    gte() { return b; },
    order() { return b; },
    insert() { derniere = "insert"; return b; },
    update() { derniere = "update"; return b; },
    delete() { derniere = "delete"; return b; },
    async maybeSingle() {
      return { data: ARTICLE, error: null };
    },
    // La recherche d'article par nom demande deux lignes depuis le
    // 28 déc. 2026 (src/articleParNom.js) au lieu d'un maybeSingle().
    limit() { derniere = "select"; return b; },
    // Rend l'objet « awaitable » où qu'on s'arrête dans la chaîne.
    then(resoudre) {
      if (derniere === "insert" && echec()) {
        return Promise.resolve({ data: null, error: { message: "réseau coupé" } }).then(resoudre);
      }
      if (table === "produits") {
        return Promise.resolve({ data: [ARTICLE], error: null }).then(resoudre);
      }
      return Promise.resolve({ data: [{ id: "p1" }], error: null }).then(resoudre);
    },
  };
  return b;
};

vi.mock("../supabase", () => ({
  supabase: { from: (table) => faireRequete(table) },
}));

import { ecrireOperation } from "../operations";

const VENTE = {
  action: "vente",
  lignes: [{ nom: "PATIN CD110", quantite: 1, prixVente: 1000 }],
  modePaiement: "especes",
};

beforeEach(() => { tableQuiEchoue = null; });

describe("Une opération qui échoue ne doit JAMAIS être annoncée comme réussie", () => {
  it("signale l'échec quand l'historique ne s'écrit pas", async () => {
    tableQuiEchoue = "historique";
    const r = await ecrireOperation(VENTE, "b1", "Patron");
    // Avant correction, cette fonction renvoyait { ok: true } sans regarder.
    // Le stock était déjà déduit, la vente n'existait nulle part, et une
    // vente faite hors ligne était retirée de la file : perdue pour de bon.
    expect(r.ok).toBe(false);
    expect(r.err).toMatch(/n'a pas pu être enregistrée/);
  });

  it("signale l'échec quand la dette d'un client ne s'écrit pas", async () => {
    tableQuiEchoue = "credits";
    const r = await ecrireOperation(
      { ...VENTE, isCredit: true, client: "AMAD", avance: 0 }, "b1", "Patron");
    // La marchandise sort du stock : si la dette n'est pas écrite, plus
    // personne ne sait que le client doit de l'argent.
    expect(r.ok).toBe(false);
    expect(r.err).toMatch(/AMAD/);
  });

  it("réussit normalement quand tout s'écrit", async () => {
    const r = await ecrireOperation(VENTE, "b1", "Patron");
    expect(r.ok).toBe(true);
  });
});
