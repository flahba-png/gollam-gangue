/* LA CONVENTION DE TAXE — ET LA DISTINCTION QUI L'A SAUVÉE.

   TRANCHÉ PAR LE PATRON LE 24 DÉCEMBRE 2026 : « le prix doit pas contenir
   la taxe. »

   CE QUE J'AI FAIT DE TRAVERS D'ABORD. J'ai fait passer la comptabilité,
   le rapport mensuel, les statistiques et le reçu de vente par une seule
   fonction qui AJOUTAIT la taxe. Les tests de compta l'ont arrêté net, et
   ils avaient raison :

        UNE VENTE DE 11 800 ENREGISTRÉE, C'EST 11 800 F ENCAISSÉS.
        On n'ajoute pas une taxe à de l'argent déjà reçu : elle est
        dedans, par définition. Le journal serait devenu déséquilibré —
        11 800 au débit de la caisse contre 13 924 au crédit.

   DEUX CHOSES DIFFÉRENTES, QUI NE SE CONTREDISENT PAS :

     · un PRIX (catalogue, ligne de document) suit la convention —
       hors taxe aujourd'hui, donc la taxe s'ajoute ;
     · un MONTANT ENCAISSÉ (vente de l'historique, total d'un document)
       porte la taxe dedans, toujours, et on l'en extrait pour déclarer.

   Un bon de 18 000 sort à 21 240. Ce sont les 21 240 qui sont encaissés,
   puis déclarés comme 18 000 + 3 240. La boucle est juste.

   L'AUTRE LEÇON. taxes.js promettait « pas vingt endroits à reprendre ».
   En basculant, on a trouvé CINQ copies de la règle qui ne lisaient
   jamais le drapeau : compta.js, rapport.js, Stats.jsx et receipt.js
   (deux fois). Ce fichier existe pour que ça ne revienne pas. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  extraireTVA, ajouterTVA, ventilerPrix, TAXE_DANS_LE_PRIX, calculerDocument,
} from "../taxes";

describe("La convention tranchée", () => {
  it("LE PRIX NE CONTIENT PAS LA TAXE", () => {
    expect(TAXE_DANS_LE_PRIX).toBe(false);
  });

  it("UN PRIX : LA TAXE S'AJOUTE", () => {
    /* 10 000 hors taxe à 18 % → le client paie 11 800. */
    expect(ventilerPrix(10000, 18)).toEqual({ ht: 10000, tva: 1800, ttc: 11800 });
    expect(ajouterTVA(10000, 18)).toEqual({ ht: 10000, tva: 1800, ttc: 11800 });
  });

  it("UN MONTANT ENCAISSÉ : LA TAXE S'EXTRAIT, QUOI QU'IL ARRIVE", () => {
    /* 11 800 reçus à 18 % → 10 000 de base, 1 800 de taxe. Cette
       opération NE SUIT PAS le drapeau, et c'est le cœur du sujet : on ne
       peut pas encaisser plus que ce qu'on a encaissé. */
    expect(extraireTVA(11800, 18)).toEqual({ ht: 10000, tva: 1800, ttc: 11800 });
  });

  it("ET LA BOUCLE SE REFERME SANS PERTE", () => {
    /* Le bon ajoute la taxe, la comptabilité la retire : on doit
       retomber sur le prix de départ. Si les deux divergeaient d'un
       franc, le journal ne s'équilibrerait pas. */
    [1, 7, 333, 8496, 12345, 999999].forEach(prix => {
      [5, 18, 19.25].forEach(taux => {
        const vendu = ajouterTVA(prix, taux);
        const declare = extraireTVA(vendu.ttc, taux);
        expect(declare.ht, `${prix} à ${taux}%`).toBe(prix);
        expect(declare.tva).toBe(vendu.tva);
      });
    });
  });

  it("HT + TVA FAIT EXACTEMENT LE TTC, AU FRANC PRÈS", () => {
    /* Arrondir les deux séparément laisse un écart d'un franc qui saute
       aux yeux sur un document imprimé. */
    [1, 7, 333, 8496, 12345, 999999].forEach(m => {
      [5, 18, 19.25].forEach(t => {
        [extraireTVA(m, t), ajouterTVA(m, t)].forEach(v => {
          expect(v.ht + v.tva, `${m} à ${t}%`).toBe(v.ttc);
        });
      });
    });
  });

  it("TAUX À ZÉRO : AUCUNE TAXE, ET LE MONTANT NE BOUGE PAS", () => {
    /* C'est le cas de TOUTES les boutiques du patron aujourd'hui
       (taux_tva = 0, aucune taxe nommée, vérifié sur la sauvegarde du
       23 déc.) : le basculement ne change donc rien chez lui tant qu'il
       n'a pas posé de taux. */
    [0, null, undefined, ""].forEach(t => {
      expect(extraireTVA(12500, t)).toEqual({ ht: 12500, tva: 0, ttc: 12500 });
      expect(ajouterTVA(12500, t)).toEqual({ ht: 12500, tva: 0, ttc: 12500 });
    });
  });

  it("UN MONTANT ABSENT NE CASSE RIEN", () => {
    expect(extraireTVA(null, 18)).toEqual({ ht: 0, tva: 0, ttc: 0 });
    expect(ajouterTVA(undefined, 18).ttc).toBe(0);
  });
});

describe("Le document suit la convention des prix", () => {
  it("IL N'A PLUS SON PROPRE CALCUL", () => {
    /* calculerDocument avait son propre `if (TAXE_DANS_LE_PRIX)` : une
       écriture de plus de la règle, dans le fichier même qui promettait
       le contraire. On retire les commentaires avant de chercher — la
       première version de ce garde s'offusquait de l'explication. */
    const S = readFileSync("src/taxes.js", "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    const corps = S.slice(S.indexOf("export const calculerDocument"));
    expect(corps).not.toMatch(/TAXE_DANS_LE_PRIX/);
    expect(corps).toMatch(/ventilerPrix\(base, taux\)/);
  });

  it("ET IL AJOUTE BIEN LA TAXE AU TOTAL", () => {
    const d = calculerDocument({
      lignes: [{ qte: 2, pu: 5000 }],
      taxe: { type: "tva", taux: 18 },
    });
    expect(d.sousTotal).toBe(10000);
    expect(d.ht).toBe(10000);
    expect(d.taxe).toBe(1800);
    expect(d.ttc).toBe(11800);
  });

  it("LA REMISE SE RETIRE AVANT LA TAXE", () => {
    /* On taxe ce qui est RÉELLEMENT dû. Taxer avant la remise ferait
       payer au client une taxe sur un montant qu'il ne paie pas. */
    const d = calculerDocument({
      lignes: [{ qte: 1, pu: 18000 }], remise: 3000,
      taxe: { type: "tva", taux: 18 },
    });
    expect(d.ht).toBe(15000);
    expect(d.taxe).toBe(2700);
    expect(d.ttc).toBe(17700);
  });
});

/* ── PLUS AUCUNE COPIE DE LA RÈGLE ──────────────────────────────── */
describe.each([
  ["La comptabilité", "src/compta.js"],
  ["Le rapport mensuel", "src/rapport.js"],
  ["Le reçu de vente", "src/receipt.js"],
  ["Les statistiques", "src/components/Stats.jsx"],
])("%s", (_nom, chemin) => {
  /* SANS LES COMMENTAIRES. Troisième fois ce mois-ci qu'un de mes gardes
     s'offusque de l'explication qu'il devrait protéger : la note posée en
     tête de compta.js NOMME `ventilerPrix` pour dire qu'il ne faut pas
     s'en servir ici. Un garde qui lit les commentaires punit le fait
     d'expliquer. */
  const S = readFileSync(chemin, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

  it("ne recalcule plus la taxe dans son coin", () => {
    /* `/ (1 + taux / 100)` est la signature de l'extraction. Un seul
       fichier a le droit de la porter : taxes.js. */
    expect(S).not.toMatch(/\/\s*\(1\s*\+\s*\w+\s*\/\s*100\)/);
  });

  it("et passe par extraireTVA — pas par la convention des prix", () => {
    /* Ces quatre-là traitent de l'ARGENT REÇU. S'ils suivaient le
       drapeau, basculer la convention déséquilibrerait le journal. */
    expect(S).toMatch(/import \{ extraireTVA \} from "\.{1,2}\/taxes"/);
    expect(S).toMatch(/extraireTVA\(/);
    expect(S).not.toMatch(/ventilerPrix|ajouterTVA|TAXE_DANS_LE_PRIX/);
  });
});
