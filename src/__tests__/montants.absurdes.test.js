/* UNE AVANCE OU UNE REMISE ABSURDE NE DOIT PAS ENTRER DANS LES COMPTES.

   Trouvé en cherchant les défauts de la même famille que l'annulation de
   crédit : des montants tapés à la main qui partent en base sans borne.

   `avance` était passée telle quelle, et `reste = total - avance`.

     · Avance NÉGATIVE sur une vente de 45 000 → reste 50 000. Le carnet
       réclame au client plus que la marchandise qu'il a emportée. Et le
       journal enregistre un encaissement négatif, qui diminue la recette
       du jour sans que rien ne le signale.

     · Avance SUPÉRIEURE au total → reste négatif. Une dette en moins-value,
       qui retranche de ce que doivent les autres clients partout où les
       restes sont additionnés : le plafond de crédit, la recherche globale,
       le total dû sur la fiche client.

   La remise avait déjà un plafond, pas de plancher : une remise négative
   gonfle le total du papier remis au client, et fausse la marge.

   Sur un clavier numérique de téléphone, le « - » est à portée de pouce.
   Rien à l'écran ne disait que le chiffre était impossible.

   On borne dans operations.js, le seul endroit qui écrit un crédit, et pas
   dans chaque formulaire : un écran oublié ne peut plus passer à côté. */
import { describe, it, expect, beforeEach, vi } from "vitest";

const etat = { produits: {}, plafond: null, dettes: [], inserts: [], updates: [] };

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
         « deux articles du même nom ». */
      b.limit = () => b;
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
      b.insert = (row) => {
        etat.inserts.push({ table, row });
        return { select: async () => ({ data: [{ id: 999 }], error: null }),
                 then: (r) => Promise.resolve({ error: null }).then(r) };
      };
      b.update = () => {
        const u = { _conds: {} };
        u.eq = (c, v) => { u._conds[c] = v; return u; };
        u.in = (c, v) => { u._conds[c] = v; return u; };
        u.select = async () => { etat.updates.push({ table }); return { data: [{ id: 1 }], error: null }; };
        u.then = (r) => Promise.resolve({ error: null }).then(r);
        return u;
      };
      return b;
    },
  },
}));

import { ecrireOperation } from "../operations";

beforeEach(() => {
  etat.produits = { "Batterie": { id: 1, nom: "Batterie", stock: 50, prix_vente: 45000, prix_achat: 32000 } };
  etat.plafond = null; etat.dettes = []; etat.inserts = []; etat.updates = [];
});

const vendreACredit = (avance) => ecrireOperation({
  action: "vente", lignes: [{ nom: "Batterie", quantite: 1, prixVente: 45000 }],
  isCredit: true, client: "Moussa", avance,
}, "b1");

const leCredit = () => etat.inserts.find(i => i.table === "credits")?.row;
const leJournal = () => etat.inserts.find(i => i.table === "historique")?.row;

describe("les montants absurdes sont bornés avant d'entrer en base", () => {
  it("une avance normale passe telle quelle", async () => {
    await vendreACredit(10000);
    expect(leCredit().avance).toBe(10000);
    expect(leCredit().reste_a_payer).toBe(35000);
  });

  it("UNE AVANCE NÉGATIVE ne gonfle pas la dette", async () => {
    await vendreACredit(-5000);
    expect(leCredit().avance).toBe(0);
    // Et surtout : la dette reste le prix de la marchandise, pas 50 000.
    expect(leCredit().reste_a_payer).toBe(45000);
  });

  it("UNE AVANCE NÉGATIVE n'entre pas comme encaissement négatif au journal", async () => {
    await vendreACredit(-5000);
    expect(leJournal().montant).toBe(0);
    expect(leJournal().montant).toBeGreaterThanOrEqual(0);
  });

  it("UNE AVANCE PLUS GRANDE QUE LE TOTAL ne crée pas de dette négative", async () => {
    await vendreACredit(60000);
    expect(leCredit().avance).toBe(45000);
    expect(leCredit().reste_a_payer).toBe(0);
    expect(leCredit().reste_a_payer).toBeGreaterThanOrEqual(0);
  });

  it("une avance égale au total solde la dette, sans la faire passer sous zéro", async () => {
    await vendreACredit(45000);
    expect(leCredit().reste_a_payer).toBe(0);
  });

  it("une avance vide ou illisible vaut zéro", async () => {
    await vendreACredit("");
    expect(leCredit().avance).toBe(0);
    expect(leCredit().reste_a_payer).toBe(45000);
  });

  it("UNE REMISE NÉGATIVE ne gonfle pas le total de la vente", async () => {
    await ecrireOperation({
      action: "vente", lignes: [{ nom: "Batterie", quantite: 1, prixVente: 45000 }],
      isCredit: true, client: "Moussa", avance: 0, remise: -10000,
    }, "b1");
    // Sans plancher, le total serait monté à 55 000.
    expect(leCredit().total).toBe(45000);
    expect(leCredit().reste_a_payer).toBe(45000);
  });

  it("une remise normale reste appliquée", async () => {
    await ecrireOperation({
      action: "vente", lignes: [{ nom: "Batterie", quantite: 1, prixVente: 45000 }],
      isCredit: true, client: "Moussa", avance: 0, remise: 5000,
    }, "b1");
    expect(leCredit().total).toBe(40000);
  });

  /* RÉCEPTION DE STOCK : LE PRIX SE GRAVE SUR L'ARTICLE.

     C'est le plus durable des dégâts de cette famille. La quantité était
     bornée, les prix non. Un prix de vente négatif tapé une fois reste sur
     l'article : CHAQUE vente suivante s'enregistre en montant négatif et
     baisse la recette du jour, sans que rien ne rattache le problème à la
     réception où le « - » a été tapé. */
  it("une réception à prix négatif n'écrit pas de prix négatif sur l'article", async () => {
    etat.produits = {};
    await ecrireOperation({ action: "ajout", nom: "Pneu", quantite: 10,
      prixVente: -5000, prixAchat: -3000, isCredit: false, client: "", avance: 0 }, "b1");
    const prod = etat.inserts.find(i => i.table === "produits")?.row;
    expect(prod.prix_vente).toBe(0);
    expect(prod.prix_achat).toBe(0);
  });

  it("une réception à prix négatif ne journalise pas un montant négatif", async () => {
    etat.produits = {};
    await ecrireOperation({ action: "ajout", nom: "Pneu", quantite: 10,
      prixVente: -5000, prixAchat: 0, isCredit: false, client: "", avance: 0 }, "b1");
    const j = etat.inserts.find(i => i.table === "historique")?.row;
    expect(j.montant).toBeGreaterThanOrEqual(0);
  });

  it("une réception à prix normal garde ses prix", async () => {
    etat.produits = {};
    await ecrireOperation({ action: "ajout", nom: "Pneu", quantite: 10,
      prixVente: 8000, prixAchat: 5000, isCredit: false, client: "", avance: 0 }, "b1");
    const prod = etat.inserts.find(i => i.table === "produits")?.row;
    expect(prod.prix_vente).toBe(8000);
    expect(prod.prix_achat).toBe(5000);
  });
});
