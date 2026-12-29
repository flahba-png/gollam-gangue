/* LA NATURE D'UNE ENTRÉE DE STOCK.
   28 décembre 2026 — « ça doit demander si c'est pour ajuster ou bien
   si ça a été payé », puis « on doit pouvoir justifier si ça a été payé
   ou si c'est crédit ».

   Le cœur de ce module est une règle de comptabilité, pas d'affichage :
   l'argent d'un achat sort de la CAISSE mais n'entre jamais dans les
   DÉPENSES. Les deux tests qui le vérifient sont les plus importants du
   fichier — s'ils tombent, le bénéfice du patron devient faux sans que
   rien ne le signale à l'écran. */
import { describe, it, expect } from "vitest";
import {
  NATURES, NATURE_DEFAUT, valider, detailsEntree, lignePaiement,
  ligneDette, badgeNature, estNature, libelleNature,
} from "../entreeStock";
import { TYPES_SORTIE, estSortie } from "../caisse";

describe("les trois natures", () => {
  it("propose ajustement, payé et crédit", () => {
    expect(NATURES.map((n) => n.id)).toEqual(["ajustement", "paye", "credit"]);
  });

  it("part de l'ajustement, jamais d'un achat", () => {
    /* Une saisie faite sans y penser ne doit pas inventer une sortie
       d'argent : on ne transforme pas un oubli en dépense. */
    expect(NATURE_DEFAUT).toBe("ajustement");
  });

  it("reconnaît ce qu'elle connaît, et rien d'autre", () => {
    expect(estNature("paye")).toBe(true);
    expect(estNature("cadeau")).toBe(false);
    expect(libelleNature("credit")).toBe("À crédit");
  });
});

describe("ce qu'on refuse AVANT d'écrire", () => {
  it("laisse passer un ajustement sans rien demander", () => {
    expect(valider({ nature: "ajustement" }).ok).toBe(true);
  });

  it("refuse un achat à 0 F", () => {
    // Ferait croire à une marchandise gratuite, et le prix d'achat
    // sert ensuite à calculer chaque bénéfice.
    const r = valider({ nature: "paye", montant: 0 });
    expect(r.ok).toBe(false);
    expect(r.err).toMatch(/gratuite/i);
  });

  it("refuse une dette sans fournisseur", () => {
    const r = valider({ nature: "credit", montant: 50000, fournisseurId: null });
    expect(r.ok).toBe(false);
    expect(r.err).toMatch(/fournisseur est obligatoire/i);
  });

  it("accepte une dette avec son créancier", () => {
    expect(valider({ nature: "credit", montant: 50000, fournisseurId: "f1" }).ok).toBe(true);
  });

  it("refuse une nature inventée", () => {
    expect(valider({ nature: "cadeau", montant: 10 }).ok).toBe(false);
  });
});

describe("L'ARGENT SORT DE LA CAISSE, MAIS PAS DES DÉPENSES", () => {
  const paiement = lignePaiement({
    nature: "paye", montant: 450000, mode: "especes",
    article: "PLAQUETTES", quantite: 50, fournisseurNom: "Grossiste",
  });

  it("le règlement est compté comme une sortie de caisse", () => {
    expect(TYPES_SORTIE).toContain(paiement.type);
    expect(estSortie(paiement)).toBe(true);
  });

  it("MAIS il n'est pas une dépense", () => {
    /* Le tableau « DÉPENSES » de l'historique ne somme que le type
       "depense". Si cette ligne en devenait une, l'achat serait compté
       DEUX FOIS — une fois ici, une fois dans le prix d'achat au moment
       de la vente. Un mois de réassort s'afficherait en perte. */
    expect(paiement.type).not.toBe("depense");
  });

  it("n'écrit aucun type que la base ne connaisse déjà", () => {
    // Aucune migration : la colonne `type` refuserait une valeur neuve.
    expect(paiement.type).toBe("paiement_fournisseur");
  });

  it("garde le moyen de paiement : Wave ne sort pas du tiroir", () => {
    const parWave = lignePaiement({ nature: "paye", montant: 1000, mode: "wave", article: "X" });
    expect(parWave.mode_paiement).toBe("wave");
  });

  it("n'écrit rien pour un ajustement ni pour un crédit", () => {
    expect(lignePaiement({ nature: "ajustement", montant: 5000 })).toBeNull();
    expect(lignePaiement({ nature: "credit", montant: 5000 })).toBeNull();
  });

  it("n'écrit rien pour un montant nul, même en « payé »", () => {
    expect(lignePaiement({ nature: "paye", montant: 0 })).toBeNull();
  });
});

describe("la dette fournisseur", () => {
  const dette = ligneDette({
    nature: "credit", montant: 300000, fournisseurId: "f1", fournisseurNom: "Grossiste",
    article: "FILTRES", quantite: 20, reference: "BL-882", boutiqueId: "b1", monNom: "Patron",
  });

  it("reprend les colonnes que l'écran Fournisseurs écrit déjà", () => {
    expect(Object.keys(dette).sort()).toEqual([
      "boutique_id", "cree_par", "description", "echeance",
      "fournisseur_id", "fournisseur_nom", "paye", "reste_a_payer", "total",
    ]);
  });

  it("naît entièrement impayée", () => {
    expect(dette.total).toBe(300000);
    expect(dette.paye).toBe(0);
    expect(dette.reste_a_payer).toBe(300000);
  });

  it("porte le numéro du bon dans sa description", () => {
    // C'est ce numéro qui rend la dette vérifiable chez le fournisseur.
    expect(dette.description).toContain("BL-882");
    expect(dette.description).toContain("FILTRES");
  });

  it("n'écrit rien sans fournisseur ni pour les autres natures", () => {
    expect(ligneDette({ nature: "credit", montant: 1000, fournisseurId: null })).toBeNull();
    expect(ligneDette({ nature: "paye", montant: 1000, fournisseurId: "f1" })).toBeNull();
  });
});

describe("ce que la ligne garde pour se justifier", () => {
  it("un ajustement ne porte aucune trace d'argent", () => {
    const d = detailsEntree({ nature: "ajustement", article: "X", quantite: 3 });
    expect(d.montant).toBeUndefined();
    expect(d.fournisseur).toBeUndefined();
  });

  it("un crédit garde SON montant : aucune autre ligne ne le porte", () => {
    /* Pour un achat payé, le règlement porte la somme. Pour un crédit,
       rien n'est sorti — sans ce montant ici, la trace serait muette. */
    const d = detailsEntree({ nature: "credit", montant: 300000, fournisseurNom: "Grossiste", article: "X" });
    expect(d.montant).toBe(300000);
    expect(d.fournisseur).toBe("Grossiste");
    expect(d.mode).toBeNull();
  });

  it("garde la référence du bon, et accepte qu'elle manque", () => {
    expect(detailsEntree({ nature: "paye", montant: 10, reference: " BL-9 " }).reference).toBe("BL-9");
    expect(detailsEntree({ nature: "paye", montant: 10, reference: "" }).reference).toBeNull();
  });
});

describe("le badge qu'on lit sans ouvrir", () => {
  const f = (n) => `${n} F`;

  it("dit payé, avec le moyen quand ce n'est pas des espèces", () => {
    expect(badgeNature({ nature: "paye", montant: 450000, mode: "especes" }, f).texte).toBe("Payé 450000 F");
    expect(badgeNature({ nature: "paye", montant: 1000, mode: "wave" }, f).texte).toContain("wave");
  });

  it("dit à crédit, avec le fournisseur", () => {
    const b = badgeNature({ nature: "credit", montant: 300000, fournisseur: "Grossiste" }, f);
    expect(b.texte).toContain("Grossiste");
    expect(b.ton).toBe("dette");
  });

  it("n'invente pas un achat sur une entrée d'avant ce correctif", () => {
    /* Les entrées déjà enregistrées n'ont pas de nature. Les afficher
       comme des achats ferait apparaître des sorties d'argent qui n'ont
       jamais eu lieu. */
    expect(badgeNature({}, f).texte).toBe("Ajustement");
    expect(badgeNature(null, f).texte).toBe("Ajustement");
  });
});
