/* ENCAISSER UNE FACTURE EN PLUSIEURS FOIS.

   Trois pièges, chacun coûte de l'argent ou de la confiance :

   1. ATTENDRE LE SOLDE POUR TOUT ENREGISTRER. Les 50 000 reçus seraient
      dans le tiroir mais pas dans la recette : la clôture du soir
      annoncerait un surplus, et le commerçant chercherait une erreur qui
      n'existe pas.
   2. COMPTER LA MARGE À CHAQUE VERSEMENT. La marchandise n'est vendue
      qu'une fois ; la recompter donnerait une marge multipliée par le
      nombre de passages du client.
   3. LAISSER PASSER DEUX FOIS LE MÊME VERSEMENT. Un double clic, une
      coupure réseau rejouée, et l'argent est compté deux fois. */
import { describe, it, expect, vi, beforeEach } from "vitest";

const inserts = [];
let erreur = null;

vi.mock("../supabase", () => ({
  supabase: {
    from: () => ({
      insert: (row) => { inserts.push(row); return Promise.resolve({ error: erreur }); },
      select: function () { return this; }, eq: function () { return this; },
      update: function () { return this; }, delete: function () { return this; },
    }),
  },
}));

import { encaisserVersement } from "../operations";

/* Facture de 80 000. Deux lignes suivies au catalogue : coût 50 000,
   donc marge 30 000. */
const DOC = {
  id: "d1", numero: "F-001", client: "Awa", date: "2026-12-22",
  total_ht: 80000, remise: 0,
  lignes: [{ nom: "Moteur", qte: 1, pu: 80000 }],
};
const PRODUITS = [{ id: "p1", nom: "Moteur", prix_achat: 48000, frais_unitaire: 2000 }];

beforeEach(() => { inserts.length = 0; erreur = null; });

describe("Le premier versement", () => {
  it("L'ARGENT ENTRE DANS LA RECETTE DU JOUR, PAS AU SOLDE", () => {
    return encaisserVersement({ doc: DOC, produits: PRODUITS, boutiqueId: "b1",
      montant: 50000, dejaPaye: 0, rang: 1 }).then(r => {
      expect(r.ok).toBe(true);
      expect(inserts[0].montant).toBe(50000);
      expect(inserts[0].type).toBe("vente");
    });
  });

  it("et la marge complète est prise là, une seule fois", async () => {
    await encaisserVersement({ doc: DOC, produits: PRODUITS, boutiqueId: "b1",
      montant: 50000, dejaPaye: 0, rang: 1 });
    expect(inserts[0].benefice_etabli).toBe(30000);
  });

  it("le reste à payer est calculé et gardé", async () => {
    const r = await encaisserVersement({ doc: DOC, produits: PRODUITS, boutiqueId: "b1",
      montant: 50000, dejaPaye: 0, rang: 1 });
    expect(r.apres).toBe(50000);
    expect(r.reste).toBe(30000);
    expect(r.solde).toBe(false);
  });

  it("et l'écriture dit que c'est un acompte", async () => {
    await encaisserVersement({ doc: DOC, produits: PRODUITS, boutiqueId: "b1",
      montant: 50000, dejaPaye: 0, rang: 1 });
    expect(inserts[0].texte).toMatch(/Acompte/);
    expect(inserts[0].details_facture.reste).toBe(30000);
  });
});

describe("Les versements suivants", () => {
  it("LA MARGE N'EST PAS RECOMPTÉE", async () => {
    /* Le piège : 30 000 de marge à chaque passage du client. Sur trois
       versements, la marge afficherait 90 000 pour une vente qui en
       rapporte 30 000. */
    await encaisserVersement({ doc: DOC, produits: PRODUITS, boutiqueId: "b1",
      montant: 30000, dejaPaye: 50000, rang: 2 });
    expect(inserts[0].benefice_etabli).toBe(0);
  });

  it("mais l'argent entre quand même", async () => {
    await encaisserVersement({ doc: DOC, produits: PRODUITS, boutiqueId: "b1",
      montant: 30000, dejaPaye: 50000, rang: 2 });
    expect(inserts[0].montant).toBe(30000);
  });

  it("LA SOMME DES VERSEMENTS FAIT LE TOTAL DE LA FACTURE", async () => {
    await encaisserVersement({ doc: DOC, produits: PRODUITS, boutiqueId: "b1", montant: 50000, dejaPaye: 0, rang: 1 });
    await encaisserVersement({ doc: DOC, produits: PRODUITS, boutiqueId: "b1", montant: 30000, dejaPaye: 50000, rang: 2 });
    const somme = inserts.reduce((s, i) => s + i.montant, 0);
    expect(somme).toBe(80000);
    const marge = inserts.reduce((s, i) => s + i.benefice_etabli, 0);
    expect(marge).toBe(30000);
  });

  it("le dernier versement est annoncé comme un solde", async () => {
    const r = await encaisserVersement({ doc: DOC, produits: PRODUITS, boutiqueId: "b1",
      montant: 30000, dejaPaye: 50000, rang: 2 });
    expect(r.solde).toBe(true);
    expect(r.reste).toBe(0);
    expect(inserts[0].texte).toMatch(/Solde/);
  });

  it("un client qui paie plus que dû ne casse rien", async () => {
    /* Acompte sur la commande suivante : ça arrive, et refuser bloquerait
       une situation réelle au comptoir. */
    const r = await encaisserVersement({ doc: DOC, produits: PRODUITS, boutiqueId: "b1",
      montant: 40000, dejaPaye: 50000, rang: 2 });
    expect(r.solde).toBe(true);
    expect(r.reste).toBe(0);
  });
});

describe("Les garde-fous", () => {
  it("DEUX FOIS LE MÊME VERSEMENT NE COMPTE QU'UNE FOIS", async () => {
    /* L'index unique de la migration 51 répond 23505 : on le lit comme
       « c'était déjà fait », pas comme une panne. */
    erreur = { code: "23505", message: "duplicate key" };
    const r = await encaisserVersement({ doc: DOC, produits: PRODUITS, boutiqueId: "b1",
      montant: 50000, dejaPaye: 0, rang: 1 });
    expect(r.ok).toBe(true);
    expect(r.deja).toBe(true);
  });

  it("et chaque versement porte sa propre clé anti-doublon", async () => {
    await encaisserVersement({ doc: DOC, produits: PRODUITS, boutiqueId: "b1", montant: 50000, dejaPaye: 0, rang: 1 });
    await encaisserVersement({ doc: DOC, produits: PRODUITS, boutiqueId: "b1", montant: 30000, dejaPaye: 50000, rang: 2 });
    expect(inserts[0].op_id).not.toBe(inserts[1].op_id);
    expect(inserts[0].op_id).toMatch(/docvers_d1_1/);
  });

  it("un montant vide n'enregistre rien", async () => {
    const r = await encaisserVersement({ doc: DOC, produits: PRODUITS, boutiqueId: "b1",
      montant: 0, dejaPaye: 0, rang: 1 });
    expect(r.ok).toBe(false);
    expect(inserts.length).toBe(0);
  });

  it("une vraie panne est signalée, pas avalée", async () => {
    erreur = { code: "08006", message: "connection failure" };
    const r = await encaisserVersement({ doc: DOC, produits: PRODUITS, boutiqueId: "b1",
      montant: 50000, dejaPaye: 0, rang: 1 });
    expect(r.ok).toBe(false);
    expect(r.err).toMatch(/connection/);
  });

  it("une ligne hors catalogue ne compte aucune marge inventée", async () => {
    const docLibre = { ...DOC, lignes: [{ nom: "Service de pose", qte: 1, pu: 80000 }] };
    await encaisserVersement({ doc: docLibre, produits: PRODUITS, boutiqueId: "b1",
      montant: 80000, dejaPaye: 0, rang: 1 });
    expect(inserts[0].benefice_etabli).toBe(0);
  });
});
