/* LA COMPARAISON PORTE LES BORNES AFFICHÉES — 29 décembre 2026.

   « Dans l'accueil je vois le filtrage par date 2 fois. »

   L'écran portait deux rangées de périodes, dont trois libellés
   identiques au mot près. On avait d'abord tenté de les distinguer par
   leurs titres ; ça n'a pas suffi, parce que deux réglages de temps sur
   un écran restent deux réglages quoi qu'on écrive au-dessus.

   CE QUI AVAIT RETENU LA FUSION est le vrai sujet de ce fichier : les
   deux jeux de bornes ne se correspondaient pas, et la flèche se serait
   mise à mentir. On ne les rapproche donc pas — on n'en garde qu'un, et
   la fenêtre comparée se déduit de celle qu'on affiche. */
import { describe, it, expect } from "vitest";
import { fenetrePrecedente, indicateursSurBornes } from "../graphiques";

describe("la fenêtre d'avant a la même longueur, et touche la veille", () => {
  it("un seul jour se compare à la veille", () => {
    expect(fenetrePrecedente({ debut: "2026-12-29", fin: "2026-12-29" }))
      .toEqual({ debut: "2026-12-28", fin: "2026-12-28", jours: 1 });
  });

  it("sept jours se comparent aux sept d'avant, sans trou ni recouvrement", () => {
    /* Un jour de trou, et une vente disparaît des deux fenêtres ; un jour
       de recouvrement, et elle est comptée deux fois. La flèche est
       fausse dans les deux cas. */
    const p = fenetrePrecedente({ debut: "2026-12-23", fin: "2026-12-29" });
    expect(p).toEqual({ debut: "2026-12-16", fin: "2026-12-22", jours: 7 });
  });

  it("UN MOIS EN COURS SE COMPARE À SA PROPRE LONGUEUR, pas à 30 jours", () => {
    /* Le cœur de l'affaire. « Ce mois » le 29 décembre couvre 29 jours.
       L'ancien bloc le comparait à une période de 30 jours réglée
       séparément : l'écran montrait un mois partiel et comparait autre
       chose. */
    const p = fenetrePrecedente({ debut: "2026-12-01", fin: "2026-12-29" });
    expect(p.jours).toBe(29);
    expect(p).toEqual({ debut: "2026-11-02", fin: "2026-11-30", jours: 29 });
  });

  it("un mois révolu garde ses bornes exactes", () => {
    const p = fenetrePrecedente({ debut: "2026-11-01", fin: "2026-11-30" });
    expect(p).toEqual({ debut: "2026-10-02", fin: "2026-10-31", jours: 30 });
  });

  it("sans bornes, il n'y a pas d'avant — et on le dit", () => {
    // « Depuis le début » n'a pas de veille. Inventer une fenêtre serait
    // pire que ne pas en montrer.
    expect(fenetrePrecedente({ debut: "", fin: "" })).toBeNull();
    expect(fenetrePrecedente()).toBeNull();
    expect(fenetrePrecedente({ debut: "pas-une-date", fin: "2026-12-29" })).toBeNull();
  });
});

const V = (date, montant) => ({
  type: "vente", date_iso: date, montant, benefice_etabli: 0,
  details_facture: { lignes: [{ nom: "x", qte: 1, pu: montant }] },
});

describe("les indicateurs se calculent sur ces bornes-là", () => {
  it("ce qui est hors des bornes n'entre pas", () => {
    const h = [V("2026-12-29", 1000), V("2026-12-20", 9999)];
    const { indic } = indicateursSurBornes(h, { debut: "2026-12-29", fin: "2026-12-29" });
    expect(indic.ca.valeur).toBe(1000);
  });

  it("et la veille sert de point de comparaison", () => {
    const h = [V("2026-12-29", 1000), V("2026-12-28", 500)];
    const { indic, jours } = indicateursSurBornes(h, { debut: "2026-12-29", fin: "2026-12-29" });
    expect(indic.ca.valeur).toBe(1000);
    expect(indic.ca.avant).toBe(500);
    expect(indic.ca.variation).toBe(100);
    expect(jours).toBe(1);
  });

  it("UNE LIGNE SANS DATE MÉTIER EST ÉCARTÉE, jamais repliée sur sa création", () => {
    /* La compter d'office la ferait apparaître dans deux périodes à la
       fois, et les totaux ne s'additionneraient plus. Même règle que
       `dansPeriode` dans resultat.js : deux filtres qui divergent
       donneraient deux chiffres pour le même mois. */
    const h = [V("2026-12-29", 1000), { type: "vente", montant: 7777, details_facture: {} }];
    const { indic } = indicateursSurBornes(h, { debut: "2026-12-29", fin: "2026-12-29" });
    expect(indic.ca.valeur).toBe(1000);
  });

  it("sans fenêtre d'avant, les chiffres sortent sans flèche", () => {
    const h = [V("2026-12-29", 1000)];
    const { indic, jours } = indicateursSurBornes(h, { debut: "", fin: "" });
    expect(indic.ca.valeur).toBe(1000);
    expect(indic.ca.variation).toBeNull();
    expect(jours).toBeNull();
  });
});
