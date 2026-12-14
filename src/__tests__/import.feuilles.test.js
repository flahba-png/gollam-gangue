import { describe, it, expect } from "vitest";
import * as XLSX from "xlsx";
import { trouverEntete, decouper, memesColonnes } from "../import-feuilles";

// Fabrique un vrai classeur .xlsx, puis le relit comme le fait l'écran.
const classeur = (feuilles) => {
  const wb = XLSX.utils.book_new();
  feuilles.forEach(([nom, rows]) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), nom));
  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
  const lu = XLSX.read(buf, { type: "array" });
  return lu.SheetNames.map(nom => ({
    nom,
    ...decouper(XLSX.utils.sheet_to_json(lu.Sheets[nom], { header: 1, blankrows: false, defval: "" })),
  }));
};

describe("Les titres de colonnes ne sont pas forcément en ligne 1", () => {
  it("trouve les titres en ligne 1 quand ils y sont", () => {
    expect(trouverEntete([["Nom", "Prix"], ["PLAQUETTE", 2500]])).toBe(0);
  });

  it("saute un titre de document posé au-dessus des colonnes", () => {
    // Avant, « INVENTAIRE GANGUE SERVICES » était pris pour l'en-tête :
    // un seul choix dans les menus, et la vraie ligne de titres devenait
    // le premier produit importé.
    const rows = [["INVENTAIRE GANGUE SERVICES"], [], ["Nom", "Prix vente", "Qte"], ["JANTE ARRIERE", 22000, 3]];
    expect(trouverEntete(rows)).toBe(2);
    const d = decouper(rows);
    expect(d.entetes).toEqual(["Nom", "Prix vente", "Qte"]);
    expect(d.lignes).toHaveLength(1);
    expect(d.lignes[0][0]).toBe("JANTE ARRIERE");
  });

  it("ne confond pas une cellule unique avec un en-tête", () => {
    expect(trouverEntete([["STOCK"], ["Nom", "Prix"], ["BOUGIE", 800]])).toBe(1);
  });

  it("abandonne proprement sur un fichier illisible au lieu de chercher sans fin", () => {
    const rows = Array.from({ length: 50 }, () => ["x"]);
    expect(trouverEntete(rows)).toBe(0);
  });

  it("ne tombe pas sur un fichier vide", () => {
    expect(trouverEntete([])).toBe(0);
    expect(decouper([])).toEqual({ entetes: [], lignes: [], ligneEntete: 0 });
  });
});

describe("Un classeur a souvent plusieurs feuilles", () => {
  const TROIS = [
    ["HAOJUE", [["Nom", "Prix vente", "Qte"], ["PLAQUETTE AVANT", 2500, 10], ["CHAINE 428", 6000, 4]]],
    ["APSONIC", [["Nom", "Prix vente", "Qte"], ["FILTRE A HUILE", 1500, 20], ["BOUGIE NGK", 800, 50]]],
    ["DIVERS", [["Nom", "Prix vente", "Qte"], ["PNEU 90/90", 18000, 6]]],
  ];

  it("lit les trois feuilles, pas seulement la première", () => {
    // Le bug signalé : 2 produits importés sur 5, sans un mot sur le reste.
    const f = classeur(TROIS);
    expect(f.map(x => x.nom)).toEqual(["HAOJUE", "APSONIC", "DIVERS"]);
    expect(f.reduce((n, x) => n + x.lignes.length, 0)).toBe(5);
  });

  it("écarte un onglet sans aucune donnée mais garde ceux qui ont des produits", () => {
    const f = classeur([
      ["Notes", [["Pense-bête"]]],
      ["Stock", [["Nom", "Prix"], ["BOUGIE", 800]]],
    ]).filter(x => x.lignes.length > 0);
    expect(f.map(x => x.nom)).toEqual(["Stock"]);
  });

  it("propose « toutes les feuilles » quand les colonnes sont identiques", () => {
    expect(memesColonnes(classeur(TROIS))).toBe(true);
  });

  it("refuse « toutes les feuilles » quand les colonnes diffèrent", () => {
    // Fusionner mettrait le prix dans la colonne du stock : un dégât
    // silencieux, exactement ce qu'on est en train de réparer.
    const f = classeur([
      ["A", [["Nom", "Prix vente", "Qte"], ["PLAQUETTE", 2500, 10]]],
      ["B", [["Nom", "Qte", "Prix vente"], ["BOUGIE", 50, 800]]],
    ]);
    expect(memesColonnes(f)).toBe(false);
  });

  it("ne propose jamais « toutes » sur un classeur d'une seule feuille", () => {
    expect(memesColonnes(classeur([["Stock", [["Nom", "Prix"], ["BOUGIE", 800]]]]))).toBe(false);
  });

  it("ne propose pas « toutes » quand les en-têtes sont vides des deux côtés", () => {
    expect(memesColonnes([{ entetes: ["", ""] }, { entetes: ["", ""] }])).toBe(false);
  });
});
