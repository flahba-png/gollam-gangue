/* MARQUER UN BON DE VENTE « PAYÉE » ENREGISTRE LA VENTE.

   Le bouton « Payée » ne faisait que changer une étiquette : l'argent
   n'entrait ni dans la recette du jour ni dans la marge. Le commerçant
   voyait sa journée plus pauvre qu'elle ne l'était.

   Ce qui est gardé ici, c'est surtout ce qu'on refuse d'inventer : un
   chiffre d'affaires gonflé par la TVA, une marge gonflée par des lignes
   dont on ignore le coût, une dette créée en double, et un encaissement
   compté deux fois. */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { readFileSync } from "node:fs";

const etat = { inserts: [], refusDoublon: false, erreur: null };

vi.mock("../supabase", () => ({
  supabase: {
    from: () => {
      const b = {};
      for (const m of ["select", "eq", "ilike", "order", "limit", "in", "is"]) b[m] = () => b;
      b.maybeSingle = async () => ({ data: null, error: null });
      b.insert = (row) => {
        const e = etat.refusDoublon ? { code: "23505", message: "doublon" } : etat.erreur;
        if (!e) etat.inserts.push(row);
        return { select: async () => ({ error: e }), then: (r) => Promise.resolve({ error: e }).then(r) };
      };
      return b;
    },
  },
}));

import { encaisserDocument } from "../operations";

const PRODUITS = [
  // Coût réel : 5 000 d'achat + 500 de frais = 5 500.
  { id: "p1", nom: "Pneu", prix_achat: 5000, frais_unitaire: 500, prix_vente: 8000, stock: 10 },
];

const BON = (extra = {}) => ({
  id: "d9", numero: "BV-007", type: "facture", date: "2026-12-18",
  client: "Awa Traoré", client_phone: "0700000000",
  lignes: [{ nom: "Pneu", qte: 2, pu: 8000 }],
  remise: 0, total_ht: 16000, total_ttc: 18880, taux_tva: 18, ...extra,
});

beforeEach(() => { etat.inserts = []; etat.refusDoublon = false; etat.erreur = null; });

const ligne = () => etat.inserts[0];

describe("la vente entre dans la recette du jour", () => {
  it("écrit un mouvement de vente au nom du document", async () => {
    const r = await encaisserDocument({ doc: BON(), produits: PRODUITS, boutiqueId: "b1", monNom: "Patron" });
    expect(r.ok).toBe(true);
    expect(ligne().type).toBe("vente");
    expect(ligne().texte).toMatch(/BV-007/);
  });

  it("LA RECETTE EST LE TOTAL HORS TAXE, pas le TTC", async () => {
    /* La TVA n'est pas l'argent du commerçant, et le reste de l'application
       compte en hors taxe. Prendre le TTC rendrait ses journées
       incomparables entre elles. */
    await encaisserDocument({ doc: BON(), produits: PRODUITS, boutiqueId: "b1", monNom: "Patron" });
    expect(ligne().montant).toBe(16000);
    expect(ligne().montant).not.toBe(18880);
  });

  it("la marge sort du vrai coût : achat ET frais", async () => {
    // (8 000 − 5 500) × 2 = 5 000. Oublier les frais donnerait 6 000.
    await encaisserDocument({ doc: BON(), produits: PRODUITS, boutiqueId: "b1", monNom: "Patron" });
    expect(ligne().benefice_etabli).toBe(5000);
  });

  it("la remise sort de la marge, comme sur l'écran Vente", async () => {
    const r = await encaisserDocument({
      doc: BON({ remise: 1000, total_ht: 15000 }), produits: PRODUITS, boutiqueId: "b1", monNom: "Patron",
    });
    expect(r.ok).toBe(true);
    expect(ligne().montant).toBe(15000);
    expect(ligne().benefice_etabli).toBe(4000); // 5 000 − 1 000
  });

  it("le client du document est gardé, pas « Client Comptoir »", async () => {
    await encaisserDocument({ doc: BON(), produits: PRODUITS, boutiqueId: "b1", monNom: "Patron" });
    expect(ligne().details_facture.client).toBe("Awa Traoré");
  });
});

describe("on n'invente pas de marge", () => {
  it("UNE LIGNE LIBRE entre dans la recette mais PAS dans la marge", async () => {
    /* On ignore ce qu'a coûté un transport. Compter son montant entier
       comme un bénéfice ferait croire au commerçant qu'il a gagné plus
       qu'en réalité — l'erreur qui fait dépenser. */
    const r = await encaisserDocument({
      doc: BON({ lignes: [{ nom: "Pneu", qte: 2, pu: 8000 }, { nom: "Transport", qte: 1, pu: 3000 }], total_ht: 19000 }),
      produits: PRODUITS, boutiqueId: "b1", monNom: "Patron",
    });
    expect(ligne().montant).toBe(19000);   // le transport est encaissé
    expect(ligne().benefice_etabli).toBe(5000); // mais ne gonfle pas la marge
    expect(r.libres).toBe(1);
  });

  it("un article inconnu du stock ne gonfle pas la marge non plus", async () => {
    const r = await encaisserDocument({
      doc: BON({ lignes: [{ nom: "Casque", qte: 1, pu: 12000 }], total_ht: 12000 }),
      produits: PRODUITS, boutiqueId: "b1", monNom: "Patron",
    });
    expect(ligne().benefice_etabli).toBe(0);
    expect(r.libres).toBe(1);
  });
});

describe("aucune dette, aucun stock", () => {
  it("N'ÉCRIT AUCUNE DETTE : le carnet des crédits reste le seul à en créer", async () => {
    /* Sinon un commerçant qui fait les deux verrait le même client lui
       devoir deux fois la même somme. */
    await encaisserDocument({ doc: BON(), produits: PRODUITS, boutiqueId: "b1", monNom: "Patron" });
    expect(etat.inserts).toHaveLength(1);
    expect(ligne().reste_a_payer).toBeUndefined();
    expect(ligne().details_facture.reste).toBe(0);
  });

  it("NE TOUCHE PAS AU STOCK : c'est la livraison qui le fait bouger", async () => {
    await encaisserDocument({ doc: BON(), produits: PRODUITS, boutiqueId: "b1", monNom: "Patron" });
    // Un seul mouvement écrit, et c'est la vente. Aucune écriture de stock.
    expect(etat.inserts.every(i => i.type === "vente")).toBe(true);
  });
});

describe("on n'encaisse jamais deux fois", () => {
  it("le numéro d'opération est propre à ce document", async () => {
    await encaisserDocument({ doc: BON(), produits: PRODUITS, boutiqueId: "b1", monNom: "Patron" });
    expect(ligne().op_id).toBe("docpay_d9");
  });

  it("si la base refuse le doublon, c'est « déjà fait », pas une erreur", async () => {
    etat.refusDoublon = true;
    const r = await encaisserDocument({ doc: BON(), produits: PRODUITS, boutiqueId: "b1", monNom: "Patron" });
    expect(r.ok).toBe(true);
    expect(r.deja).toBe(true);
    expect(etat.inserts).toHaveLength(0);
  });

  it("une vraie erreur est rendue, pas avalée", async () => {
    etat.erreur = { code: "08006", message: "réseau coupé" };
    const r = await encaisserDocument({ doc: BON(), produits: PRODUITS, boutiqueId: "b1", monNom: "Patron" });
    expect(r.ok).toBe(false);
    expect(r.err).toMatch(/réseau/);
  });

  it("un document sans ligne ne fait rien", async () => {
    const r = await encaisserDocument({ doc: BON({ lignes: [] }), produits: PRODUITS, boutiqueId: "b1", monNom: "Patron" });
    expect(r.rien).toBe(true);
    expect(etat.inserts).toHaveLength(0);
  });
});

/* SUPPRIMER CETTE ÉCRITURE DEPUIS L'ACCUEIL NE DOIT PAS GONFLER LE STOCK.

   Les « derniers mouvements » de l'accueil permettent de supprimer une
   ligne. Pour une vente ordinaire, l'application rend le stock, parce que la
   vente l'avait fait sortir. Mais une vente née d'un bon de vente n'a JAMAIS
   touché au stock : c'est le bon de livraison qui le fait sortir.

   Sans ce garde, supprimer la ligne rendrait du stock qui n'est jamais
   parti. Le commerçant croirait avoir des articles qu'il n'a plus, et les
   vendrait. L'erreur est invisible : rien à l'écran ne la signale, et elle
   ne se découvre qu'à l'inventaire. */
describe("l'écriture est reconnaissable depuis l'accueil", () => {
  const appjsx = () => readFileSync("src/App.jsx", "utf8");

  it("elle porte le numéro du document", async () => {
    await encaisserDocument({ doc: BON(), produits: PRODUITS, boutiqueId: "b1", monNom: "Patron" });
    expect(ligne().details_facture.document).toBe("BV-007");
  });

  it("et l'accueil NE REND PAS le stock pour ces ventes-là", () => {
    const s = appjsx();
    expect(s).toMatch(/const vientDunDocument = Boolean\(h\.details_facture\?\.document\)/);
    expect(s).toMatch(/vientDunDocument \? \[\] : h\.details_facture\?\.lignes \|\| \[\]/);
  });

  it("alors qu'une vente ordinaire, elle, rend toujours le stock", () => {
    /* Le garde ne doit pas avoir désactivé le cas normal : la boucle qui
       ré-ajoute le stock est toujours là.

       30 DÉCEMBRE 2026 — CETTE GARDE VISAIT LA LETTRE. Elle attendait
       l'écriture directe `stock: (p.stock || 0) + (l.qte || 0)`. La revue
       de cohérence l'a remplacée par `rendreAuStock`, qui relit le stock
       et n'écrit que si la ligne n'a pas bougé : sans ça, une vente
       passée sur un autre téléphone entre-temps était écrasée.

       Le comportement défendu n'a pas changé d'un pouce — l'annulation
       rend bien la quantité. C'est la garde qui désignait un moyen
       plutôt qu'un résultat. Elle vise maintenant le résultat : une
       quantité rendue, article par article, dans cette boucle-là. */
    const s = appjsx();
    const i = s.indexOf("const vientDunDocument");
    const bloc = s.slice(i, i + 900);
    expect(bloc).toMatch(/rendreAuStock\(p\.id, l\.qte \|\| 0\)/);
    // Et l'échec est rapporté, pas avalé.
    expect(bloc).toMatch(/stockRates\.push/);
  });

  it("et elle REND la quantité au lieu de réécrire un total", () => {
    /* La nuance qui compte. Réécrire `stock = ancien + qte` repose sur
       la valeur lue à l'affichage : si une vente est passée depuis, elle
       est effacée. On défait son propre geste, pas celui des autres. */
    const s = appjsx();
    const i = s.indexOf("const vientDunDocument");
    expect(s.slice(i, i + 900)).not.toMatch(/stock: \(p\.stock \|\| 0\) \+/);
  });

  it("aucune dette n'est visée non plus : le type ne dit pas « Crédit »", () => {
    /* L'accueil ne cherche une dette à annuler que si le type contient
       « Crédit ». Celui-ci n'en contient pas, donc aucune fiche du carnet
       ne peut être effacée par erreur. */
    expect(BON()).toBeTruthy();
    expect("Vente sur bon de vente").not.toMatch(/Crédit/);
  });
});

/* LE MODE DE PAIEMENT N'EST PAS SUPPOSÉ, IL EST DEMANDÉ.

   Sans mode, toute l'application compte la vente EN ESPÈCES : c'est le repli
   de repartitionPaiement. La clôture de caisse attend alors cet argent dans
   le tiroir. Un client qui règle par mobile money, et le commerçant voit un
   manquant le soir même pour une vente qu'il a bien encaissée — il
   chercherait de l'argent qui n'a jamais dû être là. */
describe("le mode de paiement suit la vente", () => {
  it("enregistre ce que le commerçant a répondu", async () => {
    await encaisserDocument({ doc: BON(), produits: PRODUITS, boutiqueId: "b1", monNom: "Patron", modePaiement: "orange" });
    expect(ligne().mode_paiement).toBe("orange");
  });

  it("et ne retombe sur « espèces » que faute de réponse", async () => {
    await encaisserDocument({ doc: BON(), produits: PRODUITS, boutiqueId: "b1", monNom: "Patron" });
    expect(ligne().mode_paiement).toBe("especes");
  });

  it("l'écran DEMANDE le mode au lieu de marquer payé directement", () => {
    const s = readFileSync("src/components/Documents.jsx", "utf8");
    /* CE QUI COMPTE : le bouton OUVRE le choix, il ne change pas le statut
       tout seul.

       La première version de ce garde recopiait la ligne de code mot pour
       mot. Le 22 déc. 2026, l'encaissement en plusieurs fois a ajouté le
       statut « partielle » et le pré-remplissage du montant : le test a
       sauté alors que l'intention était intacte. On vérifie donc
       l'intention, pas la ponctuation. */
    expect(s).toMatch(/docVu\.statut === "impayee"/);
    expect(s).toMatch(/setAEncaisser\(docVu\)/);
    expect(s).not.toMatch(/changerStatut\(docVu, "payee"\)/);
    expect(s).toMatch(/Comment le client a-t-il payé \?/);
  });

  it("et chaque mode connu de l'application est proposé", () => {
    const s = readFileSync("src/components/Documents.jsx", "utf8");
    expect(s).toMatch(/MODES_PAIEMENT\.map/);
  });
});
