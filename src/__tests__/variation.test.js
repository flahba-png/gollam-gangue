/* LA VARIATION PAR RAPPORT À LA PÉRIODE PRÉCÉDENTE.

   C'est le chiffre le plus dangereux du tableau de bord : il ne dit pas
   un montant, il dit un JUGEMENT. « −17 % » fait baisser les commandes,
   « +30 % » fait acheter. S'il est faux, il coûte de l'argent.

   Les pièges :
   1. COMPARER À UN MOIS DE CALENDRIER. 30 jours contre 31 montre une
      baisse de 3 % qui n'existe pas.
   2. ANNONCER « +100 % » QUAND LA PÉRIODE D'AVANT EST À ZÉRO. On ne
      mesure pas une progression à partir de rien — et ce mensonge
      flatteur tombe au premier mois d'activité, quand le commerçant a
      justement besoin d'un repère honnête.
   3. COMPTER LES VENTES AU LIEU DES CLIENTS. Deux achats du même client
      ne font pas deux clients. */
import { describe, it, expect } from "vitest";
import {
  variation, periodePrecedente, indicateursPeriode, etatStock, debutPeriode,
} from "../graphiques";

const T = new Date("2026-12-17T14:30:00").getTime();
const ilYA = (jours, heure = 10) => {
  const d = new Date(T - jours * 86400000);
  d.setHours(heure, 0, 0, 0);
  return d.toISOString();
};

const vente = (id, montant, jours, extra = {}) => ({
  id, type: "vente", montant, benefice_etabli: Math.round(montant * 0.3),
  created_at: ilYA(jours), ...extra,
});

describe("Le calcul de la variation", () => {
  it("une hausse et une baisse", () => {
    expect(variation(120, 100)).toBe(20);
    expect(variation(80, 100)).toBe(-20);
  });

  it("ZÉRO AVANT NE DONNE PAS « +100 % », MAIS RIEN", () => {
    expect(variation(5000, 0)).toBeNull();
    expect(variation(0, 0)).toBeNull();
  });

  it("une chute à zéro est bien −100 %", () => {
    expect(variation(0, 50000)).toBe(-100);
  });

  it("arrondi à une décimale, lisible", () => {
    expect(variation(13490, 16249)).toBe(-17);
  });
});

describe("Quelle période on compare", () => {
  it("MÊME DURÉE, COLLÉE JUSTE AVANT", () => {
    /* Le piège : comparer les 30 derniers jours au « mois dernier » du
       calendrier. 30 contre 31 fabrique une baisse de 3 %. */
    const p = periodePrecedente("mois", T);
    const duree = p.fin - p.debut;
    expect(Math.round(duree / 86400000)).toBe(30);
    expect(p.fin).toBe(debutPeriode("mois", T));
  });

  it("et la veille pour « aujourd'hui »", () => {
    const p = periodePrecedente("jour", T);
    expect(Math.round((p.fin - p.debut) / 86400000)).toBe(1);
  });

  it("les deux périodes ne se chevauchent jamais", () => {
    ["jour", "semaine", "mois", "annee"].forEach(cle => {
      const p = periodePrecedente(cle, T);
      expect(p.fin).toBeLessThanOrEqual(debutPeriode(cle, T));
    });
  });
});

describe("Les indicateurs comparés", () => {
  /* 7 derniers jours : 100 000. Les 7 d'avant : 200 000. Donc −50 %. */
  const OPS = [
    vente("a", 60000, 1, { details_facture: { client: "Awa" } }),
    vente("b", 40000, 3, { details_facture: { client: "Awa" } }),   // même cliente
    vente("c", 200000, 9, { details_facture: { client: "Moussa" } }),
  ];

  it("LE CHIFFRE ET SA VARIATION", () => {
    const i = indicateursPeriode(OPS, "semaine", T);
    expect(i.ca.valeur).toBe(100000);
    expect(i.ca.avant).toBe(200000);
    expect(i.ca.variation).toBe(-50);
  });

  it("DEUX ACHATS DU MÊME CLIENT FONT UN CLIENT", () => {
    const i = indicateursPeriode(OPS, "semaine", T);
    expect(i.ventes.valeur).toBe(2);
    expect(i.clients.valeur).toBe(1);
  });

  it("« Client Comptoir » n'est pas une personne", () => {
    const anonymes = [
      vente("x", 5000, 1, { details_facture: { client: "Client Comptoir" } }),
      vente("y", 5000, 2, { details_facture: { client: "Client Comptoir" } }),
    ];
    expect(indicateursPeriode(anonymes, "semaine", T).clients.valeur).toBe(0);
  });

  it("le numéro fait foi quand il est là", () => {
    const deuxNoms = [
      vente("x", 5000, 1, { details_facture: { client: "Ahmad", clientPhone: "0769691415" } }),
      vente("y", 5000, 2, { details_facture: { client: "Flaba", clientPhone: "07 69 69 14 15" } }),
    ];
    expect(indicateursPeriode(deuxNoms, "semaine", T).clients.valeur).toBe(1);
  });

  it("le panier moyen suit", () => {
    const i = indicateursPeriode(OPS, "semaine", T);
    expect(i.panier.valeur).toBe(50000);
  });

  it("un retour est déduit du chiffre", () => {
    const avecRetour = [...OPS, { id: "r", type: "retour", montant: 20000,
      benefice_etabli: -6000, created_at: ilYA(1) }];
    expect(indicateursPeriode(avecRetour, "semaine", T).ca.valeur).toBe(80000);
  });

  it("SANS PASSÉ, AUCUNE VARIATION INVENTÉE", () => {
    const neuf = [vente("a", 50000, 1)];
    const i = indicateursPeriode(neuf, "semaine", T);
    expect(i.ca.valeur).toBe(50000);
    expect(i.ca.variation).toBeNull();
  });
});

describe("L'état du stock", () => {
  const PRODUITS = [
    { id: "1", stock: 50, seuil_alerte: 2 },
    { id: "2", stock: 50, seuil_alerte: 2 },
    { id: "3", stock: 1, seuil_alerte: 2 },
    { id: "4", stock: 0, seuil_alerte: 2 },
  ];

  it("range chaque article dans une seule part", () => {
    const e = etatStock(PRODUITS);
    expect(e.dispo).toBe(2);
    expect(e.alerte).toBe(1);
    expect(e.rupture).toBe(1);
    expect(e.dispo + e.alerte + e.rupture).toBe(e.total);
  });

  it("ON COMPTE LES RÉFÉRENCES, PAS LA VALEUR", () => {
    /* Un article en rupture pèse pareil qu'il coûte 200 F ou 80 000 F :
       dans les deux cas c'est un client qui repart les mains vides. */
    const cher = [{ id: "1", stock: 0, prix_vente: 80000 }, { id: "2", stock: 0, prix_vente: 200 }];
    expect(etatStock(cher).rupture).toBe(2);
  });

  it("les parts font 100 %", () => {
    const somme = etatStock(PRODUITS).parts.reduce((s, p) => s + p.pct, 0);
    expect(Math.round(somme)).toBe(100);
  });

  it("une part vide n'est pas affichée", () => {
    const tout = [{ id: "1", stock: 50 }, { id: "2", stock: 50 }];
    expect(etatStock(tout).parts.length).toBe(1);
  });

  it("un catalogue vide ne casse rien", () => {
    const e = etatStock([]);
    expect(e.total).toBe(0);
    expect(e.parts).toEqual([]);
  });

  it("le seuil par défaut est 2 quand l'article n'en a pas", () => {
    expect(etatStock([{ id: "1", stock: 2 }]).alerte).toBe(1);
  });
});
