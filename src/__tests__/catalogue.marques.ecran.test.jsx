/* LA BARRE DES MARQUES DANS L'ÉCRAN DE VENTE. */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
import CatalogueArticles from "../components/CatalogueArticles";

afterEach(cleanup);

const P = [
  { id: 1, nom: "Patin avant", marque: "CD110", categorie: "Freinage", stock: 5, prix_vente: 2000 },
  { id: 2, nom: "Patin arriere", marque: "CD110", categorie: "Freinage", stock: 5, prix_vente: 2000 },
  { id: 3, nom: "Patin AG", marque: "AG100", categorie: "Freinage", stock: 5, prix_vente: 2000 },
  { id: 4, nom: "Ampoule", marque: "CD110", categorie: "Electricite", stock: 5, prix_vente: 500 },
];

const poser = (produits = P) => {
  const onAjouter = vi.fn();
  render(<CatalogueArticles produits={produits} onAjouter={onAjouter} panier={[]} />);
  return { onAjouter };
};

const toucher = (texte) => {
  const b = [...document.querySelectorAll("button")]
    .find(x => x.textContent.trim().startsWith(texte));
  expect(b, `bouton « ${texte} » introuvable`).toBeTruthy();
  fireEvent.click(b);
};

describe("La barre des marques", () => {
  it("ELLE EXISTE ET ELLE EST NOMMÉE", () => {
    poser();
    expect(screen.getByLabelText("Filtrer par marque")).toBeTruthy();
  });

  it("filtrer sur une marque ne garde que ses articles", () => {
    poser();
    toucher("AG100");
    expect(screen.getByText("Patin AG")).toBeTruthy();
    expect(screen.queryByText("Ampoule")).toBeNull();
  });

  it("MARQUE ET CATÉGORIE SE CUMULENT", () => {
    /* « Les patins de CD110 » — pas « les patins », pas « tout le
       CD110 ». Si choisir une marque effaçait la catégorie, le
       commerçant repartirait de zéro à chaque article. */
    poser();
    toucher("Freinage");
    toucher("CD110");
    expect(screen.getByText("Patin avant")).toBeTruthy();
    expect(screen.queryByText("Patin AG")).toBeNull();   // autre marque
    expect(screen.queryByText("Ampoule")).toBeNull();    // autre categorie
  });

  it("LES MARQUES PROPOSÉES SUIVENT LA CATÉGORIE CHOISIE", () => {
    /* Dans « Électricité » il n'y a que du CD110 : proposer AG100
       mènerait à une grille vide, et une grille vide se lit comme une
       panne, pas comme un filtre.

       La barre se cache ici, puisqu'il ne reste qu'une marque — mais
       elle reparaît dès qu'une marque est choisie (test suivant). */
    poser();
    toucher("CD110");
    toucher("Freinage");
    const barre = screen.getByLabelText("Filtrer par marque");
    expect(barre.textContent).toMatch(/CD110/);
    expect(barre.textContent).toMatch(/AG100/);
    toucher("Electricite");
    expect(screen.getByLabelText("Filtrer par marque").textContent).not.toMatch(/AG100/);
  });

  it("UN FILTRE ACTIF NE DEVIENT JAMAIS INVISIBLE", () => {
    /* Le piège : une marque choisie, puis une catégorie qui n'en
       contient qu'une. La barre se cacherait, le filtre resterait
       actif, et rien à l'écran ne le dirait. */
    poser();
    toucher("CD110");
    toucher("Electricite");
    expect(screen.getByLabelText("Filtrer par marque")).toBeTruthy();
  });

  it("ET IL SE REMET À « TOUTES » QUAND LA CATÉGORIE NE LE CONTIENT PLUS", () => {
    /* Sinon la grille se vide sans cause visible, et le commerçant part
       chercher l'article dans le magasin. */
    poser();
    toucher("AG100");
    toucher("Electricite");          // AG100 n'y existe pas
    expect(screen.getByText("Ampoule")).toBeTruthy();
  });

  it("« Toutes marques » rend tout", () => {
    poser();
    toucher("AG100");
    toucher("Toutes marques");
    expect(screen.getByText("Ampoule")).toBeTruthy();
  });

  it("UNE SEULE MARQUE : PAS DE BARRE", () => {
    /* Un filtre qui ne filtre rien ne fait que prendre une ligne de
       l'écran — et sur un téléphone, chaque ligne compte. */
    poser([P[0], P[1]]);
    expect(screen.queryByLabelText("Filtrer par marque")).toBeNull();
  });

  it("AUCUNE MARQUE SAISIE : PAS DE BARRE NON PLUS", () => {
    poser([{ id: 9, nom: "Chiffon", stock: 2, prix_vente: 100 }]);
    expect(screen.queryByLabelText("Filtrer par marque")).toBeNull();
  });

  it("choisir un article marche toujours une fois filtré", () => {
    /* Un filtre qui empêcherait d'ajouter l'article qu'il vient de
       trouver serait pire qu'absent. */
    const { onAjouter } = poser();
    toucher("AG100");
    fireEvent.click(screen.getByText("Patin AG"));
    expect(onAjouter).toHaveBeenCalled();
  });

  it("LE MESSAGE « RIEN TROUVÉ » NOMME LA MARQUE", () => {
    /* Sinon le commerçant croit que son article a disparu du stock et
       part le chercher dans le magasin. */
    poser();
    toucher("CD110");
    toucher("Electricite");
    const champ = document.querySelector('input[type="search"], input');
    fireEvent.change(champ, { target: { value: "zzzz" } });
    expect(screen.getByText(/« CD110 »/)).toBeTruthy();
  });
});
