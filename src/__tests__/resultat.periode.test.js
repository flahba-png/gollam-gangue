/* LE RAPPORT QUI RÉPOND À « JE GAGNE, ALORS OÙ EST L'ARGENT ? »

   Le patron a demandé un rapport financier le 25 décembre 2026. Il en
   avait déjà un et ne le trouvait pas : bénéfice, marge, journal
   SYSCOHADA. Ce qui manquait, c'est que le bénéfice et la caisse ne sont
   pas le même nombre, et que rien ne le disait.

   CES TESTS GARDENT SURTOUT DEUX CHOSES :

   · QU'ON NE COMPTE PAS DEUX FOIS. Un versement sur un crédit ancien fait
     entrer de l'argent pour une marchandise partie il y a des semaines,
     dont le bénéfice est déjà compté. L'ajouter au chiffre d'affaires
     gonflerait le mois d'une vente qui n'a pas eu lieu.

   · QU'UNE VENTE À CRÉDIT COMPTE EN ENTIER AU CHIFFRE D'AFFAIRES, mais
     seulement pour son avance à la caisse. C'est exactement l'écart que
     le patron cherche à comprendre. */
import { describe, it, expect } from "vitest";
import { bornesDe, dansPeriode, resultatPeriode } from "../resultat";

/* 15 mars 2026, pour que « le mois dernier » soit février — un mois court,
   qui casse les calculs faits à coups de « moins 30 jours ». */
const LE_15_MARS = new Date(2026, 2, 15, 10, 0, 0).getTime();

const vente = (date, montant, benefice) => ({
  type: "vente", date_iso: date, montant, benefice_etabli: benefice,
  details_facture: { type: "Vente Comptant" },
});

const credit = (date, total, avance, benefice) => ({
  type: "vente", date_iso: date, montant: avance, benefice_etabli: benefice,
  details_facture: { type: "Vente à Crédit", total },
});

const versement = (date, montant) => ({
  type: "vente", date_iso: date, montant, benefice_etabli: 0,
  details_facture: { type: "Remboursement Partiel" },
});

const depense = (date, montant) => ({ type: "depense", date_iso: date, montant });

describe("les bornes d'une période", () => {
  it("« ce mois » part du 1er, pas d'il y a 30 jours", () => {
    expect(bornesDe("mois", LE_15_MARS)).toEqual({ debut: "2026-03-01", fin: "2026-03-15" });
  });

  it("« le mois dernier » TIENT COMPTE DE FÉVRIER", () => {
    /* Un calcul à coups de « moins un mois » sur le 31 donnerait le 3
       mars. Ici on prend le dernier jour réel du mois précédent. */
    expect(bornesDe("moisDernier", LE_15_MARS)).toEqual({ debut: "2026-02-01", fin: "2026-02-28" });
  });

  it("« 30 derniers jours » et « ce mois » ne sont pas la même chose", () => {
    const a = bornesDe("mois30", LE_15_MARS);
    const b = bornesDe("mois", LE_15_MARS);
    expect(a.debut).toBe("2026-02-14");
    expect(b.debut).toBe("2026-03-01");
  });

  it("« depuis le début » n'a pas de borne", () => {
    expect(bornesDe("tout", LE_15_MARS)).toEqual({ debut: "", fin: "" });
  });

  it("une opération sans date métier n'entre dans AUCUNE période", () => {
    /* Sinon elle apparaîtrait dans « ce mois » comme dans « le mois
       dernier », et les totaux ne s'additionneraient plus. */
    expect(dansPeriode({ date_iso: "" }, bornesDe("mois", LE_15_MARS))).toBe(false);
    expect(dansPeriode({}, bornesDe("tout", LE_15_MARS))).toBe(false);
  });
});

describe("ce que j'ai gagné", () => {
  it("bénéfice = marge − dépenses", () => {
    const r = resultatPeriode([
      vente("2026-03-02", 10000, 4000),
      vente("2026-03-10", 5000, 2000),
      depense("2026-03-11", 1500),
    ], "mois", LE_15_MARS);
    expect(r.marge).toBe(6000);
    expect(r.depenses).toBe(1500);
    expect(r.benefice).toBe(4500);
    expect(r.ca).toBe(15000);
  });

  it("un retour retire du chiffre d'affaires ET de la caisse", () => {
    const r = resultatPeriode([
      vente("2026-03-02", 10000, 4000),
      { type: "retour", date_iso: "2026-03-03", montant: 2000, benefice_etabli: -800 },
    ], "mois", LE_15_MARS);
    expect(r.ca).toBe(8000);
    expect(r.encaisse).toBe(8000);
    expect(r.marge).toBe(3200);
  });
});

describe("où est passé l'argent", () => {
  it("UNE VENTE À CRÉDIT COMPTE EN ENTIER AU CA, MAIS SEULEMENT SON AVANCE À LA CAISSE", () => {
    /* C'est exactement l'écart que le patron cherche à comprendre. */
    const r = resultatPeriode([credit("2026-03-05", 20000, 5000, 7000)], "mois", LE_15_MARS);
    expect(r.ca).toBe(20000);
    expect(r.encaisse).toBe(5000);
    expect(r.creditAccorde).toBe(15000);
    expect(r.benefice).toBe(7000);
    expect(r.net).toBe(5000);
    expect(r.ecart).toBe(2000);
  });

  it("UN VERSEMENT SUR CRÉDIT ENTRE EN CAISSE SANS GONFLER LE CHIFFRE D'AFFAIRES", () => {
    /* La marchandise est partie il y a des semaines et son bénéfice est
       déjà compté. Le compter ici le compterait deux fois. */
    const r = resultatPeriode([versement("2026-03-06", 8000)], "mois", LE_15_MARS);
    expect(r.ca).toBe(0);
    expect(r.marge).toBe(0);
    expect(r.ventes).toBe(0);
    expect(r.encaisse).toBe(8000);
    expect(r.versementsRecus).toBe(8000);
  });

  it("l'argent net, c'est ce qui est entré moins ce qui est sorti", () => {
    const r = resultatPeriode([
      vente("2026-03-02", 10000, 4000),
      depense("2026-03-03", 2500),
    ], "mois", LE_15_MARS);
    expect(r.encaisse).toBe(10000);
    expect(r.sorti).toBe(2500);
    expect(r.net).toBe(7500);
  });
});

describe("la période est vraiment respectée", () => {
  it("LE MOIS DERNIER NE VOIT PAS CE MOIS-CI, ET L'INVERSE", () => {
    const h = [
      vente("2026-02-20", 7000, 3000),
      vente("2026-03-02", 10000, 4000),
    ];
    expect(resultatPeriode(h, "moisDernier", LE_15_MARS).ca).toBe(7000);
    expect(resultatPeriode(h, "mois", LE_15_MARS).ca).toBe(10000);
    expect(resultatPeriode(h, "tout", LE_15_MARS).ca).toBe(17000);
  });

  it("les opérations sans date sont comptées à part, pas noyées", () => {
    /* Le patron doit savoir qu'un morceau de son activité n'est dans
       aucun total : un rapport qui cache ce qu'il ignore est pire qu'un
       rapport incomplet. */
    const r = resultatPeriode([
      vente("2026-03-02", 10000, 4000),
      { type: "vente", montant: 9999, benefice_etabli: 500 },
    ], "mois", LE_15_MARS);
    expect(r.ca).toBe(10000);
    expect(r.sansDate).toBe(1);
  });
});
