/* L'ÉCRAN DE LA FICHE PRODUIT.

   Ce qu'on verrouille ici n'est pas la mise en page, c'est LE VERDICT :
   la phrase qui dit s'il faut commander. Un nombre de jours ne décide
   rien tout seul — « 6 jours de stock » demande encore de réfléchir, et
   devant une étagère on ne réfléchit pas, on agit ou on passe.

   Et une chose de sécurité : la marge à l'unité n'apparaît que pour qui a
   le droit de voir les prix d'achat. */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import FicheProduit from "../components/FicheProduit";

const jours = (n) => new Date(Date.now() - n * 86400000).toISOString();

/* 30 vendus en 30 jours = 1 par jour. Le stock décide du verdict. */
const ventes = [
  { id: "o1", type: "vente", created_at: jours(2), vendeur: "Awa",
    details_facture: { lignes: [{ produitId: "p1", nom: "Bidon", quantite: 30, prixVente: 1500 }] } },
];

const poser = (produit, props = {}) => render(
  <FicheProduit produit={produit} historique={ventes} {...props} />
);

const BASE = { id: "p1", nom: "Bidon", prix_vente: 1500, prix_achat: 1000, frais_unitaire: 100 };

describe("Le verdict", () => {
  it("STOCK QUI TIENT UNE SEMAINE : commande maintenant", () => {
    poser({ ...BASE, stock: 5 });
    expect(screen.getByText(/Commande maintenant/i)).toBeTruthy();
  });

  it("stock confortable : rien à faire", () => {
    poser({ ...BASE, stock: 90 });
    expect(screen.getByText(/Rien à faire/i)).toBeTruthy();
  });

  it("ÉPUISÉ : à commander tout de suite", () => {
    poser({ ...BASE, stock: 0 });
    expect(screen.getByText(/tout de suite/i)).toBeTruthy();
  });

  it("UN ARTICLE QUI NE BOUGE PAS EST SIGNALÉ, PAS RASSURÉ", () => {
    /* Sans vente, le rythme est nul. Le danger serait d'afficher « tient
       très longtemps » : le patron croirait être tranquille alors que son
       argent dort sur l'étagère. */
    render(<FicheProduit produit={{ ...BASE, stock: 40 }} historique={[]} />);
    expect(screen.getByText(/Argent immobilisé/i)).toBeTruthy();
    expect(screen.queryByText(/Rien à faire/i)).toBeNull();
  });
});

describe("Ce que la fiche montre", () => {
  it("le rythme en clair, pas une fraction illisible", () => {
    poser({ ...BASE, stock: 5 });
    expect(screen.getByText(/1,0 \/ jour/)).toBeTruthy();
  });

  it("et la liste de ce qui est arrivé", () => {
    poser({ ...BASE, stock: 5 });
    expect(screen.getByText(/TOUT CE QUI LUI EST ARRIVÉ \(1\)/)).toBeTruthy();
    expect(screen.getByText("Vendu")).toBeTruthy();
  });

  it("LA MARGE EST CACHÉE AU VENDEUR", () => {
    poser({ ...BASE, stock: 5 }, { voirPrixAchat: false });
    expect(screen.queryByText(/Marge nette/i)).toBeNull();
  });

  it("et visible au patron", () => {
    poser({ ...BASE, stock: 5 }, { voirPrixAchat: true });
    expect(screen.getByText(/Marge nette/i)).toBeTruthy();
  });

  it("un article sans passé le dit, au lieu d'une page vide", () => {
    render(<FicheProduit produit={{ ...BASE, stock: 3 }} historique={[]} />);
    expect(screen.getByText(/Aucun mouvement enregistré/i)).toBeTruthy();
  });

  it("le bouton Fermer ramène en arrière", () => {
    const fermer = vi.fn();
    poser({ ...BASE, stock: 5 }, { onFermer: fermer });
    fireEvent.click(screen.getByLabelText(/Fermer la fiche/i));
    expect(fermer).toHaveBeenCalled();
  });

  it("sans article, rien — pas un écran cassé", () => {
    const { container } = render(<FicheProduit produit={null} historique={ventes} />);
    expect(container.firstChild).toBeNull();
  });
});
