import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

// Faux client générique : n'importe quel enchaînement (.select().eq().not()…)
// renvoie le même objet, et l'attente donne un résultat vide sans erreur.
// Aucun test de ce fichier n'écrit en base.
vi.mock("../supabase", () => {
  const vide = { data: [], error: null };
  const builder = new Proxy({}, {
    get(_, prop) {
      if (prop === "then") return (resoudre) => Promise.resolve(vide).then(resoudre);
      return () => builder;
    },
  });
  return { supabase: { from: () => builder } };
});

import Stock from "../components/Stock";

const produits = [
  { id: 1, nom: "Casque SONLINK", marque: "SONLINK", stock: 10, prix_vente: 5000, prix_achat: 3000, seuil_alerte: 2 },
  { id: 2, nom: "Chaine 428 YX", marque: "YX", stock: 0, prix_vente: 2500, prix_achat: 1500, seuil_alerte: 2 },
  { id: 3, nom: "Amortisseur AP", marque: "APSONIC", stock: 40, prix_vente: 12000, prix_achat: 9000, seuil_alerte: 2 },
];

const rendre = (extra = {}) => {
  const props = {
    produits, boutiqueId: 1, boutique: { id: 1, nom: "GANGUE.SERVICES" },
    onRefresh: vi.fn(), fournisseurs: [], onTransfer: null,
    voirPrixAchat: true, peutModifier: true, onAudit: vi.fn(), onStatut: vi.fn(),
    ...extra,
  };
  return { props, ...render(<Stock {...props} />) };
};

describe("Stock — le catalogue", () => {
  it("liste tous les produits", () => {
    rendre();
    produits.forEach(p => expect(screen.getByText(p.nom)).toBeInTheDocument());
  });

  it("filtre par recherche", async () => {
    const user = userEvent.setup();
    rendre();
    await user.type(screen.getByPlaceholderText(/rechercher/i), "Casque");
    expect(screen.getByText("Casque SONLINK")).toBeInTheDocument();
    expect(screen.queryByText("Amortisseur AP")).not.toBeInTheDocument();
  });

  it("filtre par marque", async () => {
    const user = userEvent.setup();
    rendre();
    await user.click(screen.getByRole("button", { name: /APSONIC/i }));
    expect(screen.getByText("Amortisseur AP")).toBeInTheDocument();
    expect(screen.queryByText("Casque SONLINK")).not.toBeInTheDocument();
  });

  it("propose les six tris", () => {
    rendre();
    ["Stock ↑", "Stock ↓", "A → Z", "Z → A", "Prix ↓", "Prix ↑"].forEach(l =>
      expect(screen.getByRole("button", { name: l })).toBeInTheDocument()
    );
  });
});

describe("Stock — permissions", () => {
  it("cache la création de produit à un vendeur sans droit", () => {
    rendre({ peutModifier: false });
    expect(screen.queryByRole("button", { name: /Nouveau produit/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Importer depuis Excel/i })).not.toBeInTheDocument();
  });

  it("l'offre au patron", () => {
    rendre();
    expect(screen.getByRole("button", { name: /Nouveau produit/i })).toBeInTheDocument();
  });

  it("masque le prix d'achat quand le droit n'est pas accordé", () => {
    const { container } = rendre({ voirPrixAchat: false });
    // 3 000 F est un prix d'achat : il ne doit apparaître nulle part
    expect(container.textContent).not.toMatch(/3[\s  ]?000/);
  });

  it("affiche le prix d'achat au patron", () => {
    const { container } = rendre({ voirPrixAchat: true });
    expect(container.textContent).toMatch(/3[\s  ]?000/);
  });
});

describe("Stock — création d'un produit", () => {
  it("ouvre le formulaire et peut l'annuler", async () => {
    const user = userEvent.setup();
    rendre();
    await user.click(screen.getByRole("button", { name: /Nouveau produit/i }));
    expect(screen.getByPlaceholderText(/Nom du produit/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Annuler/i }));
    expect(screen.queryByPlaceholderText(/Nom du produit/i)).not.toBeInTheDocument();
  });

  it("refuse un produit sans nom", async () => {
    const user = userEvent.setup();
    const { props } = rendre();
    await user.click(screen.getByRole("button", { name: /Nouveau produit/i }));
    await user.click(screen.getByRole("button", { name: /Créer le produit/i }));
    expect(props.onStatut).toHaveBeenCalledWith(expect.stringMatching(/nom au produit/i));
  });
});

describe("Stock — transfert", () => {
  it("n'offre le transfert que si une autre boutique existe", () => {
    rendre({ onTransfer: null });
    expect(screen.queryByRole("button", { name: /transférer/i })).not.toBeInTheDocument();
  });

  it("appelle le parent quand on transfère", async () => {
    const user = userEvent.setup();
    const onTransfer = vi.fn();
    rendre({ onTransfer });
    await user.click(screen.getByRole("button", { name: /transférer/i }));
    expect(onTransfer).toHaveBeenCalled();
  });
});

describe("Stock — aucun emoji", () => {
  it("n'affiche aucun emoji", () => {
    const { container } = rendre();
    expect(container.textContent).not.toMatch(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{FE0F}]/u);
  });
});
