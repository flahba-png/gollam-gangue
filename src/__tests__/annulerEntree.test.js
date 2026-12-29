/* ANNULER UNE ENTRÉE DE STOCK.
   28 décembre 2026 — « on peut faire retourner une vente, mais on ne
   peut pas faire retourner une entrée de stock ».

   Les trois gardes comptent plus que le geste lui-même : une annulation
   qui passe quand elle ne devrait pas rend le stock négatif ou efface
   un paiement réel, et personne ne s'en aperçoit avant l'inventaire. */
import { describe, it, expect } from "vitest";
import {
  quantiteEntree, dejaAnnulee, peutAnnuler, ligneAnnulation,
  marqueAnnulation, effetsArgent,
} from "../annulerEntree";

const entree = (details, texte = "🟢 Reçu +50x PLAQUETTES") => ({
  id: 7, type: "ajout", texte, details_facture: details,
});
const article = (stock) => ({ id: "p1", nom: "PLAQUETTES", stock });

describe("retrouver la quantité reçue", () => {
  it("la lit dans les détails quand ils existent", () => {
    expect(quantiteEntree(entree({ quantite: 50 }))).toBe(50);
  });

  it("LA RELIT DANS LE TEXTE pour les entrées d'avant le correctif", () => {
    /* Toutes les entrées déjà enregistrées n'ont aucun détail. Les
       rendre inannulables punirait le commerçant pour une lacune qui
       n'est pas la sienne — et ce sont les plus anciennes, donc les
       plus susceptibles de contenir une faute de frappe oubliée. */
    expect(quantiteEntree(entree(null))).toBe(50);
    expect(quantiteEntree(entree(null, "🟢 Reçu +7x FILTRE À HUILE"))).toBe(7);
  });

  it("ne confond pas une sortie avec une entrée", () => {
    // Le « + » distingue les deux dans un journal où ils se ressemblent.
    expect(quantiteEntree(entree(null, "📤 Sortie 50x PLAQUETTES"))).toBe(0);
  });

  it("rend zéro quand rien n'est lisible", () => {
    expect(quantiteEntree(entree(null, "Reçu de la marchandise"))).toBe(0);
    expect(quantiteEntree(null)).toBe(0);
  });
});

describe("GARDE 1 — la marchandise doit être encore là", () => {
  it("refuse si une partie est déjà vendue, et dit combien il reste", () => {
    /* Reçu 50, vendu 30 : retirer 50 d'un stock de 20 le rendrait
       négatif, et chaque vente suivante partirait d'un chiffre faux. */
    const r = peutAnnuler({ entree: entree({ quantite: 50 }), produit: article(20) });
    expect(r.ok).toBe(false);
    expect(r.err).toContain("20");
    expect(r.err).toContain("50");
  });

  it("accepte quand tout est encore en stock", () => {
    const r = peutAnnuler({ entree: entree({ quantite: 50 }), produit: article(50) });
    expect(r.ok).toBe(true);
    expect(r.qte).toBe(50);
  });

  it("accepte quand il y a plus que reçu (réassort entre-temps)", () => {
    expect(peutAnnuler({ entree: entree({ quantite: 50 }), produit: article(80) }).ok).toBe(true);
  });

  it("refuse si l'article a disparu du catalogue", () => {
    const r = peutAnnuler({ entree: entree({ quantite: 50 }), produit: null });
    expect(r.ok).toBe(false);
    expect(r.err).toMatch(/introuvable/i);
  });
});

describe("GARDE 2 — une dette déjà entamée ne s'efface pas", () => {
  const aCredit = entree({ quantite: 50, nature: "credit" });

  it("refuse quand un acompte a été versé", () => {
    /* L'argent est parti, lui. Effacer la dette ferait disparaître un
       paiement réel au fournisseur. */
    const r = peutAnnuler({ entree: aCredit, produit: article(50), dette: { paye: 100000 } });
    expect(r.ok).toBe(false);
    expect(r.err).toMatch(/acompte/i);
    expect(r.err).toMatch(/Fournisseurs/);
  });

  it("accepte quand rien n'a encore été versé", () => {
    expect(peutAnnuler({ entree: aCredit, produit: article(50), dette: { paye: 0 } }).ok).toBe(true);
  });
});

describe("GARDE 3 — on n'annule pas deux fois", () => {
  it("refuse une entrée déjà annulée", () => {
    // Un double clic, une synchronisation qui rejoue, et le stock
    // serait amputé du double.
    const dejaFaite = entree({ quantite: 50, annule: true });
    expect(dejaAnnulee(dejaFaite)).toBe(true);
    expect(peutAnnuler({ entree: dejaFaite, produit: article(50) }).ok).toBe(false);
  });

  it("refuse une ligne qui n'est pas une entrée", () => {
    const vente = { id: 1, type: "vente", texte: "Vente", details_facture: {} };
    expect(peutAnnuler({ entree: vente, produit: article(50) }).ok).toBe(false);
  });
});

describe("ce qui s'écrit", () => {
  it("une sortie, du type que la base connaît", () => {
    const l = ligneAnnulation({ entree: entree({ quantite: 50 }), qte: 50, article: "PLAQUETTES", boutiqueId: "b1" });
    expect(l.type).toBe("sortie");
    expect(l.montant).toBe(0);
    expect(l.texte).toContain("−50x");
    expect(l.details_facture.entree_id).toBe(7);
  });

  it("L'ARGENT SE MARQUE, IL NE S'EFFACE PAS", () => {
    /* Un journal dont les lignes disparaissent ne prouve plus rien, et
       c'est lui qui sert à expliquer un écart de caisse trois semaines
       plus tard. */
    const marque = marqueAnnulation(entree({ quantite: 50, nature: "paye", montant: 450000 }), "Patron");
    expect(marque.annule).toBe(true);
    expect(marque.annule_par).toBe("Patron");
    // Tout le reste est conservé.
    expect(marque.montant).toBe(450000);
    expect(marque.quantite).toBe(50);
  });

  it("marque le règlement pour un achat payé, supprime la dette pour un crédit", () => {
    expect(effetsArgent({ nature: "paye", paiementId: 9, detteId: null }))
      .toEqual({ marquerPaiement: 9, supprimerDette: null });
    expect(effetsArgent({ nature: "credit", paiementId: null, detteId: 4 }))
      .toEqual({ marquerPaiement: null, supprimerDette: 4 });
    expect(effetsArgent({ nature: "ajustement" }))
      .toEqual({ marquerPaiement: null, supprimerDette: null });
  });
});
