import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import { aReassortir, basMaisDormant, compterReassort, estBas, estDormant, seuilDe, SEUIL_DORMANT } from "../reassort";

/* « À racheter : 611 » sur l'écran du patron, le 10 déc. 2026.

   Un compteur qui annonce 611 choses à faire n'annonce plus rien : l'œil
   l'efface. Il comptait tout article au plus bas, y compris ceux que la
   boutique ne vend plus et ceux d'un catalogue importé dont le stock n'a
   jamais été renseigné. */

const JOUR = "2026-12-10";
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(`${JOUR}T12:00:00`)); });
afterEach(() => { vi.useRealTimers(); });

const ilYA = (jours) => {
  const d = new Date(`${JOUR}T12:00:00`);
  d.setDate(d.getDate() - jours);
  return d.toISOString().slice(0, 10);
};
const prod = (o = {}) => ({ stock: 0, dernier_mouvement: ilYA(1), ...o });

describe("le seuil d'alerte", () => {
  it("celui du commerçant l'emporte", () => {
    expect(seuilDe({ seuil_alerte: 10 })).toBe(10);
  });
  it("sans réglage, l'app prend 2", () => {
    expect(seuilDe({})).toBe(2);
  });
  it("un seuil à zéro est un vrai choix, pas une absence", () => {
    // ?? et non || : sinon « alerte seulement à zéro » devenait « alerte à 2 ».
    expect(seuilDe({ seuil_alerte: 0 })).toBe(0);
    expect(estBas({ stock: 1, seuil_alerte: 0 })).toBe(false);
    expect(estBas({ stock: 0, seuil_alerte: 0 })).toBe(true);
  });
});

describe("ce qu'il faut vraiment aller racheter", () => {
  it("ça se vend et il n'en reste plus → à racheter", () => {
    expect(aReassortir(prod({ stock: 0, dernier_mouvement: ilYA(2) }))).toBe(true);
  });

  it("ça se vend et il en reste très peu → à racheter", () => {
    expect(aReassortir(prod({ stock: 2, dernier_mouvement: ilYA(10) }))).toBe(true);
  });

  it("le stock est plein → rien à faire", () => {
    expect(aReassortir(prod({ stock: 50, dernier_mouvement: ilYA(1) }))).toBe(false);
  });

  it("à zéro mais plus rien ne bouge depuis des mois → PAS une urgence", () => {
    // C'est le cœur du correctif : une référence qu'on ne tient plus
    // n'est pas un réassort, c'est une décision à prendre.
    expect(aReassortir(prod({ stock: 0, dernier_mouvement: ilYA(120) }))).toBe(false);
    expect(basMaisDormant(prod({ stock: 0, dernier_mouvement: ilYA(120) }))).toBe(true);
  });

  it("la frontière du sommeil est nette", () => {
    expect(estDormant(prod({ dernier_mouvement: ilYA(SEUIL_DORMANT - 1) }))).toBe(false);
    expect(estDormant(prod({ dernier_mouvement: ilYA(SEUIL_DORMANT) }))).toBe(true);
  });

  it("date inconnue → on le garde dans la liste", () => {
    // Mieux vaut une liste trop longue qu'un réassort oublié.
    expect(aReassortir({ stock: 0 })).toBe(true);
    expect(aReassortir({ stock: 0, dernier_mouvement: null })).toBe(true);
  });
});

describe("le compteur de la pastille", () => {
  it("ne retient que ce qui se vend encore", () => {
    const catalogue = [
      prod({ stock: 0, dernier_mouvement: ilYA(3) }),    // oui
      prod({ stock: 1, dernier_mouvement: ilYA(30) }),   // oui
      prod({ stock: 0, dernier_mouvement: ilYA(200) }),  // dort
      prod({ stock: 0, dernier_mouvement: ilYA(90) }),   // dort
      prod({ stock: 80, dernier_mouvement: ilYA(1) }),   // plein
    ];
    expect(compterReassort(catalogue)).toBe(2);
    // Avant le correctif, ce même catalogue en annonçait 4.
    expect(catalogue.filter(estBas).length).toBe(4);
  });

  it("supporte une liste vide ou absente", () => {
    expect(compterReassort([])).toBe(0);
    expect(compterReassort(null)).toBe(0);
  });
});

describe("la pastille et l'écran disent la même chose", () => {
  /* La règle était écrite deux fois à l'identique : une pour la pastille,
     une pour l'écran. Deux copies finissent par diverger, et la pastille
     annonce alors un chiffre que l'écran ne montre pas. */
  const app = fs.readFileSync("src/App.jsx", "utf8");
  const fourn = fs.readFileSync("src/components/Fournisseurs.jsx", "utf8");

  it("la pastille passe par la règle partagée", () => {
    expect(app).toContain("badge: compterReassort(produits)");
  });

  it("l'écran aussi", () => {
    expect(fourn).toContain("produits.filter(aReassortir)");
  });

  it("plus personne ne recopie la règle dans son coin", () => {
    for (const [nom, src] of [["App.jsx", app], ["Fournisseurs.jsx", fourn]]) {
      expect(src, `${nom} recopie la règle au lieu de l'importer`)
        .not.toMatch(/\(p\.stock \|\| 0\) <= \(p\.seuil_alerte/);
    }
  });

  it("le seuil de sommeil n'existe qu'à un seul endroit", () => {
    const stock = fs.readFileSync("src/components/Stock.jsx", "utf8");
    expect(stock, "Stock.jsx redéfinit sa propre valeur").not.toMatch(/const SEUIL_DORMANT\s*=/);
    expect(stock).toContain('import { SEUIL_DORMANT } from "../reassort"');
  });
});
