import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as XLSX from "xlsx";

// On enregistre ce qui part vraiment vers la base.
const inseres = [];
vi.mock("../supabase", () => ({
  supabase: {
    from: () => ({
      insert: async (lot) => { inseres.push(...lot); return { error: null }; },
      update: () => ({ eq: async () => ({ error: null }) }),
    }),
  },
}));

import ImportStock from "../components/ImportStock";

const fichier = (feuilles) => {
  const wb = XLSX.utils.book_new();
  feuilles.forEach(([nom, rows]) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), nom));
  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
  return new File([buf], "stock.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
};

const TROIS_FEUILLES = [
  ["HAOJUE", [["Nom", "Prix vente", "Qte"], ["PLAQUETTE AVANT", 2500, 10], ["CHAINE 428", 6000, 4]]],
  ["APSONIC", [["Nom", "Prix vente", "Qte"], ["FILTRE A HUILE", 1500, 20], ["BOUGIE NGK", 800, 50]]],
  ["DIVERS", [["Nom", "Prix vente", "Qte"], ["PNEU 90/90", 18000, 6]]],
];

const ouvrir = async (f, produits = []) => {
  const onStatut = vi.fn(), onRefresh = vi.fn(), onClose = vi.fn();
  render(<ImportStock produits={produits} boutiqueId={7} onRefresh={onRefresh} onStatut={onStatut} onClose={onClose} />);
  const user = userEvent.setup();
  await user.upload(document.querySelector('input[type="file"]'), f);
  return { user, onStatut, onRefresh, onClose };
};

beforeEach(() => { inseres.length = 0; });

describe("Import Excel, du fichier jusqu'à la base", () => {
  it("annonce les trois feuilles au lieu de n'en lire qu'une", async () => {
    await ouvrir(fichier(TROIS_FEUILLES));
    await screen.findByText(/Ce fichier contient 3 feuilles/i);
    expect(screen.getByLabelText("Feuille à importer")).toBeInTheDocument();
  });

  it("importe les 5 produits des trois feuilles, pas seulement les 2 de la première", async () => {
    // Le bug du 14 décembre, vérifié jusqu'à l'écriture en base.
    const { user } = await ouvrir(fichier(TROIS_FEUILLES));
    await screen.findByText(/Ce fichier contient 3 feuilles/i);
    await user.click(await screen.findByRole("button", { name: /Importer 5 produit/i }));
    await waitFor(() => expect(inseres).toHaveLength(5));
    expect(inseres.map(p => p.nom).sort()).toEqual(
      ["BOUGIE NGK", "CHAINE 428", "FILTRE A HUILE", "PLAQUETTE AVANT", "PNEU 90/90"]
    );
  });

  it("met les prix et les quantités dans les bonnes colonnes", async () => {
    const { user } = await ouvrir(fichier(TROIS_FEUILLES));
    await screen.findByText(/Ce fichier contient 3 feuilles/i);
    await user.click(await screen.findByRole("button", { name: /Importer 5 produit/i }));
    await waitFor(() => expect(inseres).toHaveLength(5));
    const pneu = inseres.find(p => p.nom === "PNEU 90/90");
    expect(pneu.prix_vente).toBe(18000);
    expect(pneu.stock).toBe(6);
    expect(pneu.boutique_id).toBe(7);
  });

  it("n'importe qu'une feuille quand les colonnes diffèrent, et le dit", async () => {
    const { user } = await ouvrir(fichier([
      ["A", [["Nom", "Prix vente", "Qte"], ["PLAQUETTE", 2500, 10]]],
      ["B", [["Nom", "Qte", "Prix vente"], ["BOUGIE", 50, 800]]],
    ]));
    await screen.findByText(/pas les mêmes colonnes/i);
    await user.click(await screen.findByRole("button", { name: /Importer 1 produit/i }));
    await waitFor(() => expect(inseres).toHaveLength(1));
    expect(inseres[0].nom).toBe("PLAQUETTE");
    expect(inseres[0].prix_vente).toBe(2500);
    expect(inseres[0].stock).toBe(10);
  });

  it("lit un fichier dont les titres sont précédés d'un titre de document", async () => {
    const { user } = await ouvrir(fichier([
      ["Feuil1", [["INVENTAIRE GANGUE SERVICES"], [], ["Nom", "Prix vente", "Qte"], ["JANTE ARRIERE", 22000, 3]]],
    ]));
    await user.click(await screen.findByRole("button", { name: /Importer 1 produit/i }));
    await waitFor(() => expect(inseres).toHaveLength(1));
    expect(inseres[0].nom).toBe("JANTE ARRIERE");
    expect(inseres[0].prix_vente).toBe(22000);
  });

  it("additionne le stock d'un même article présent dans deux feuilles", async () => {
    const { user } = await ouvrir(fichier([
      ["MAGASIN", [["Nom", "Prix vente", "Qte"], ["BOUGIE NGK", 800, 30]]],
      ["DEPOT", [["Nom", "Prix vente", "Qte"], ["BOUGIE NGK", 800, 20]]],
    ]));
    await user.click(await screen.findByRole("button", { name: /Importer 1 produit/i }));
    await waitFor(() => expect(inseres).toHaveLength(1));
    expect(inseres[0].stock).toBe(50);
  });

  it("n'écrit rien du tout quand on ferme sans importer", async () => {
    await ouvrir(fichier(TROIS_FEUILLES));
    await screen.findByText(/Ce fichier contient 3 feuilles/i);
    expect(inseres).toHaveLength(0);
  });
});
