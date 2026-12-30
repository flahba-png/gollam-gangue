/* CHOISIR L'ARTICLE À TRANSFÉRER — 30 décembre 2026.

   « Quand on veut choisir les articles, c'est l'ancienne manière qui
   sort. La liste déroulante. Or on a passé de là. »

   Vrai : l'écran des transferts gardait un <select> listant tous les
   articles. Impossible à parcourir au-delà de quelques dizaines de
   références — et chez lui il y en a plus de sept cents.

   LE PIÈGE DU REMPLACEMENT, et c'est ce que ce fichier garde avant
   tout. Le sélecteur moderne regroupe par NOM. Un transfert, lui,
   retire du stock à une LIGNE. Remplacer le menu sans précaution
   ferait partir l'huile Total quand le patron voulait envoyer l'Elf,
   et les deux stocks seraient faux — exactement le défaut des
   homonymes qu'il avait lui-même signalé. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { grouperProduits } from "../catalogue";
import { lignesDuGroupe, nomAmbigu, etiquetteLigne } from "../catalogue";

const p = (id, nom, marque, stock) => ({ id, nom, marque, stock });

describe("un nom peut cacher plusieurs lignes", () => {
  const produits = [
    p("a", "Huile moteur", "Total", 4),
    p("b", "Huile moteur", "Elf", 7),
    p("c", "Filtre à air", "", 2),
  ];

  it("LE REGROUPEMENT LES FOND EN UNE SEULE ENTRÉE", () => {
    /* Le point de départ. Le groupe affiche 11 en stock et porte l'id
       de la première ligne : rien, à ce stade, ne dit qu'il y en a
       deux. */
    const g = grouperProduits(produits).find(x => x.nom === "Huile moteur");
    expect(g.stockTotal).toBe(11);
    expect(g.ids).toEqual(["a", "b"]);
    expect(g.id).toBe("a");
  });

  it("ON RETROUVE LES VRAIES LIGNES DERRIÈRE LE GROUPE", () => {
    const g = grouperProduits(produits).find(x => x.nom === "Huile moteur");
    expect(lignesDuGroupe(g, produits).map(x => x.id)).toEqual(["a", "b"]);
    expect(nomAmbigu(g, produits)).toBe(true);
  });

  it("un nom porté par une seule ligne n'est pas ambigu", () => {
    const g = grouperProduits(produits).find(x => x.nom === "Filtre à air");
    expect(nomAmbigu(g, produits)).toBe(false);
    expect(lignesDuGroupe(g, produits).map(x => x.id)).toEqual(["c"]);
  });

  it("UNE LIGNE ÉCARTÉE DE LA LISTE NE REVIENT PAS PAR LE GROUPE", () => {
    /* L'écran ne propose que les articles en stock. Si une des deux
       lignes est à zéro, elle ne doit pas réapparaître comme candidate :
       on ne transfère pas un stock qu'on n'a pas. */
    const tous = [p("a", "Huile", "Total", 0), p("b", "Huile", "Elf", 7)];
    const g = grouperProduits(tous)[0];
    const enStock = tous.filter(x => x.stock > 0);
    expect(lignesDuGroupe(g, enStock).map(x => x.id)).toEqual(["b"]);
    expect(nomAmbigu(g, enStock)).toBe(false);
  });

  it("sans groupe, pas de lignes", () => {
    expect(lignesDuGroupe(null, produits)).toEqual([]);
    expect(nomAmbigu(null, produits)).toBe(false);
  });

  it("LA MARQUE DÉPARTAGE, ET LE STOCK SUIT", () => {
    /* C'est la marque qui distingue, et le stock qu'on s'apprête à
       déplacer : l'étiquette doit porter les deux. */
    expect(etiquetteLigne(p("a", "Huile", "Total", 4))).toBe("Total — stock 4");
    expect(etiquetteLigne(p("a", "Huile", "", 4))).toBe("sans marque — stock 4");
  });
});

describe("l'écran des transferts", () => {
  const SRC = readFileSync("src/components/Transferts.jsx", "utf8");

  it("L'ANCIENNE LISTE DÉROULANTE A DISPARU", () => {
    expect(SRC).not.toMatch(/Produit à transférer/);
    expect(SRC).not.toMatch(/produits\.filter\(p => \(p\.stock \|\| 0\) > 0\)\.map\(p => \(\s*<option/);
  });

  it("il porte le même sélecteur que la vente et le stock", () => {
    /* Deux sélecteurs différents dériveraient : le même mot ne
       trouverait plus les mêmes articles d'un écran à l'autre. */
    expect(SRC).toMatch(/<ProduitSelect/);
    expect(SRC).toMatch(/from "\.\/ProduitSelect"/);
  });

  it("IL NE PROPOSE QUE CE QU'ON A EN STOCK", () => {
    /* On ne transfère pas un article à zéro : la boutique de départ
       passerait en stock négatif. */
    expect(SRC).toMatch(/\(p\.stock \|\| 0\) > 0/);
    expect(SRC).toMatch(/produits=\{transferables\}/);
  });

  it("RIEN N'EST CHOISI TANT QUE L'AMBIGUÏTÉ N'EST PAS LEVÉE", () => {
    /* Le garde central. Si le code posait `produitId` avant de
       demander, le patron pourrait envoyer sans voir la question — et
       c'est la première ligne qui partirait. */
    const i = SRC.indexOf("const choisirGroupe");
    const corps = SRC.slice(i, SRC.indexOf("const autresLieux", i));
    expect(i).toBeGreaterThan(-1);
    expect(corps).toMatch(/lignesDuGroupe/);
    expect(corps).toMatch(/setProduitId\(""\);\s*\n\s*setCandidats\(lignes\)/);
  });

  it("et l'écran pose la question en toutes lettres", () => {
    expect(SRC).toMatch(/PLUSIEURS ARTICLES PORTENT CE NOM/);
  });

  it("le panneau se referme après un envoi", () => {
    /* Sinon la question du transfert précédent resterait ouverte
       au-dessus d'un formulaire vide. */
    expect(SRC).toMatch(/setQuantite\("1"\);[\s\S]{0,200}setCandidats\(\[\]\)/);
  });
});
