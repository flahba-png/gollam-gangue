/* LES TAXES.

   Ce calcul imprime des chiffres qu'un client lit et qu'un contrôleur peut
   vérifier. Les pièges :

   1. HT + TAXE DOIT FAIRE EXACTEMENT LE TTC. Arrondir les deux séparément
      laisse un écart d'un franc, qui saute aux yeux sur un papier.
   2. LE VIEUX `taux_tva` NE DOIT PAS GAGNER contre une taxe nommée. Sinon
      créer une taxe ne change rien et l'écran a l'air cassé.
   3. UNE « REMISE » NOMMÉE SE RETIRE, elle ne s'ajoute pas.
   4. ON N'IMPRIME PAS TROIS FOIS LE MÊME NOMBRE. */
import { describe, it, expect } from "vitest";
import {
  taxeApplicable, calculerDocument, lignesTotaux, estIndisponible, TAXE_DANS_LE_PRIX,
} from "../taxes";

const TVA18 = { id: "t1", code: "TVA18", libelle: "TVA 18 %", type: "tva", taux: 18, par_defaut: true, actif: true };
const TVA9 = { id: "t2", code: "TVA9", libelle: "TVA réduite", type: "tva", taux: 9, par_defaut: false, actif: true };
const EXO = { id: "t3", code: "EXO", libelle: "Exonéré", type: "tva", taux: 0, par_defaut: false, actif: true };
const FIDELITE = { id: "t4", code: "FID", libelle: "Remise fidélité", type: "remise", taux: 5, actif: true };

const LIGNES = [{ qte: 2, pu: 5000 }, { qte: 1, pu: 8000 }];   // 18 000

describe("Quelle taxe s'applique", () => {
  it("celle choisie sur le document gagne", () => {
    expect(taxeApplicable([TVA18, TVA9], "t2").id).toBe("t2");
  });

  it("sinon la taxe par défaut de la boutique", () => {
    expect(taxeApplicable([TVA18, TVA9], null).id).toBe("t1");
  });

  it("LE VIEUX TAUX NE GAGNE PAS CONTRE UNE TAXE NOMMÉE", () => {
    /* Le piège : si l'ancien réglage passait devant, créer une taxe ne
       changerait rien et le patron croirait l'écran cassé. */
    const t = taxeApplicable([TVA9], null, { taux_tva: 18 });
    expect(t.taux).toBe(9);
  });

  it("mais il sert encore quand aucune taxe n'existe", () => {
    const t = taxeApplicable([], null, { taux_tva: 18 });
    expect(t.taux).toBe(18);
    expect(t.herite).toBe(true);
  });

  it("une taxe éteinte ne s'applique pas", () => {
    const eteinte = { ...TVA18, actif: false };
    expect(taxeApplicable([eteinte], null, {})).toBeNull();
  });

  it("et sans rien du tout, aucune taxe — pas une erreur", () => {
    expect(taxeApplicable([], null, {})).toBeNull();
    expect(taxeApplicable(null, null, null)).toBeNull();
  });
});

describe("Le calcul d'un document", () => {
  it("sans taxe, le total est la somme des lignes", () => {
    const c = calculerDocument({ lignes: LIGNES });
    expect(c.sousTotal).toBe(18000);
    expect(c.ttc).toBe(18000);
    expect(c.taxe).toBe(0);
  });

  it("LA TAXE N'EST PAS DANS LE PRIX : elle s'y ajoute", () => {
    /* DÉCISION DU PATRON, 24 DÉCEMBRE 2026 : « le prix doit pas contenir
       la taxe. »

       Ce test affirmait l'inverse depuis le 22 décembre, et il avait
       raison ce jour-là : on venait d'unifier deux conventions opposées
       sur le TTC. Le patron a tranché autrement. C'est son commerce et sa
       déclaration.

       18 000 HT à 18 % → le client paie 21 240. Sous l'ancienne
       convention il payait 18 000, dont 2 746 de taxe. */
    expect(TAXE_DANS_LE_PRIX).toBe(false);
    const c = calculerDocument({ lignes: LIGNES, taxe: TVA18 });
    expect(c.ht).toBe(18000);
    expect(c.taxe).toBe(3240);
    expect(c.ttc).toBe(21240);
  });

  it("HT + TAXE FAIT EXACTEMENT LE TTC, AU FRANC PRÈS", () => {
    /* On essaie des montants qui tombent mal exprès : un écart d'un franc
       sur un document imprimé fait douter de tout le reste. */
    [1, 7, 333, 9999, 12345, 777777].forEach(montant => {
      [9, 18, 20].forEach(taux => {
        const c = calculerDocument({ lignes: [{ qte: 1, pu: montant }], taxe: { ...TVA18, taux } });
        expect(c.ht + c.taxe).toBe(c.ttc);
      });
    });
  });

  it("la remise se retire avant la taxe", () => {
    /* L'ORDRE COMPTE, et il ne change pas avec la convention : on taxe ce
       qui est RÉELLEMENT dû, pas le prix d'avant remise. 18 000 − 3 000
       = 15 000, puis 18 % par-dessus = 17 700. Taxer avant la remise
       ferait payer au client une taxe sur un montant qu'il ne paie
       pas. */
    const c = calculerDocument({ lignes: LIGNES, remise: 3000, taxe: TVA18 });
    expect(c.remise).toBe(3000);
    expect(c.ht).toBe(15000);
    expect(c.taxe).toBe(2700);
    expect(c.ttc).toBe(17700);
  });

  it("une remise plus grande que le total est bornée", () => {
    const c = calculerDocument({ lignes: LIGNES, remise: 99999 });
    expect(c.remise).toBe(18000);
    expect(c.ttc).toBe(0);
  });

  it("UNE « REMISE » NOMMÉE SE RETIRE, elle ne s'ajoute pas", () => {
    const c = calculerDocument({ lignes: LIGNES, taxe: FIDELITE });
    expect(c.rabais).toBe(900);          // 5 % de 18 000
    expect(c.ttc).toBe(17100);
    expect(c.taxe).toBe(0);
  });

  it("un taux à zéro (exonéré) ne crée aucune ligne de taxe", () => {
    const c = calculerDocument({ lignes: LIGNES, taxe: EXO });
    expect(c.taxe).toBe(0);
    expect(c.ttc).toBe(18000);
  });

  it("un document vide ne casse rien", () => {
    const c = calculerDocument({ lignes: [], taxe: TVA18 });
    expect(c.ttc).toBe(0);
    expect(c.ht).toBe(0);
  });
});

describe("Ce qu'on imprime sous le total", () => {
  it("ON N'ÉCRIT PAS TROIS FOIS LE MÊME NOMBRE", () => {
    /* Règle déjà posée pour les bons de vente, après la photo d'un bon
       montrant « Sous-total 8 496 · Total HT 8 496 · TOTAL 8 496 ». */
    const l = lignesTotaux(calculerDocument({ lignes: LIGNES }));
    expect(l.length).toBe(1);
    expect(l[0].libelle).toBe("TOTAL");
  });

  it("avec une taxe, on détaille HT puis la taxe", () => {
    const l = lignesTotaux(calculerDocument({ lignes: LIGNES, taxe: TVA18 }));
    expect(l.map(x => x.libelle)).toContain("Total HT");
    expect(l.some(x => /TVA 18 %.*18 %/.test(x.libelle))).toBe(true);
    expect(l[l.length - 1].libelle).toBe("TOTAL TTC");
  });

  it("et la remise apparaît en négatif, avec son sous-total", () => {
    const l = lignesTotaux(calculerDocument({ lignes: LIGNES, remise: 2000 }));
    expect(l[0].libelle).toBe("Sous-total");
    expect(l.find(x => x.libelle === "Remise").valeur).toBe(-2000);
  });

  it("la somme imprimée est cohérente", () => {
    const c = calculerDocument({ lignes: LIGNES, remise: 2000, taxe: TVA18 });
    const l = lignesTotaux(c);
    expect(l[l.length - 1].valeur).toBe(c.ttc);
  });
});

describe("La base pas encore migrée", () => {
  it("est reconnue", () => {
    expect(estIndisponible({ code: "42P01", message: 'relation "taxes" does not exist' })).toBe(true);
    expect(estIndisponible({ message: "network" })).toBe(false);
  });
});
