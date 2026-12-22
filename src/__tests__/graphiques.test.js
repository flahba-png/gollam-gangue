/* LES CALCULS DES GRAPHIQUES.

   Un graphique faux est pire qu'absent : on y croit. Les pièges ici :
     - oublier les retours → on croit avoir vendu ce qui est revenu ;
     - sauter les jours vides → une série continue cache le jour mort,
       qui est justement l'information ;
     - ne lire qu'un format de ligne → tout le passé disparaît ;
     - partir de « il y a 24 h » pour « aujourd'hui » → les ventes d'hier
       soir se mélangent à celles du jour. */
import { describe, it, expect } from "vitest";
import {
  debutPeriode, filtrerPeriode, evolutionVentes, topArticles,
  enParts, stockParCategorie, parModeReglement, activiteParHeure, totalPeriode,
} from "../graphiques";

/* Un instant fixe, pour que les tests ne dépendent pas de l'heure qu'il
   est : mercredi 17 décembre 2026, 14 h 30. */
const T = new Date("2026-12-17T14:30:00").getTime();
const ilYA = (jours, heure = 10) => {
  const d = new Date(T - jours * 86400000);
  d.setHours(heure, 0, 0, 0);
  return d.toISOString();
};

const vente = (id, montant, jours, heure = 10, extra = {}) => ({
  id, type: "vente", montant, created_at: ilYA(jours, heure), ...extra,
});

describe("Les périodes", () => {
  it("AUJOURD'HUI PART DE MINUIT, pas d'il y a 24 heures", () => {
    const debut = debutPeriode("jour", T);
    const d = new Date(debut);
    expect(d.getHours()).toBe(0);
    expect(d.getDate()).toBe(17);
  });

  it("et une vente d'hier soir n'entre pas dans la journée du jour", () => {
    const hierSoir = { id: "h", type: "vente", montant: 5000, created_at: ilYA(1, 21) };
    expect(filtrerPeriode([hierSoir], "jour", T).length).toBe(0);
  });

  it("la semaine couvre bien 7 jours, aujourd'hui compris", () => {
    const ops = [vente("a", 1000, 0), vente("b", 1000, 6), vente("c", 1000, 7)];
    expect(filtrerPeriode(ops, "semaine", T).length).toBe(2);
  });

  it("ce qui n'est pas une vente n'entre jamais", () => {
    const ops = [{ id: "x", type: "depense", montant: 9000, created_at: ilYA(1) }];
    expect(filtrerPeriode(ops, "mois", T).length).toBe(0);
  });
});

describe("L'évolution des ventes", () => {
  it("LES JOURS VIDES SONT GARDÉS : un trou est une information", () => {
    const barres = evolutionVentes([vente("a", 5000, 0)], "semaine", T);
    expect(barres.length).toBe(7);
    expect(barres.filter(b => b.value === 0).length).toBe(6);
  });

  it("et les barres sont dans l'ordre du temps, la plus récente en dernier", () => {
    const barres = evolutionVentes([vente("a", 5000, 0)], "semaine", T);
    expect(barres[barres.length - 1].value).toBe(5000);
  });

  it("UN RETOUR SE SOUSTRAIT", () => {
    const ops = [
      vente("a", 10000, 0),
      { id: "r", type: "retour", montant: 3000, created_at: ilYA(0) },
    ];
    const barres = evolutionVentes(ops, "semaine", T);
    expect(barres[barres.length - 1].value).toBe(7000);
  });

  it("sur l'année, douze mois", () => {
    expect(evolutionVentes([], "annee", T).length).toBe(12);
  });

  it("sur la journée, une case par heure écoulée", () => {
    // 14 h 30 → de 00h à 14h inclus = 15 cases.
    expect(evolutionVentes([], "jour", T).length).toBe(15);
  });
});

describe("Le palmarès des articles", () => {
  const ops = [
    vente("a", 0, 1, 10, { details_facture: { lignes: [
      { nom: "Vis", qte: 100, pu: 50, total: 5000 },
      { nom: "Moteur", qte: 1, pu: 80000, total: 80000 },
    ] } }),
    // Format ANCIEN : quantite / prixVente, pas de total.
    vente("b", 0, 2, 10, { details_facture: { lignes: [
      { nom: "Vis", quantite: 50, prixVente: 50 },
    ] } }),
  ];

  it("LES DEUX FORMATS DE LIGNE SONT LUS", () => {
    const top = topArticles(ops, "mois", "unites", 10, T);
    const vis = top.find(e => e.nom === "Vis");
    expect(vis.unites).toBe(150);      // 100 + 50
    expect(vis.ca).toBe(7500);         // 5000 + 50 × 50
  });

  it("PAR QUANTITÉ ET PAR ARGENT NE DONNENT PAS LE MÊME GAGNANT", () => {
    expect(topArticles(ops, "mois", "unites", 10, T)[0].nom).toBe("Vis");
    expect(topArticles(ops, "mois", "ca", 10, T)[0].nom).toBe("Moteur");
  });

  it("le même nom écrit différemment ne fait qu'une entrée", () => {
    const o = [vente("a", 0, 1, 10, { details_facture: { lignes: [
      { nom: "Vis", qte: 1, total: 100 }, { nom: " vis ", qte: 1, total: 100 },
    ] } })];
    expect(topArticles(o, "mois", "ca", 10, T).length).toBe(1);
  });

  it("et on n'en montre que n", () => {
    expect(topArticles(ops, "mois", "ca", 1, T).length).toBe(1);
  });
});

describe("Les anneaux", () => {
  it("UNE PART PORTE TOUJOURS SON POURCENTAGE", () => {
    const { parts } = enParts([{ nom: "A", valeur: 75 }, { nom: "B", valeur: 25 }]);
    expect(parts[0].pct).toBe(75);
    expect(parts[1].pct).toBe(25);
  });

  it("AU-DELÀ DE CINQ PARTS, LE RESTE EST REGROUPÉ", () => {
    const e = Array.from({ length: 9 }, (_, i) => ({ nom: `P${i}`, valeur: 10 - i }));
    const { parts } = enParts(e);
    expect(parts.length).toBe(6);
    expect(parts[5].nom).toBe("Autres");
  });

  it("mais le détail du regroupement est gardé, pas jeté", () => {
    const e = Array.from({ length: 9 }, (_, i) => ({ nom: `P${i}`, valeur: 10 - i }));
    const { parts } = enParts(e);
    expect(parts[5].detail.length).toBe(4);
  });

  it("les pourcentages font bien 100", () => {
    const { parts } = enParts([{ nom: "A", valeur: 1 }, { nom: "B", valeur: 2 }, { nom: "C", valeur: 1 }]);
    const somme = parts.reduce((s, p) => s + p.pct, 0);
    expect(Math.round(somme)).toBe(100);
  });

  it("rien à montrer quand tout est à zéro", () => {
    expect(enParts([{ nom: "A", valeur: 0 }]).parts).toEqual([]);
  });
});

describe("La répartition du stock", () => {
  it("PÈSE PAR LA VALEUR, PAS PAR LE NOMBRE D'ARTICLES", () => {
    /* 300 vis à 50 F = 15 000. Un moteur à 80 000 = 80 000. Compter les
       articles donnerait les vis gagnantes ; c'est l'argent immobilisé
       qui intéresse. */
    const { parts } = stockParCategorie([
      { nom: "Vis", categorie: "Visserie", stock: 300, prix_vente: 50 },
      { nom: "Moteur", categorie: "Moteur", stock: 1, prix_vente: 80000 },
    ]);
    expect(parts[0].nom).toBe("Moteur");
  });

  it("un article à zéro ne pèse rien", () => {
    const { total } = stockParCategorie([{ nom: "X", categorie: "A", stock: 0, prix_vente: 9000 }]);
    expect(total).toBe(0);
  });

  it("et les articles sans catégorie sont nommés, pas perdus", () => {
    const { parts } = stockParCategorie([{ nom: "X", stock: 2, prix_vente: 1000 }]);
    expect(parts[0].nom).toBe("Sans catégorie");
  });
});

describe("Les modes de règlement", () => {
  it("UN PANIER PAYÉ MOITIÉ-MOITIÉ COMPTE DES DEUX CÔTÉS", () => {
    const ops = [vente("a", 10000, 1, 10, { paiements: { especes: 6000, orange: 4000 } })];
    const { parts } = parModeReglement(ops, "mois", T);
    expect(parts.find(p => p.nom === "especes").valeur).toBe(6000);
    expect(parts.find(p => p.nom === "orange").valeur).toBe(4000);
  });

  it("sans détail de paiement, on prend le mode de la vente", () => {
    const ops = [vente("a", 10000, 1, 10, { mode_paiement: "wave" })];
    const { parts } = parModeReglement(ops, "mois", T);
    expect(parts[0].nom).toBe("wave");
  });

  it("et un mode absent devient « especes », pas un vide", () => {
    const ops = [vente("a", 5000, 1)];
    const { parts } = parModeReglement(ops, "mois", T);
    expect(parts[0].nom).toBe("especes");
  });
});

describe("L'activité par heure", () => {
  it("couvre les 24 heures, creux compris", () => {
    const h = activiteParHeure([vente("a", 5000, 1, 9)], "mois", T);
    expect(h.length).toBe(24);
    expect(h[9].value).toBe(5000);
    expect(h[9].ventes).toBe(1);
    expect(h[3].value).toBe(0);
  });

  it("les retours ne comptent pas dans l'activité d'une heure", () => {
    const ops = [{ id: "r", type: "retour", montant: 3000, created_at: ilYA(1, 9) }];
    expect(activiteParHeure(ops, "mois", T)[9].value).toBe(0);
  });
});

describe("Le total d'une période", () => {
  it("sépare ventes et retours, et soustrait les retours du chiffre", () => {
    const ops = [
      vente("a", 10000, 1), vente("b", 5000, 2),
      { id: "r", type: "retour", montant: 3000, created_at: ilYA(1) },
    ];
    const t = totalPeriode(ops, "mois", T);
    expect(t.ca).toBe(12000);
    expect(t.ventes).toBe(2);
    expect(t.retours).toBe(1);
  });
});
