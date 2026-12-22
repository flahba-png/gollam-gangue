/* LE BOUTON D'IMPRESSION SUR L'ÉCRAN INVENTAIRE.

   La logique est prouvée dans bonInventaire.test.js. Ici, ce qui ne se
   voit qu'à l'écran :

   1. LA CASE « stock attendu » EST DÉCOCHÉE AU DÉPART, et dit pourquoi.
      Si elle était cochée, on imprimerait des feuilles qui font
      confirmer au lieu de compter — sans que personne s'en aperçoive.
   2. LE FILTRE DE RECHERCHE COMMANDE L'IMPRESSION. Imprimer 2724
      articles quand on en a filtré douze coûte du papier pour rien.
   3. UNE FENÊTRE BLOQUÉE SE DIT. Sinon on clique, rien n'arrive, et on
       croit l'application cassée. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import Inventaire from "../components/Inventaire";

const appels = [];
let retour = null;

vi.mock("../bonInventaire", () => ({
  imprimerBonInventaire: (args) => { appels.push(args); return retour; },
}));
vi.mock("../impression", () => ({ BLOQUEE: "fenetre_bloquee" }));
vi.mock("../supabase", () => ({ supabase: { from: () => ({}) } }));

const PRODUITS = [
  { id: "1", nom: "Patin CD110", categorie: "Freinage", stock: 50 },
  { id: "2", nom: "Batterie 12V", categorie: "Électricité", stock: 0 },
];
const BOUTIQUE = { id: "b1", nom: "Boutique Issia" };

beforeEach(() => { appels.length = 0; retour = null; });

const poser = (props = {}) => {
  const onStatut = vi.fn();
  render(<Inventaire produits={PRODUITS} boutiqueActive={BOUTIQUE} monNom="Patron"
    onRefresh={vi.fn()} onStatut={onStatut} {...props} />);
  return { onStatut };
};

const imprimer = () => fireEvent.click(screen.getByText(/Imprimer le bon d'inventaire/i));
const caseTheorique = () => screen.getByLabelText("Imprimer aussi le stock attendu");

describe("Le bouton d'impression", () => {
  it("LA CASE « stock attendu » EST DÉCOCHÉE AU DÉPART", () => {
    poser();
    expect(caseTheorique().checked).toBe(false);
    imprimer();
    expect(appels[0].avecTheorique).toBe(false);
  });

  it("ET L'ÉCRAN DIT POURQUOI", () => {
    /* Sans l'explication, le commerçant coche par réflexe : un chiffre
       de plus sur une feuille paraît toujours utile. */
    poser();
    expect(screen.getByText(/Déconseillé/i)).toBeTruthy();
    expect(screen.getByText(/recopier au lieu de compter/i)).toBeTruthy();
  });

  it("mais on peut le demander", () => {
    poser();
    fireEvent.click(caseTheorique());
    imprimer();
    expect(appels[0].avecTheorique).toBe(true);
  });

  it("LE FILTRE COMMANDE CE QUI S'IMPRIME", () => {
    /* Imprimer tout le catalogue quand on a filtré un rayon, c'est du
       papier et de l'encre jetés — et à Issia, ça se paie. */
    poser();
    fireEvent.change(screen.getByPlaceholderText(/Filtrer un produit/i),
      { target: { value: "batterie" } });
    imprimer();
    expect(appels[0].produits.length).toBe(1);
    expect(appels[0].produits[0].nom).toBe("Batterie 12V");
  });

  it("la boutique part avec la feuille", () => {
    poser();
    imprimer();
    expect(appels[0].boutique.nom).toBe("Boutique Issia");
  });

  it("UNE FENÊTRE BLOQUÉE SE DIT", () => {
    retour = "fenetre_bloquee";
    const { onStatut } = poser();
    imprimer();
    expect(onStatut).toHaveBeenCalled();
    expect(onStatut.mock.calls[0][0]).toMatch(/bloqué/i);
  });

  it("et une impression qui passe ne dit rien", () => {
    const { onStatut } = poser();
    imprimer();
    expect(onStatut).not.toHaveBeenCalled();
  });

  it("le bouton est éteint quand le filtre ne trouve rien", () => {
    poser();
    fireEvent.change(screen.getByPlaceholderText(/Filtrer un produit/i),
      { target: { value: "zzzz" } });
    fireEvent.click(screen.getByText(/Imprimer le bon d'inventaire/i));
    expect(appels.length).toBe(0);
  });
});
