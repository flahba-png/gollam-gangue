/* LE BON DE COMMANDE CHOISIT SES ARTICLES COMME PARTOUT AILLEURS.

   Le 21 déc. 2026, le patron : « bon des ventes, c'est différent de l'écran
   saisie de vente ». C'était vrai du bon de vente, et ça l'était aussi ici :
   la vente, la réception de stock et le bon de vente ouvraient le grand
   catalogue en photos, le bon de commande gardait son petit menu déroulant.

   Le même geste avec deux écrans selon l'endroit, c'est deux apprentissages
   pour celui qui ne lit pas — or les photos existent POUR LUI.

   Ces tests verrouillent les trois choses qui comptent : le catalogue
   s'ouvre bien ici, il se referme dès qu'un article est pris (la quantité et
   le prix se tapent APRÈS, contrairement au bon de vente), et surtout
   L'ARTICLE QU'ON N'A PAS ENCORE reste commandable — c'est le cas normal
   quand on commande chez un fournisseur. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";

const inserts = [];
vi.mock("../supabase", () => {
  const faire = () => {
    const b = {
      select: () => b, eq: () => b, gte: () => b, lte: () => b, in: () => b,
      order: () => b, limit: () => b, ilike: () => b,
      single: async () => ({ data: null, error: null }),
      insert: (row) => { inserts.push(row); return { select: async () => ({ data: [{ id: 1 }], error: null }), then: (r) => Promise.resolve({ error: null }).then(r) }; },
      update: () => b,
      then: (r) => Promise.resolve({ data: [], error: null }).then(r),
    };
    return b;
  };
  return { supabase: { from: () => faire() } };
});
vi.mock("../defilement", () => ({ useBloquerFond: () => {} }));

import BonsCommande from "../components/BonsCommande";

const PNEU = { id: "p1", nom: "Pneu arrière", prix_achat: 10000, prix_vente: 15000, stock: 4 };

const poser = () => render(
  <BonsCommande boutiqueId="b1" produits={[PNEU]} vignettes={{}}
    fournisseurs={[{ id: "f1", nom: "Diallo" }]} monNom="Amadou"
    onRefresh={vi.fn()} onStatut={vi.fn()} />
);

const ouvrirCreation = async () => {
  fireEvent.click(await screen.findByText(/Créer un bon de commande/i));
};

beforeEach(() => { inserts.length = 0; });

describe("Le bon de commande ouvre le grand catalogue", () => {
  it("l'ancien menu déroulant a disparu du fichier", () => {
    const src = fs.readFileSync(path.resolve("src/components/BonsCommande.jsx"), "utf-8");
    expect(src.includes("ProduitSelect")).toBe(false);
    expect(src.includes("CatalogueArticles")).toBe(true);
  });

  it("le bouton invite à choisir, et le catalogue s'ouvre", async () => {
    poser();
    await ouvrirCreation();
    fireEvent.click(await screen.findByText(/Quel article veux-tu commander/i));
    expect(await screen.findByLabelText(/Ajouter Pneu arrière/i)).toBeTruthy();
  });

  it("UN SEUL ARTICLE : le catalogue se referme dès qu'il est pris", async () => {
    poser();
    await ouvrirCreation();
    fireEvent.click(await screen.findByText(/Quel article veux-tu commander/i));
    fireEvent.click(await screen.findByLabelText(/Ajouter Pneu arrière/i));
    // Le catalogue est parti, et le bouton porte maintenant le nom de l'article.
    await waitFor(() => expect(screen.queryByLabelText(/Ajouter Pneu arrière/i)).toBeNull());
    expect(await screen.findByText("Pneu arrière")).toBeTruthy();
  });

  it("le prix d'achat de la fiche est repris, pas à retaper", async () => {
    poser();
    await ouvrirCreation();
    fireEvent.click(await screen.findByText(/Quel article veux-tu commander/i));
    fireEvent.click(await screen.findByLabelText(/Ajouter Pneu arrière/i));
    await waitFor(() => {
      const champs = screen.getAllByDisplayValue("10000");
      expect(champs.length).toBeGreaterThan(0);
    });
  });

  it("LE CHEMIN QUI DEVAIT SURVIVRE : commander un article qu'on n'a pas encore", async () => {
    poser();
    await ouvrirCreation();
    fireEvent.click(await screen.findByText(/L'article n'existe pas encore/i));
    fireEvent.change(await screen.findByLabelText(/Nom du nouvel article/i),
      { target: { value: "Chambre à air 17" } });
    fireEvent.click(await screen.findByText(/Ajouter l'article/i));
    /* ON REGARDE LA LIGNE, PAS L'APERÇU. Première version de ce test :
       findByText(/Chambre à air 17/), qui trouvait le texte tapé dans
       l'aperçu « Nouvel article : … ». Le test passait même après avoir
       cassé le code exprès — il ne gardait rien. La ligne, elle, s'écrit
       « 1× <nom> @ <prix> » et n'existe que si l'article a été retenu. */
    expect(await screen.findByText(/1×\s*Chambre à air 17/)).toBeTruthy();
    expect(await screen.findByLabelText(/Retirer la ligne/i)).toBeTruthy();
  });

  it("on peut revenir du nouvel article vers un article existant", async () => {
    poser();
    await ouvrirCreation();
    fireEvent.click(await screen.findByText(/L'article n'existe pas encore/i));
    fireEvent.change(await screen.findByLabelText(/Nom du nouvel article/i),
      { target: { value: "Bidon" } });
    fireEvent.click(await screen.findByText(/choisir un article existant/i));
    expect(await screen.findByText(/Quel article veux-tu commander/i)).toBeTruthy();
  });
});
