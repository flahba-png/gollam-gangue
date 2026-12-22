/* LES DEUX RAPPORTS IMPRIMABLES.

   On prouve les CHIFFRES, pas la mise en page. Les pièges :
     - recalculer la marge avec les prix d'achat d'aujourd'hui → fausse
       pour tout ce qui a été vendu avant un changement de prix ;
     - ajouter la TVA au prix → chez nous les prix sont TTC, la taxe se
       retire ;
     - faire disparaître les ventes sans vendeur → les lignes ne font plus
       la somme et le rapport ment ;
     - laisser un prix d'achat dans le rapport commercial → il circule
       dans l'équipe. */
import { describe, it, expect } from "vitest";
import {
  ventesParVendeur, chiffresCommerciaux, chiffresFinanciers,
} from "../rapport";

const T = new Date("2026-12-17T14:30:00").getTime();
const ilYA = (jours, heure = 10) => {
  const d = new Date(T - jours * 86400000);
  d.setHours(heure, 0, 0, 0);
  return d.toISOString();
};

const HISTORIQUE = [
  { id: "v1", type: "vente", montant: 80000, benefice_etabli: 20000, vendeur: "Awa",
    created_at: ilYA(1), mode_paiement: "especes",
    details_facture: { lignes: [{ nom: "Moteur", qte: 1, pu: 80000, total: 80000 }] } },
  { id: "v2", type: "vente", montant: 5000, benefice_etabli: 1500, vendeur: "Moussa",
    created_at: ilYA(2), mode_paiement: "orange",
    details_facture: { lignes: [{ nom: "Vis", qte: 100, pu: 50, total: 5000 }] } },
  // Vente SANS vendeur : ancienne opération.
  { id: "v3", type: "vente", montant: 3000, benefice_etabli: 900,
    created_at: ilYA(3), mode_paiement: "especes",
    details_facture: { lignes: [{ nom: "Filtre", qte: 1, pu: 3000, total: 3000 }] } },
  // Un retour.
  { id: "r1", type: "retour", montant: 5000, benefice_etabli: -1500, vendeur: "Awa",
    created_at: ilYA(1) },
  // Une dépense.
  { id: "d1", type: "depense", montant: 12000, created_at: ilYA(2) },
  // Hors période.
  { id: "v9", type: "vente", montant: 999999, benefice_etabli: 500000, vendeur: "Awa",
    created_at: ilYA(200) },
];

const CREDITS = [{ id: "c1", reste_a_payer: 40000 }, { id: "c2", reste_a_payer: 10000 }];

describe("Par vendeur", () => {
  it("UNE VENTE SANS VENDEUR EST NOMMÉE, PAS SUPPRIMÉE", () => {
    /* Si on la jetait, la somme des lignes ne ferait plus le total du
       rapport, et le patron chercherait l'erreur pour rien. */
    const v = ventesParVendeur(HISTORIQUE, "mois", T);
    const inconnu = v.find(x => x.nom === "Non renseigné");
    expect(inconnu).toBeTruthy();
    expect(inconnu.ca).toBe(3000);
  });

  it("et le retour est retiré au vendeur qui l'a fait", () => {
    const awa = ventesParVendeur(HISTORIQUE, "mois", T).find(x => x.nom === "Awa");
    expect(awa.ca).toBe(75000);   // 80 000 − 5 000
    expect(awa.ventes).toBe(1);   // un retour n'est pas une vente de plus
  });

  it("le plus gros vendeur en premier", () => {
    const v = ventesParVendeur(HISTORIQUE, "mois", T);
    expect(v[0].nom).toBe("Awa");
  });

  it("LA SOMME DES VENDEURS FAIT BIEN LE TOTAL", () => {
    const v = ventesParVendeur(HISTORIQUE, "mois", T);
    const somme = v.reduce((s, x) => s + x.ca, 0);
    expect(somme).toBe(chiffresCommerciaux(HISTORIQUE, "mois", T).ca);
  });
});

describe("Le rapport commercial", () => {
  const r = chiffresCommerciaux(HISTORIQUE, "mois", T);

  it("le chiffre d'affaires déduit les retours", () => {
    expect(r.ca).toBe(83000);   // 80 000 + 5 000 + 3 000 − 5 000
  });

  it("le panier moyen se calcule sur les ventes, pas sur les retours", () => {
    expect(r.ventes).toBe(3);
    expect(r.panierMoyen).toBe(Math.round(83000 / 3));
  });

  it("IL NE CONTIENT AUCUNE MARGE NI PRIX D'ACHAT", () => {
    /* C'est ce qui permet de le remettre à un vendeur tel quel. */
    const champs = JSON.stringify(r);
    expect(champs).not.toMatch(/marge/i);
    expect(champs).not.toMatch(/benefice/i);
    expect(champs).not.toMatch(/prix_achat/i);
  });

  it("et il ne regarde pas hors de la période", () => {
    expect(r.ca).toBeLessThan(999999);
  });
});

describe("Le rapport financier", () => {
  it("LA MARGE EST CELLE FIGÉE À LA VENTE, pas recalculée", () => {
    /* 20 000 + 1 500 + 900 − 1 500 = 20 900. Recalculer avec les prix
       d'achat d'aujourd'hui donnerait un autre nombre pour tout ce qui a
       été vendu avant un changement de prix. */
    const f = chiffresFinanciers(HISTORIQUE, CREDITS, 0, "mois", 0, T);
    expect(f.marge).toBe(20900);
  });

  it("le résultat retire les dépenses de la marge", () => {
    const f = chiffresFinanciers(HISTORIQUE, CREDITS, 0, "mois", 0, T);
    expect(f.depenses).toBe(12000);
    expect(f.resultat).toBe(20900 - 12000);
  });

  it("LA TVA SE RETIRE DU PRIX, ELLE NE S'Y AJOUTE PAS", () => {
    /* 83 000 TTC à 18 % → HT = 83 000 / 1,18 = 70 339 ; TVA = 12 661.
       L'ajouter donnerait 14 940, soit 2 279 F de trop déclarés. */
    const f = chiffresFinanciers(HISTORIQUE, CREDITS, 0, "mois", 18, T);
    expect(f.tva).toBe(83000 - Math.round(83000 / 1.18));
    expect(f.tva).toBeLessThan(Math.round(83000 * 0.18));
  });

  it("sans taux, aucune TVA — pas un zéro trompeur", () => {
    const f = chiffresFinanciers(HISTORIQUE, CREDITS, 0, "mois", 0, T);
    expect(f.tva).toBe(0);
    expect(f.tauxTVA).toBe(0);
  });

  it("LA POSITION : ce qu'on attend moins ce qu'on doit", () => {
    const f = chiffresFinanciers(HISTORIQUE, CREDITS, 30000, "mois", 0, T);
    expect(f.creances).toBe(50000);
    expect(f.dettes).toBe(30000);
    expect(f.position).toBe(20000);
  });

  it("et elle devient négative quand on doit plus qu'on n'attend", () => {
    const f = chiffresFinanciers(HISTORIQUE, CREDITS, 90000, "mois", 0, T);
    expect(f.position).toBe(-40000);
  });

  it("sans crédit ni dette, rien ne casse", () => {
    const f = chiffresFinanciers(HISTORIQUE, null, null, "mois", 0, T);
    expect(f.creances).toBe(0);
    expect(f.dettes).toBe(0);
  });
});
