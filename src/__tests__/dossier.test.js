import { describe, it, expect } from "vitest";
import { activiteParMois, indicateursActivite } from "../dossier";

// Date du mois courant au format AAAA-MM-JJ
const ceMois = (jour = "15") => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${jour}`;
};
const moisPasse = (n, jour = "10") => {
  const d = new Date();
  d.setMonth(d.getMonth() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${jour}`;
};

describe("dossier — activité par mois", () => {
  it("renvoie 12 mois, le dernier étant le mois courant", () => {
    const m = activiteParMois([], 12);
    expect(m).toHaveLength(12);
    const d = new Date();
    expect(m[11].iso).toBe(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  });

  it("agrège CA, dépenses, marge et compte les jours travaillés", () => {
    const histo = [
      { type: "vente", date_iso: ceMois("05"), montant: 10000, benefice_etabli: 3000 },
      { type: "vente", date_iso: ceMois("05"), montant: 5000, benefice_etabli: 1500 },
      { type: "vente", date_iso: ceMois("18"), montant: 4000, benefice_etabli: 1000 },
      { type: "depense", date_iso: ceMois("18"), montant: 2000 },
    ];
    const courant = activiteParMois(histo, 12)[11];
    expect(courant.ca).toBe(19000);
    expect(courant.depenses).toBe(2000);
    expect(courant.marge).toBe(5500);
    expect(courant.ventes).toBe(3);
    expect(courant.jours).toBe(2); // deux dates distinctes
  });

  it("soustrait les retours du chiffre d'affaires", () => {
    const histo = [
      { type: "vente", date_iso: ceMois(), montant: 10000, benefice_etabli: 3000 },
      { type: "retour", date_iso: ceMois(), montant: 2500, benefice_etabli: -800 },
    ];
    expect(activiteParMois(histo, 12)[11].ca).toBe(7500);
  });

  it("ignore ce qui sort de la fenêtre de 12 mois", () => {
    const histo = [{ type: "vente", date_iso: moisPasse(20), montant: 99999, benefice_etabli: 0 }];
    const total = activiteParMois(histo, 12).reduce((s, m) => s + m.ca, 0);
    expect(total).toBe(0);
  });
});

describe("dossier — indicateurs de solidité", () => {
  const histo = [
    { type: "vente", date_iso: ceMois("02"), montant: 20000, benefice_etabli: 6000,
      details_facture: { type: "Vente à Crédit", total: 20000 } },
    { type: "vente", date_iso: ceMois("09"), montant: 8000, benefice_etabli: 0,
      details_facture: { type: "Remboursement Partiel" } },
    { type: "vente", date_iso: ceMois("11"), montant: 12000, benefice_etabli: 4000,
      details_facture: { type: "Vente Comptant" } },
    { type: "depense", date_iso: ceMois("11"), montant: 3000 },
  ];

  it("calcule le résultat (marge − dépenses)", () => {
    const k = indicateursActivite(histo, [], [], 0);
    expect(k.margeTotal).toBe(10000);
    expect(k.depensesTotal).toBe(3000);
    expect(k.resultat).toBe(7000);
  });

  it("reconstitue crédits accordés et encaissés depuis l'historique", () => {
    const k = indicateursActivite(histo, [], [], 0);
    expect(k.creditAccorde).toBe(20000);
    expect(k.creditRembourse).toBe(8000);
    expect(k.tauxRecouvrement).toBe(40); // 8000 / 20000
  });

  it("calcule la position nette (créances − dettes fournisseurs)", () => {
    const k = indicateursActivite(histo, [{ reste_a_payer: 12000 }], [], 5000);
    expect(k.encoursClients).toBe(12000);
    expect(k.positionNette).toBe(7000);
  });

  it("valorise le stock au coût d'achat, frais inclus", () => {
    const produits = [
      { prix_achat: 1000, frais_unitaire: 100, stock: 3 },
      { prix_achat: 500, stock: 2 },
    ];
    expect(indicateursActivite([], [], produits, 0).valeurStock).toBe(4300);
  });

  it("ne divise pas par zéro quand il n'y a aucune activité", () => {
    const k = indicateursActivite([], [], [], 0);
    expect(k.tauxRecouvrement).toBe(null);
    expect(k.rotation).toBe(null);
    expect(k.ticketMoyen).toBe(0);
    expect(k.caMoyenMensuel).toBe(0);
  });
});
