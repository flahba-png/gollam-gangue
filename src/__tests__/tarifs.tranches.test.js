/* LES TRANCHES DE PRIX — LA PIÈCE OÙ UNE ERREUR COÛTE DE L'ARGENT RÉEL.

   Le 21 déc. 2026, en comparant Gollam à un logiciel concurrent, le patron
   a relevé qu'eux règlent leurs tranches de prix UNE FOIS et les appliquent
   à tout le stock, alors que chez nous les paliers se règlent article par
   article — 2 700 fois sur sa boutique de référence.

   Une tranche porte donc un seuil et une remise EN POURCENT, pas un prix en
   francs : le prix du gros n'est pas le même pour un pneu et pour un bidon.

   Trois choses sont verrouillées ici, et chacune protège de l'argent :
     - un prix saisi à la main n'est JAMAIS écrasé par une tranche ;
     - l'arrondi va vers le haut (la remise entame déjà la marge) ;
     - le pas est de 5 F, pas 25, sinon la remise disparaît sur les articles
       bon marché et on ment au client devant le comptoir. */
import { describe, it, expect } from "vitest";
import { tarifsEffectifs, arrondirPrix, palierAuto, prixApplique, PAS_ARRONDI } from "../tarifs";

const TRANCHE = {
  id: "t1", nom: "Gros standard", actif: true, par_defaut: true,
  seuil_demi_gros: 5, pct_demi_gros: 7,
  seuil_gros: 20, pct_gros: 15,
};

const NU = { id: "p1", nom: "Bidon", prix_vente: 1750 };

describe("Arrondi", () => {
  it("le pas est de 5 francs", () => {
    expect(PAS_ARRONDI).toBe(5);
  });

  it("TOUJOURS VERS LE HAUT : la remise entame déjà la marge", () => {
    expect(arrondirPrix(1627.5)).toBe(1630);
    expect(arrondirPrix(1626)).toBe(1630);
    expect(arrondirPrix(1625)).toBe(1625); // déjà juste : on ne monte pas pour rien
  });

  it("jamais de prix négatif", () => {
    expect(arrondirPrix(-50)).toBe(0);
    expect(arrondirPrix(null)).toBe(0);
  });
});

describe("Une tranche complète un article qui n'a rien", () => {
  it("l'exemple du patron : 1 750 F moins 7 % donne 1 630 F", () => {
    const r = tarifsEffectifs(NU, [TRANCHE]);
    expect(r.prix_demi_gros).toBe(1630);
    expect(r.seuil_demi_gros).toBe(5);
  });

  it("et le gros à 15 %", () => {
    const r = tarifsEffectifs(NU, [TRANCHE]);
    // 1750 × 0,85 = 1487,50 → 1490
    expect(r.prix_gros).toBe(1490);
    expect(r.seuil_gros).toBe(20);
  });

  it("LA REMISE RESTE RÉELLE SUR UN ARTICLE BON MARCHÉ", () => {
    /* C'est la raison du pas de 5. Un article à 200 F moins 7 % = 186 F.
       Arrondi à 25, il remonterait à 200 F : remise nulle, client trompé. */
    const r = tarifsEffectifs({ id: "p2", nom: "Sachet", prix_vente: 200 }, [TRANCHE]);
    expect(r.prix_demi_gros).toBe(190);
    expect(r.prix_demi_gros).toBeLessThan(200);
  });
});

describe("UN PRIX SAISI À LA MAIN N'EST JAMAIS ÉCRASÉ", () => {
  it("l'article qui a ses deux prix est rendu tel quel", () => {
    const sien = { ...NU, prix_demi_gros: 1500, prix_gros: 1200, seuil_demi_gros: 3, seuil_gros: 10 };
    const r = tarifsEffectifs(sien, [TRANCHE]);
    expect(r.prix_demi_gros).toBe(1500);
    expect(r.prix_gros).toBe(1200);
    expect(r.seuil_demi_gros).toBe(3);
  });

  it("l'article qui n'a QUE le gros garde son gros et reçoit le demi-gros", () => {
    const moitie = { ...NU, prix_gros: 1200, seuil_gros: 10 };
    const r = tarifsEffectifs(moitie, [TRANCHE]);
    expect(r.prix_gros).toBe(1200);      // le sien, intact
    expect(r.seuil_gros).toBe(10);       // son seuil aussi
    expect(r.prix_demi_gros).toBe(1630); // complété par la tranche
  });
});

describe("Quelle tranche s'applique", () => {
  const AUTRE = { ...TRANCHE, id: "t2", nom: "Petit gros", par_defaut: false,
    seuil_demi_gros: 3, pct_demi_gros: 2, seuil_gros: 0, pct_gros: 0 };

  it("celle que l'article désigne passe avant celle par défaut", () => {
    const r = tarifsEffectifs({ ...NU, tranche_id: "t2" }, [TRANCHE, AUTRE]);
    // 1750 × 0,98 = 1715 → déjà multiple de 5
    expect(r.prix_demi_gros).toBe(1715);
    expect(r.seuil_demi_gros).toBe(3);
  });

  it("sans tranche désignée, celle par défaut s'applique", () => {
    const r = tarifsEffectifs(NU, [TRANCHE, AUTRE]);
    expect(r.prix_demi_gros).toBe(1630);
  });

  it("une tranche éteinte ne s'applique pas", () => {
    const r = tarifsEffectifs(NU, [{ ...TRANCHE, actif: false }]);
    expect(r.prix_demi_gros).toBeUndefined();
  });

  it("sans aucune tranche, rien ne change", () => {
    expect(tarifsEffectifs(NU, [])).toEqual(NU);
    expect(tarifsEffectifs(NU)).toEqual(NU);
  });

  it("un article sans prix de vente ne reçoit rien", () => {
    const r = tarifsEffectifs({ id: "p3", nom: "Sans prix", prix_vente: 0 }, [TRANCHE]);
    expect(r.prix_demi_gros).toBeUndefined();
  });
});

describe("La vente applique bien le palier venu de la tranche", () => {
  it("5 pièces déclenchent le demi-gros", () => {
    const r = tarifsEffectifs(NU, [TRANCHE]);
    expect(palierAuto(r, 5)).toBe("demi_gros");
    expect(prixApplique(r, 5).pu).toBe(1630);
  });

  it("20 pièces déclenchent le gros", () => {
    const r = tarifsEffectifs(NU, [TRANCHE]);
    expect(palierAuto(r, 20)).toBe("gros");
    expect(prixApplique(r, 20).pu).toBe(1490);
  });

  it("4 pièces restent au détail", () => {
    const r = tarifsEffectifs(NU, [TRANCHE]);
    expect(palierAuto(r, 4)).toBe("detail");
    expect(prixApplique(r, 4).pu).toBe(1750);
  });

  it("LE PRIX DE GROS NE DÉPASSE JAMAIS LE PRIX DE DÉTAIL", () => {
    const r = tarifsEffectifs(NU, [TRANCHE]);
    expect(r.prix_gros).toBeLessThan(r.prix_demi_gros);
    expect(r.prix_demi_gros).toBeLessThan(NU.prix_vente);
  });
});
