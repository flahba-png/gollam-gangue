import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SaisieForm from "../components/SaisieForm";

// L'écran de saisie est celui qu'un vendeur utilise toute la journée.
// Ces tests protègent le parcours réel : choisir, ajouter, encaisser.

const produits = [
  { id: 1, nom: "Casque SONLINK", stock: 10, prix_vente: 5000, prix_achat: 3000 },
  { id: 2, nom: "Chaine 428-116L YX", stock: 4, prix_vente: 2500, prix_achat: 1500 },
];

const rendre = (extra = {}) => {
  const onSubmit = vi.fn(e => e && e.preventDefault && e.preventDefault());
  const utils = render(
    <SaisieForm
      produits={produits} onSubmit={onSubmit} chargement={false}
      estEntrepot={false} fournisseurs={[]} clientsConnus={[]}
      promos={{}} beneficiairesConnus={[]} {...extra}
    />
  );
  return { onSubmit, ...utils };
};

// Ouvre la liste déroulante et clique le produit voulu
const choisirProduit = async (user, nom) => {
  const champ = screen.getByPlaceholderText(/rechercher un produit/i);
  await user.click(champ);
  await user.type(champ, nom.slice(0, 6));
  const option = await screen.findByText(nom);
  await user.click(option);
};

describe("Saisie — les quatre types d'opération", () => {
  it("propose Vente, Stock, Crédit et Dépense en boutique", () => {
    rendre();
    // Noms exacts : "Vente" seul, sinon on attrape aussi "Enregistrer la vente"
    ["Vente", "Stock", "Crédit", "Dépense"].forEach(l =>
      expect(screen.getByRole("button", { name: l })).toBeInTheDocument()
    );
  });

  it("n'expose que la réception de stock dans un entrepôt", () => {
    rendre({ estEntrepot: true });
    expect(screen.queryByRole("button", { name: /^Vente$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Dépense$/i })).not.toBeInTheDocument();
  });
});

describe("Saisie — panier", () => {
  it("part d'un panier vide", () => {
    rendre();
    expect(screen.getByText(/panier \(0\)/i)).toBeInTheDocument();
  });

  it("ajoute le produit choisi et confirme par un message", async () => {
    const user = userEvent.setup();
    rendre();
    await choisirProduit(user, "Casque SONLINK");

    expect(screen.getByText(/panier \(1\)/i)).toBeInTheDocument();
    // Le message de confirmation : c'est lui qui s'était cassé quand la couleur
    // était devinée à partir d'un préfixe emoji.
    expect(screen.getByText(/Casque SONLINK ajouté/i)).toBeInTheDocument();
  });

  it("affiche le message de confirmation en vert, pas en rouge", async () => {
    const user = userEvent.setup();
    rendre();
    await choisirProduit(user, "Casque SONLINK");

    const msg = screen.getByText(/Casque SONLINK ajouté/i);
    // vert de la charte (#0B5D3B) — surtout pas le rouge d'erreur
    expect(msg).toHaveStyle({ color: "rgb(11, 93, 59)" });
  });

  it("calcule le total du panier", async () => {
    const user = userEvent.setup();
    rendre();
    await choisirProduit(user, "Casque SONLINK");
    // Le montant apparaît en prix unitaire ET en total : on cible la ligne TOTAL
    const ligneTotal = screen.getByText(/^TOTAL$/i).parentElement;
    expect(within(ligneTotal).getByText(/5[\s  ]?000/)).toBeInTheDocument();
  });
});

describe("Saisie — encaissement", () => {
  it("refuse d'enregistrer une vente sans article", () => {
    rendre();
    const bouton = screen.getByRole("button", { name: /enregistrer/i });
    expect(bouton).toBeDisabled();
  });

  it("autorise l'enregistrement dès qu'un article est au panier", async () => {
    const user = userEvent.setup();
    rendre();
    await choisirProduit(user, "Casque SONLINK");
    expect(screen.getByRole("button", { name: /enregistrer/i })).toBeEnabled();
  });

  it("propose les cinq modes de paiement du marché ivoirien", () => {
    rendre();
    ["Espèces", "Wave", "Orange Money", "MTN MoMo", "Moov Money"].forEach(m =>
      expect(screen.getByRole("button", { name: new RegExp(m, "i") })).toBeInTheDocument()
    );
  });

  it("bascule en paiement mixte et revient en arrière", async () => {
    const user = userEvent.setup();
    rendre();
    await user.click(screen.getByRole("button", { name: /paiement mixte/i }));
    expect(screen.getByRole("button", { name: /paiement simple/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /paiement simple/i }));
    expect(screen.getByRole("button", { name: /paiement mixte/i })).toBeInTheDocument();
  });

  it("transmet la vente au parent quand on enregistre", async () => {
    const user = userEvent.setup();
    const { onSubmit } = rendre();
    await choisirProduit(user, "Casque SONLINK");
    await user.click(screen.getByRole("button", { name: /enregistrer/i }));
    expect(onSubmit).toHaveBeenCalled();
  });
});

describe("Saisie — aucun emoji dans l'interface", () => {
  it("n'affiche aucun emoji sur l'écran le plus utilisé", () => {
    const { container } = rendre();
    const emoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;
    expect(container.textContent).not.toMatch(emoji);
  });
});
