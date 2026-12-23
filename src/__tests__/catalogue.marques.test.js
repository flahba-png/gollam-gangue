/* LE FILTRE PAR MARQUE.

   Demandé par le patron le 23 déc. 2026 : « lors des ventes, en
   choisissant les articles, on doit pouvoir filtrer par marque ».

   Dans une boutique de pièces, le client ne dit pas « un patin de
   frein » : il dit « un patin pour CD110 ». La marque est souvent la
   PREMIÈRE chose qu'il donne. */
import { describe, it, expect } from "vitest";
import { marquesDe, garderMarque, garderFamille } from "../catalogue";

const G = [
  { id: 1, nom: "Patin avant", marque: "CD110", categorie: "Freinage" },
  { id: 2, nom: "Patin arrière", marque: "CD110", categorie: "Freinage" },
  { id: 3, nom: "Patin avant", marque: "AG100", categorie: "Freinage" },
  { id: 4, nom: "Ampoule", marque: "CD110", categorie: "Électricité" },
  { id: 5, nom: "Chiffon", categorie: "Divers" },           // sans marque
  { id: 6, nom: "Clé 12", marque: "  CD110  " },            // espaces
];

describe("La liste des marques", () => {
  it("compte les articles de chaque marque", () => {
    const m = marquesDe(G);
    expect(m.find(x => x.nom === "CD110").nb).toBe(4);
    expect(m.find(x => x.nom === "AG100").nb).toBe(1);
  });

  it("UN ARTICLE SANS MARQUE NE CRÉE PAS DE MARQUE VIDE", () => {
    /* Sinon un bouton sans nom apparaîtrait dans la barre, et personne
       ne saurait ce qu'il filtre. */
    expect(marquesDe(G).some(x => x.nom === "")).toBe(false);
    expect(marquesDe(G).length).toBe(2);
  });

  it("les espaces autour du nom ne font pas deux marques", () => {
    /* « CD110 » et « CD110 » saisis à la main : la barre en montrerait
       deux, avec les articles répartis au hasard entre elles. */
    expect(marquesDe(G).length).toBe(2);
  });

  it("elles sont rangées par ordre alphabétique", () => {
    expect(marquesDe(G).map(x => x.nom)).toEqual(["AG100", "CD110"]);
  });

  it("un catalogue sans marque du tout ne renvoie rien", () => {
    expect(marquesDe([{ id: 1, nom: "A" }])).toEqual([]);
  });
});

describe("Le filtre", () => {
  it("garde une seule marque", () => {
    expect(garderMarque(G, "AG100").map(x => x.id)).toEqual([3]);
  });

  it("UNE MARQUE VIDE VEUT DIRE « TOUTES »", () => {
    /* Le bouton « Tous » doit tout rendre, pas rien. */
    expect(garderMarque(G, "").length).toBe(G.length);
  });

  it("MARQUE ET CATÉGORIE SE CUMULENT", () => {
    /* On veut « les patins de CD110 » — pas « les patins » ni « tout le
       CD110 ». Si les deux filtres se remplaçaient, choisir une marque
       effacerait la catégorie et le commerçant repartirait de zéro. */
    const r = garderFamille(garderMarque(G, "CD110"), "Freinage");
    expect(r.map(x => x.id)).toEqual([1, 2]);
  });

  it("et l'ordre des deux filtres ne change pas le résultat", () => {
    const a = garderFamille(garderMarque(G, "CD110"), "Freinage");
    const b = garderMarque(garderFamille(G, "Freinage"), "CD110");
    expect(a.map(x => x.id)).toEqual(b.map(x => x.id));
  });

  it("un article sans marque disparaît dès qu'on filtre sur une marque", () => {
    expect(garderMarque(G, "CD110").some(x => x.id === 5)).toBe(false);
  });
});
