/* VENDRE CE QU'ON N'A PAS — 24 décembre 2026.

   Le patron, après son essai : « j'ai choisi un article en rupture et
   ça a passé. »

   Il avait raison, et le trou était entier : un bon de vente ne
   regardait le stock À AUCUN MOMENT — ni à la création, ni à
   l'encaissement. Seul le bon de livraison en sort, donc seul lui
   refusait. Le catalogue affiche « rupture » en rouge, mais
   L'AFFICHAGE N'EST PAS UN GARDE.

   Deuxième fois ce mois-ci qu'un contrôle existait à la vente et
   manquait aux documents : le prix plancher le 23. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { lignesEnRupture } from "../operations";

const S = readFileSync("src/components/Documents.jsx", "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

const P = [
  { id: "a", nom: "Amortisseur NEO125", stock: 0 },
  { id: "b", nom: "Cylindre HJ150", stock: 4 },
  { id: "c", nom: "Phare TVS180", stock: 10 },
];

describe("Ce qui manque en stock", () => {
  it("UN ARTICLE À ZÉRO EST SIGNALÉ", () => {
    const r = lignesEnRupture([{ produitId: "a", nom: "Amortisseur NEO125", qte: 1 }], P);
    expect(r).toEqual([{ nom: "Amortisseur NEO125", demande: 1, dispo: 0 }]);
  });

  it("ce qui tient dans le stock ne dit rien", () => {
    expect(lignesEnRupture([{ produitId: "c", nom: "Phare TVS180", qte: 10 }], P)).toEqual([]);
  });

  it("ON CUMULE LES LIGNES DU MÊME ARTICLE", () => {
    /* Deux lignes du même produit — ça arrive quand on ajoute
       « transport » entre les deux — doivent se compter ensemble,
       sinon 3 + 3 passent sur un stock de 4. */
    const r = lignesEnRupture([
      { produitId: "b", nom: "Cylindre HJ150", qte: 3 },
      { produitId: "b", nom: "Cylindre HJ150", qte: 3 },
    ], P);
    expect(r).toEqual([{ nom: "Cylindre HJ150", demande: 6, dispo: 4 }]);
  });

  it("UNE LIGNE LIBRE N'EST JAMAIS EN RUPTURE", () => {
    /* « transport », « main d'œuvre » ne tiennent aucun stock : les
       refuser bloquerait des ventes parfaitement normales. */
    expect(lignesEnRupture([{ nom: "transport", qte: 99 }], P)).toEqual([]);
  });

  it("on retrouve l'article par son nom quand l'identifiant manque", () => {
    /* Les documents d'avant le 18 déc. 2026 ne portent que le nom. */
    expect(lignesEnRupture([{ nom: "Amortisseur NEO125", qte: 2 }], P))
      .toEqual([{ nom: "Amortisseur NEO125", demande: 2, dispo: 0 }]);
  });

  it("une quantité nulle ou absente ne compte pas", () => {
    expect(lignesEnRupture([{ produitId: "a", qte: 0 }, { produitId: "a" }], P)).toEqual([]);
  });

  it("elle ne tombe pas sur une liste vide ou absente", () => {
    expect(lignesEnRupture()).toEqual([]);
    expect(lignesEnRupture([], [])).toEqual([]);
  });
});

describe("L'écran s'arrête et demande", () => {
  it("LE CONTRÔLE EST AVANT L'ÉCRITURE", () => {
    const avant = S.slice(0, S.indexOf("const numero = await prochainNumero(type)"));
    expect(avant).toMatch(/lignesEnRupture\(lignes, produits\)/);
  });

  it("LE DRAPEAU NE PEUT PAS ÊTRE AVALÉ PAR UN ÉVÉNEMENT DE CLIC", () => {
    /* MA FAUTE, trouvée à l'écran. Première version :
       `enregistrer(confirmeSansStock = false)` avec
       `onClick={enregistrer}`. React passe L'ÉVÉNEMENT du clic en
       premier argument : le drapeau valait un objet, donc toujours
       vrai, et le garde était sauté à chaque fois. J'avais écrit un
       contrôle que rien n'exécutait.

       Deux verrous, parce que ce piège se retend dès qu'on rebranche
       un bouton : un objet nommé (un événement n'a pas de champ
       `sansStock`) et un `=== true`. */
    expect(S).toMatch(/const confirmeSansStock = options\?\.sansStock === true/);
    expect(S).not.toMatch(/onClick=\{enregistrer\}/);
  });

  it("IL NOMME CHAQUE ARTICLE, LE DEMANDÉ ET LE DISPONIBLE", () => {
    /* Un « stock insuffisant » global laisserait chercher lequel sur
       douze lignes, et on finit par cliquer sans regarder. */
    expect(S).toMatch(/demandé <b[^>]*>\{m\.demande\}/);
    expect(S).toMatch(/dispo <b[^>]*>\{m\.dispo\}/);
  });

  it("LE GESTE FACILE EST CELUI QUI PROTÈGE", () => {
    /* « Corriger » est plein et vert, « Créer quand même » discret.
       Et le texte dit ce qu'il fait : on tape « OK » par réflexe, on
       ne tape pas « Créer quand même » par réflexe. */
    expect(S).toMatch(/Corriger les quantités/);
    expect(S).toMatch(/Créer quand même/);
    expect(S).not.toMatch(/>\s*OK\s*</);
  });

  it("UN DÉPASSEMENT TOLÉRÉ LAISSE UNE TRACE", () => {
    /* Une tolérance sans trace est une porte sans serrure : personne
       ne saurait dire qui l'a fait ni combien de fois. */
    expect(S).toMatch(/action: "vente_sans_stock"/);
    expect(S).toMatch(/user_nom: monNom/);
  });

  it("MAIS LA TRACE NE FAIT JAMAIS ÉCHOUER LA VENTE", () => {
    /* La vente est faite et validée : elle ne doit pas tomber parce
       qu'une table d'audit est absente ou refusée. */
    const bloc = S.slice(S.indexOf('action: "vente_sans_stock"') - 700,
                         S.indexOf('action: "vente_sans_stock"') + 400);
    expect(bloc).toMatch(/try \{/);
    expect(bloc).toMatch(/catch/);
  });

  it("LES RUPTURES SONT CALCULÉES UNE SEULE FOIS", () => {
    /* La première version les recalculait pour le journal APRÈS
       `reset()`, qui vide les lignes. Ça marchait par accident (la
       fermeture garde l'ancienne valeur) — et un accident n'est pas
       une garantie. */
    expect(S.match(/lignesEnRupture\(/g)).toHaveLength(1);
  });

  it("LE BON DE LIVRAISON GARDE SON REFUS NET", () => {
    /* Lui sort la marchandise pour de bon : là, le stock ne ment plus.
       `retirerDuStock` le refuse, et on ne l'adoucit pas. */
    expect(S).toMatch(/const SORT_LE_STOCK = \["bon_livraison"\]/);
  });
});
