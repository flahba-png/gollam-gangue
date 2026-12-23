/* LES QUATRE COLONNES QUI MANQUAIENT À L'IMPORT.

   Le patron, le 23 déc. 2026 : « en important un fichier, j'ai vu qu'on
   n'a pas nombre de quantités par carton ». En vérifiant, il en manquait
   QUATRE — et la plus grave n'était pas celle qu'il avait vue.

   FRAIS_UNITAIRE EST LA PLUS GRAVE. Le prix plancher calcule
   `prix_achat + frais_unitaire` : c'est le transport. Un commerçant qui
   importait 3 000 articles depuis Excel avait TOUS ses frais à zéro —
   donc le blocage des ventes à perte, posé le matin même, ne protégeait
   rien chez lui, EN LUI FAISANT CROIRE LE CONTRAIRE. C'est le même
   défaut que le bon de vente sans contrôle de prix : une protection qui
   ne couvre qu'une partie du chemin est pire qu'une absence de
   protection. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const S = readFileSync("src/components/ImportStock.jsx", "utf8");

describe("Les colonnes reconnues", () => {
  it("LES QUATRE SONT PROPOSÉES AU MAPPAGE", () => {
    ["unites_par_carton", "frais_unitaire", "seuil_alerte", "compatibilite"]
      .forEach(c => expect(S, c).toMatch(new RegExp(`id: "${c}"`)));
  });

  it("ET ELLES SE RECONNAISSENT SOUS LES MOTS DU TERRAIN", () => {
    /* Un commerçant n'écrit pas « unites_par_carton » dans son fichier.
       Il écrit « carton », « colis », « conditionnement » — et pour le
       transport « frais », « fret », « douane », « approche ». */
    ["carton", "colis", "conditionnement"].forEach(m => expect(S, m).toContain(`"${m}"`));
    ["frais", "transport", "fret", "douane"].forEach(m => expect(S, m).toContain(`"${m}"`));
  });
});

describe("Ce que l'import écrit", () => {
  it("LES QUATRE PARTENT VRAIMENT EN BASE", () => {
    /* Une colonne proposée mais jamais enregistrée serait le pire des
       deux mondes : le commerçant la mappe, se croit couvert, et rien
       n'arrive. */
    expect(S).toMatch(/unites_par_carton: p\.unites_par_carton/);
    expect(S).toMatch(/frais_unitaire: p\.frais_unitaire/);
    expect(S).toMatch(/seuil_alerte: p\.seuil_alerte/);
    expect(S).toMatch(/compatibilite: p\.compatibilite/);
  });

  it("UN CARTON NE CONTIENT JAMAIS ZÉRO PIÈCE", () => {
    /* Une colonne vide ou un 0 saisi par erreur donnerait une division
       par zéro à la vente au carton. On retombe sur 1 — c'est-à-dire
       « pas de carton », le comportement d'avant. */
    expect(S).toMatch(/Math\.max\(1, toNum\(r\[mapping\.unites_par_carton\]\) \|\| 1\)/);
  });

  it("UN SEUIL D'ALERTE À ZÉRO RESTE À ZÉRO", () => {
    /* « Ne m'alerte jamais » est un choix légitime, que `|| 2`
       écraserait silencieusement. */
    expect(S).toMatch(/toNum\(r\[mapping\.seuil_alerte\]\) \?\? 2/);
    expect(S).not.toMatch(/toNum\(r\[mapping\.seuil_alerte\]\) \|\| 2/);
  });
});

describe("La mise à jour d'un article existant", () => {
  it("NE REMET PAS À ZÉRO CE QUI N'EST PAS DANS LE FICHIER", () => {
    /* Sans ce garde, réimporter un fichier sans colonne « frais »
       effacerait les frais déjà saisis à la main — et le prix plancher
       de tout le stock deviendrait faux d'un coup. */
    ["unites_par_carton", "frais_unitaire", "seuil_alerte", "compatibilite"]
      .forEach(c => expect(S, c).toMatch(new RegExp(`if \\(mapping\\.${c} != null\\) patch\\.${c}`)));
  });
});

describe("Une base pas encore migrée ne fait pas perdre l'import", () => {
  it("IL RÉESSAIE SANS LES COLONNES OPTIONNELLES", () => {
    /* Un import qui échoue en bloc ferait reperdre 3 000 lignes pour une
       colonne facultative. Même prudence que pour les tarifs gros. */
    expect(S).toMatch(/const avecExtras = /);
    expect(S).toMatch(/const allege = \(row\) => sansExtras\(sansGros\(row\)\)/);
    expect(S).toMatch(/estIndisponible\(error\) && \(avecGros \|\| avecExtras\)/);
    expect(S).toMatch(/\.insert\(lot\.map\(allege\)\)/);
    expect(S).toMatch(/\.update\(allege\(patch\)\)/);
  });
});
