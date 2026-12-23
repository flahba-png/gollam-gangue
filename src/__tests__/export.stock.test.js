/* L'EXPORT DU STOCK EN EXCEL — demandé le 23 déc. 2026.

   « Dans les stocks, on doit pouvoir exporter l'information du stock
   comme un fichier Excel. »

   LE DANGER DE CETTE FONCTION. Toute la permission `prix_achat_voir`
   consiste à cacher le prix d'achat et le bénéfice À L'ÉCRAN. Un export
   qui les met dans un fichier rend ce travail inutile en un clic : le
   vendeur n'a plus besoin de les voir, il les emporte. Et un fichier se
   copie, s'envoie sur WhatsApp, et ne laisse aucune trace dans le
   journal. */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("xlsx", () => ({
  utils: {
    json_to_sheet: vi.fn(() => ({})),
    book_new: vi.fn(() => ({ sheets: {} })),
    book_append_sheet: vi.fn(),
  },
  writeFile: vi.fn(),
}));

import * as XLSX from "xlsx";
import {
  colonnesExport, lignesExport, nomFichierExport, exporterStockExcel, coutReel,
} from "../exportStock";

const ARTICLE = {
  nom: "Plaquette de frein", categorie: "Freinage", marque: "Yamaha",
  reference: "PF-200", code_barre: "600123", compatibilite: "DT 125",
  stock: 12, unites_par_carton: 10, seuil_alerte: 5,
  prix_vente: 4000, prix_achat: 2500, frais_unitaire: 300,
};

const titres = (opts) => colonnesExport(opts).map(([t]) => t);

describe("LE PRIX D'ACHAT NE SORT PAS TOUT SEUL", () => {
  it("PAR DÉFAUT, AUCUNE COLONNE SENSIBLE", () => {
    /* Faux par défaut, et c'est l'inverse du réflexe habituel : oublier
       de passer la permission doit RETIRER de l'information, jamais en
       ajouter. */
    const t = titres();
    ["Prix d'achat", "Frais unitaires", "Coût réel", "Marge unitaire", "Valeur du stock"]
      .forEach(c => expect(t, c).not.toContain(c));
    expect(t).toContain("Prix de vente");
  });

  it("ET AUCUNE VALEUR SENSIBLE DANS LES LIGNES", () => {
    /* Une colonne retirée de l'en-tête mais laissée dans les données
       serait le pire des cas : invisible à la relecture du code, et
       présente dans le fichier. */
    const [l] = lignesExport([ARTICLE]);
    expect(Object.keys(l)).not.toContain("Prix d'achat");
    expect(JSON.stringify(l)).not.toContain("2500");
    expect(JSON.stringify(l)).not.toContain("2800");
  });

  it("LE PATRON, LUI, LES OBTIENT", () => {
    const t = titres({ voirPrixAchat: true });
    ["Prix d'achat", "Frais unitaires", "Coût réel", "Marge unitaire", "Valeur du stock"]
      .forEach(c => expect(t, c).toContain(c));
  });
});

describe("Les chiffres", () => {
  it("LE COÛT RÉEL COMPTE LE TRANSPORT", () => {
    /* Même règle que prixPlancher.js, qui bloque les ventes à perte. Un
       export donnant un autre coût contredirait le blocage, et le
       commerçant croirait à un bug du logiciel. */
    expect(coutReel(ARTICLE)).toBe(2800);
    const [l] = lignesExport([ARTICLE], { voirPrixAchat: true });
    expect(l["Coût réel"]).toBe(2800);
    expect(l["Marge unitaire"]).toBe(1200);
    expect(l["Valeur du stock"]).toBe(12 * 2800);
  });

  it("CE SONT DES NOMBRES, PAS DU TEXTE", () => {
    /* `fmt()` rend « 4 000 F » : la somme d'une colonne de texte vaut
       ZÉRO dans Excel. Or le commerçant exporte précisément pour
       additionner et trier. */
    const [l] = lignesExport([ARTICLE], { voirPrixAchat: true });
    ["Stock", "Prix de vente", "Prix d'achat", "Coût réel", "Valeur du stock"]
      .forEach(c => expect(typeof l[c], c).toBe("number"));
    expect(JSON.stringify(l)).not.toMatch(/\d\s?F"/);
  });

  it("UN SEUIL À ZÉRO RESTE À ZÉRO", () => {
    /* « Ne m'alerte jamais » est un choix légitime, que `|| 2`
       écraserait. Même règle qu'à l'import. */
    const [l] = lignesExport([{ ...ARTICLE, seuil_alerte: 0 }]);
    expect(l["Seuil d'alerte"]).toBe(0);
  });

  it("UN ARTICLE INCOMPLET N'ARRÊTE PAS L'EXPORT", () => {
    /* 3 719 articles : il y en aura toujours un sans marque ni code. Un
       export qui plante sur une ligne fait perdre les 3 718 autres. */
    expect(() => lignesExport([{}, null, { nom: "X" }], { voirPrixAchat: true })).not.toThrow();
    const l = lignesExport([{}], { voirPrixAchat: true })[0];
    expect(l["Stock"]).toBe(0);
    expect(l["Qté par carton"]).toBe(1);
  });
});

describe("Le fichier", () => {
  beforeEach(() => vi.clearAllMocks());

  it("PORTE LA DATE ET L'ENSEIGNE", () => {
    /* Sans la date, le commerçant se retrouve avec trois
       « stock.xlsx » et ne sait plus lequel est à jour. */
    const n = nomFichierExport({ nom: "Ets Gangue" });
    expect(n).toMatch(/^Stock Ets Gangue /);
    expect(n).toMatch(/\.xlsx$/);
    expect(n).toMatch(/\d{2}-\d{2}-\d{4}/);
  });

  it("UN NOM DE BOUTIQUE AVEC UN / NE CASSE PAS LE TÉLÉCHARGEMENT", () => {
    /* Un « / » ou un « : » dans le nom fait échouer le téléchargement
       sans aucun message sur certains navigateurs. */
    expect(nomFichierExport({ nom: 'Ets A/B: "C"' })).not.toMatch(/[\\/:*?"<>|]/);
  });

  it("MÊME VIDE, IL GARDE SES COLONNES", () => {
    /* Sans en-têtes explicites, une feuille vide sort SANS AUCUNE
       colonne — et le commerçant croit son stock vide alors que c'est
       son filtre qui l'est. */
    exporterStockExcel([], { boutique: { nom: "X" } });
    const [, opts] = XLSX.utils.json_to_sheet.mock.calls[0];
    expect(opts.header).toContain("Article");
    expect(opts.header).toContain("Stock");
  });

  it("ET IL DIT COMBIEN DE LIGNES IL A ÉCRITES", () => {
    /* « 3 719 articles exportés » est une confirmation ; « ✅ Exporté »
       n'en est pas une. Même leçon que la sauvegarde, où une pagination
       oubliée aurait annoncé « complète » avec 1 000 lignes sur
       3 719. */
    expect(exporterStockExcel([ARTICLE, ARTICLE, ARTICLE], { boutique: {} })).toBe(3);
    expect(XLSX.writeFile).toHaveBeenCalledOnce();
  });
});
