import { describe, it, expect } from "vitest";
import { calculerAlertes, compterUrgentes } from "../alertes";

const vieux = (jours) => {
  const d = new Date(Date.now() - jours * 86400000);
  const jj = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${jj}/${mm}/${d.getFullYear()}`;
};

describe("crédits en retard", () => {
  it("additionne ce qui reste dû et retient le plus ancien", () => {
    const a = calculerAlertes({ credits: [
      { date: vieux(171), reste_a_payer: 3000 },
      { date: vieux(40),  reste_a_payer: 100000 },
      { date: vieux(5),   reste_a_payer: 50000 },   // pas encore en retard
    ]});
    const c = a.find(x => x.id === "credits_retard");
    expect(c.montant).toBe(103000);
    expect(c.titre).toBe("2 clients en retard");
    expect(c.detail).toMatch(/171 jours/);
    expect(c.ton).toBe("urgent");
  });

  it("ne dit rien quand tout est à jour", () => {
    const a = calculerAlertes({ credits: [{ date: vieux(3), reste_a_payer: 9000 }] });
    expect(a.find(x => x.id === "credits_retard")).toBeUndefined();
  });
});

// Un produit n'est "en rupture" que s'il se vend : sans historique, le stock a
// zero est l'etat normal de la moitie d'un vrai catalogue.
const venduHier = (...noms) => [{
  type: "vente",
  created_at: new Date(Date.now() - 86400000).toISOString(),
  details_facture: { lignes: noms.map(n => ({ nom: n })) },
}];

describe("stock", () => {
  it("sépare la rupture de ce qui va manquer", () => {
    const a = calculerAlertes({ historique: venduHier("Bougie", "Huile", "Savon", "Riz"), produits: [
      { nom: "Bougie", stock: 0 },
      { nom: "Huile",  stock: 0 },
      { nom: "Savon",  stock: 2, seuil_alerte: 3 },
      { nom: "Riz",    stock: 80, seuil_alerte: 5 },
    ]});
    const rupt = a.find(x => x.id === "stock_zero");
    const bas = a.find(x => x.id === "stock_bas");
    expect(rupt.titre).toBe("2 produits en rupture");
    expect(rupt.ton).toBe("urgent");
    expect(bas.titre).toMatch(/1 produit bient/);
    expect(bas.ton).toBe("attention");
    expect(bas.detail).toBe("Savon");
  });

  it("un produit en rupture n'est pas compté deux fois", () => {
    const a = calculerAlertes({ historique: venduHier("Bougie"), produits: [{ nom: "Bougie", stock: 0, seuil_alerte: 5 }] });
    expect(a.find(x => x.id === "stock_bas")).toBeUndefined();
  });

  it("ignore un produit à zéro qui ne se vend pas", () => {
    // Le cas reel : 801 references a zero sur 1739, dont presque aucune ne tourne.
    const dorment = Array.from({ length: 600 }, (_, i) => ({ nom: `Ref ${i}`, stock: 0 }));
    const a = calculerAlertes({ historique: venduHier("Bougie"), produits: [...dorment, { nom: "Bougie", stock: 0 }] });
    expect(a.find(x => x.id === "stock_zero").titre).toBe("1 produit en rupture");
  });

  it("ne crie pas sur les ruptures quand rien ne s'est vendu", () => {
    const a = calculerAlertes({ produits: [{ nom: "Bougie", stock: 0 }], historique: [] });
    expect(a.find(x => x.id === "stock_zero")).toBeUndefined();
  });

  it("oublie un produit vendu il y a trop longtemps", () => {
    const vieux = [{ type: "vente", created_at: new Date(Date.now() - 200 * 86400000).toISOString(),
                     details_facture: { lignes: [{ nom: "Bougie" }] } }];
    const a = calculerAlertes({ produits: [{ nom: "Bougie", stock: 0 }], historique: vieux });
    expect(a.find(x => x.id === "stock_zero")).toBeUndefined();
  });
});

describe("transferts", () => {
  const t = [
    { statut: "en_attente", dest_id: "b1" },
    { statut: "en_attente", dest_id: "b2" },
    { statut: "recu",       dest_id: "b1" },
  ];

  it("ne compte que ceux destinés à la boutique ouverte", () => {
    const a = calculerAlertes({ transferts: t, boutiqueActive: { id: "b1" } });
    expect(a.find(x => x.id === "transferts").titre).toBe("1 transfert à réceptionner");
  });

  it("les compte tous en vue globale", () => {
    const a = calculerAlertes({ transferts: t, boutiqueActive: null });
    expect(a.find(x => x.id === "transferts").titre).toBe("2 transferts à réceptionner");
  });
});

describe("ordre et pastille", () => {
  it("met l'argent en premier, les messages en dernier", () => {
    const a = calculerAlertes({
      credits: [{ date: vieux(90), reste_a_payer: 251500 }],
      historique: venduHier("Bougie"),
      produits: [{ nom: "Bougie", stock: 0 }],
      msgNonLus: 3,
    });
    expect(a[0].id).toBe("credits_retard");
    expect(a[a.length - 1].id).toBe("messages");
  });

  it("ne compte en rouge que l'urgent", () => {
    const a = calculerAlertes({
      credits: [{ date: vieux(90), reste_a_payer: 1000 }],
      historique: venduHier("Savon"),
      produits: [{ nom: "Savon", stock: 1, seuil_alerte: 3 }],
      msgNonLus: 5,
    });
    expect(a.length).toBe(3);
    expect(compterUrgentes(a)).toBe(1);
  });

  it("ne renvoie rien quand il n'y a rien à faire", () => {
    expect(calculerAlertes()).toEqual([]);
    expect(calculerAlertes({ credits: [], produits: [], transferts: [] })).toEqual([]);
    expect(compterUrgentes()).toBe(0);
  });
});

describe("compatibilité des anciens enregistrements", () => {
  it("accepte encore la colonne `reste`", () => {
    const a = calculerAlertes({ credits: [{ date: vieux(90), reste: 7000 }] });
    expect(a.find(x => x.id === "credits_retard").montant).toBe(7000);
  });
});
