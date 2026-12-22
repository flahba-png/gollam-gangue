/* LA BARRE DE PROPORTIONS SUR L'ÉCRAN STOCK.

   Les compteurs juste au-dessus donnent « 187 en rupture ». Mais 187 sur
   2724 articles n'est pas la même nouvelle que 187 sur 300 : dans un cas
   c'est 7 %, dans l'autre plus de la moitié du magasin. Le nombre seul ne
   permet pas de faire la différence — et c'est la différence qui dit s'il
   faut courir chez le fournisseur.

   Le calcul est prouvé dans variation.test.js. Ici, ce qui ne se voit
   qu'à l'écran. */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import Stock from "../components/Stock";

vi.mock("../supabase", () => ({
  supabase: { from: () => new Proxy({}, { get: () => () => ({}) }) },
}));

const PRODUITS = [
  { id: "1", nom: "Patin", stock: 50, seuil_alerte: 2, prix_vente: 2000 },
  { id: "2", nom: "Ampoule", stock: 50, seuil_alerte: 2, prix_vente: 500 },
  { id: "3", nom: "Pneu", stock: 1, seuil_alerte: 2, prix_vente: 15000 },
  { id: "4", nom: "Batterie", stock: 0, seuil_alerte: 2, prix_vente: 30000 },
];

const poser = (props = {}) => render(
  <Stock produits={PRODUITS} boutiqueActive={{ id: "b1", nom: "Issia" }}
    historique={[]} monNom="Patron" onRefresh={vi.fn()} onStatut={vi.fn()}
    peutModifier voirPrixAchat {...props} />
);

describe("La barre d'état du stock", () => {
  it("DIT LA PROPORTION, pas seulement le nombre", () => {
    poser();
    expect(screen.getByText("Disponibles").parentElement.parentElement.textContent)
      .toMatch(/2 · 50 %/);
    expect(screen.getByText("En rupture").parentElement.parentElement.textContent)
      .toMatch(/1 · 25 %/);
  });

  it("les trois états sont nommés en toutes lettres", () => {
    poser();
    expect(screen.getByText("Disponibles")).toBeTruthy();
    expect(screen.getByText("Stock faible")).toBeTruthy();
    expect(screen.getByText("En rupture")).toBeTruthy();
  });

  it("UN CATALOGUE VIDE N'AFFICHE PAS DE BARRE VIDE", () => {
    /* Une barre grise à 0 % ferait croire à un chargement raté. */
    poser({ produits: [] });
    expect(screen.queryByText("Disponibles")).toBeNull();
  });

  it("un stock parfait n'affiche que la part qui existe", () => {
    poser({ produits: [{ id: "1", nom: "A", stock: 50, prix_vente: 100 }] });
    expect(screen.getByText("Disponibles")).toBeTruthy();
    expect(screen.queryByText("En rupture")).toBeNull();
  });
});
