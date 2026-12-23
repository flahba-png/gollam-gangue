/* LE PRIX PLANCHER.

   Signalé par le patron le 22 déc. 2026 : vendre au prix d'achat ou en
   dessous passait sans rien dire.

   Ce que ces tests protègent :
   1. LE TRANSPORT COMPTE. Comparer au seul prix d'achat laisse passer
      les ventes qui perdent le prix du camion — là où la perte est
      invisible.
   2. UN COÛT NON RENSEIGNÉ N'EST PAS UN COÛT NUL. Crier « perte » sur
      chaque article mal saisi apprend à ignorer l'alerte.
   3. LE VENDEUR EST ARRÊTÉ, LE PATRON EST PRÉVENU. Vendre à perte est
      parfois juste — mais ce n'est pas au vendeur d'en décider.
   4. LE VENDEUR NE REÇOIT PAS LE MONTANT. Le lui donner reviendrait à
      lui donner le prix d'achat. */
import { describe, it, expect } from "vitest";
import {
  coutReel, verdictPrix, estBloque, messagePrix, pertePanier, NIVEAUX,
} from "../prixPlancher";

/* Acheté 10 000, transporté 500 : il a coûté 10 500. */
const ARTICLE = { id: "1", nom: "Patin CD110", prix_achat: 10000, frais_unitaire: 500 };
const SANS_COUT = { id: "2", nom: "Vieux stock", prix_achat: 0 };

describe("Le coût réel", () => {
  it("LE TRANSPORT EN FAIT PARTIE", () => {
    /* Le piège : comparer au prix d'achat seul. Une vente à 10 200
       paraîtrait bénéficiaire alors qu'elle perd 300 F de camion. */
    expect(coutReel(ARTICLE)).toBe(10500);
  });

  it("un article sans frais garde son prix d'achat", () => {
    expect(coutReel({ prix_achat: 8000 })).toBe(8000);
  });
});

describe("Le verdict sur un prix", () => {
  it("au-dessus du coût : rien à signaler", () => {
    expect(verdictPrix(12000, ARTICLE).niveau).toBe(NIVEAUX.ok);
  });

  it("SOUS LE COÛT MAIS AU-DESSUS DU PRIX D'ACHAT : C'EST UNE PERTE", () => {
    /* 10 200 est au-dessus des 10 000 d'achat, et pourtant on perd
       300 F. C'est exactement la vente qu'on ne voyait pas. */
    const v = verdictPrix(10200, ARTICLE);
    expect(v.niveau).toBe(NIVEAUX.perte);
    expect(v.ecart).toBe(-300);
  });

  it("exactement au coût : aucun bénéfice, et on le dit", () => {
    const v = verdictPrix(10500, ARTICLE);
    expect(v.niveau).toBe(NIVEAUX.nul);
    expect(v.ecart).toBe(0);
  });

  it("UN COÛT NON RENSEIGNÉ NE DÉCLENCHE RIEN", () => {
    /* Un article dont on n'a jamais saisi le prix d'achat n'est pas un
       article gratuit. Alerter dessus apprendrait à ignorer l'alerte —
       et le jour d'une vraie perte, elle serait ignorée aussi. */
    expect(verdictPrix(500, SANS_COUT).niveau).toBe(NIVEAUX.inconnu);
  });

  it("un prix vide ou absurde ne fait pas planter le calcul", () => {
    expect(verdictPrix("", ARTICLE).niveau).toBe(NIVEAUX.perte);
    expect(verdictPrix(null, ARTICLE).niveau).toBe(NIVEAUX.perte);
  });
});

describe("Qui est arrêté : TOUT LE MONDE", () => {
  /* Première version : le vendeur bloqué, le patron seulement prévenu
     par un bandeau. Il a essayé, et il a tranché le 23 déc. 2026 : « un
     blocage net, parce qu'on doit vendre pour pouvoir gagner dessus ».
     Un avertissement qu'on peut ignorer d'un geste n'est pas un
     garde-fou, c'est une décoration. */

  it("LE VENDEUR NE PEUT PAS", () => {
    expect(estBloque(verdictPrix(9000, ARTICLE))).toBe(true);
    expect(estBloque(verdictPrix(10500, ARTICLE))).toBe(true);
  });

  it("ET LE PATRON NON PLUS", () => {
    /* La mutation à craindre : quelqu'un rebranche une exception « juste
       pour le patron », et on revient exactement à ce qu'il a refusé. */
    expect(estBloque(verdictPrix(9000, ARTICLE), true)).toBe(true);
    expect(estBloque(verdictPrix(10500, ARTICLE), true)).toBe(true);
  });

  it("personne n'est arrêté sur un prix correct", () => {
    expect(estBloque(verdictPrix(12000, ARTICLE))).toBe(false);
  });

  it("NI SUR UN ARTICLE AU COÛT INCONNU", () => {
    /* Un catalogue mal renseigné bloquerait sinon des ventes normales,
       et le commerçant contournerait le garde au lieu de s'y fier. */
    expect(estBloque(verdictPrix(1, SANS_COUT))).toBe(false);
  });
});

describe("Les messages", () => {
  it("LE PATRON VOIT LE MONTANT EXACT, ET QUE C'EST REFUSÉ", () => {
    const m = messagePrix(verdictPrix(10200, ARTICLE), true);
    expect(m).toMatch(/Refusé/);
    expect(m).toMatch(/300/);
    expect(m).toMatch(/transport compris/);
  });

  it("LE VENDEUR NE REÇOIT AUCUN CHIFFRE", () => {
    /* Lui donner le montant de la perte revient à lui donner le prix
       d'achat : il suffit d'une soustraction. */
    const m = messagePrix(verdictPrix(10200, ARTICLE), false);
    expect(m).toMatch(/impossible de vendre/i);
    expect(m).not.toMatch(/300/);
    expect(m).not.toMatch(/10500|10 500/);
  });

  it("le prix juste ne dit rien du tout", () => {
    expect(messagePrix(verdictPrix(12000, ARTICLE), true)).toBeNull();
  });

  it("le coût inconnu non plus", () => {
    expect(messagePrix(verdictPrix(1, SANS_COUT), true)).toBeNull();
  });
});

describe("La perte sur le panier entier", () => {
  const PRODUITS = [ARTICLE, SANS_COUT, { id: "3", nom: "Pneu", prix_achat: 5000 }];

  it("ADDITIONNE CE QUI PASSE INAPERÇU LIGNE PAR LIGNE", () => {
    /* 300 F sur une ligne, personne ne lève la tête. Le total, si. */
    const r = pertePanier([
      { produitId: "1", nom: "Patin CD110", pu: 10200, qte: 10 },
      { produitId: "3", nom: "Pneu", pu: 4800, qte: 5 },
    ], PRODUITS);
    expect(r.perte).toBe(300 * 10 + 200 * 5);
    expect(r.nb).toBe(2);
  });

  it("LA QUANTITÉ MULTIPLIE LA PERTE", () => {
    const r = pertePanier([{ produitId: "1", pu: 10000, qte: 20 }], PRODUITS);
    expect(r.perte).toBe(500 * 20);
  });

  it("une vente au coût exact n'est pas une perte", () => {
    expect(pertePanier([{ produitId: "1", pu: 10500, qte: 3 }], PRODUITS).perte).toBe(0);
  });

  it("un panier sain ne signale rien", () => {
    expect(pertePanier([{ produitId: "1", pu: 15000, qte: 2 }], PRODUITS).nb).toBe(0);
  });

  it("une ligne libre, sans article, est ignorée", () => {
    /* « transport », « main d'œuvre » : rien à comparer. */
    expect(pertePanier([{ nom: "Main d'œuvre", pu: 2000, qte: 1 }], PRODUITS).nb).toBe(0);
  });

  it("un panier vide ne casse rien", () => {
    expect(pertePanier([], PRODUITS)).toEqual({ perte: 0, articles: [], nb: 0 });
  });
});
