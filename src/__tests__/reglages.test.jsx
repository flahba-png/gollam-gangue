import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

// Réglages ne parle à la base que pour enregistrer le logo et les mentions :
// un faux client suffit, aucun test ici n'écrit quoi que ce soit.
vi.mock("../supabase", () => ({
  supabase: {
    from: () => {
      const b = {};
      b.update = () => b;
      b.eq = async () => ({ error: null });
      // Mon compte lit le téléphone de l'abonnement à l'ouverture. Ce stub
      // répond « aucun numéro » : ces tests-là parlent d'autre chose.
      b.select = () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) });
      return b;
    },
    auth: { updateUser: async () => ({ error: null }), signOut: async () => ({}) },
  },
}));

import Compte from "../components/Compte";

const rendre = (extra = {}) => {
  const props = {
    email: "patron@example.com",
    onClose: vi.fn(), onLogout: vi.fn(), onStatut: vi.fn(),
    onExport: vi.fn(), onRestaurer: vi.fn(),
    theme: "clair", onTheme: vi.fn(),
    langue: "fr", onLangue: vi.fn(),
    devise: "XOF", onDevise: vi.fn(),
    pays: "CI", onPays: vi.fn(),
    boutiques: [{ id: 1, nom: "GANGUE.SERVICES", ville: "ISSIA" }],
    boutiqueActive: { id: 1, nom: "GANGUE.SERVICES", ville: "ISSIA" },
    vueGlobale: false, proprietaireId: "u1", estPatron: true,
    onSelectBoutique: vi.fn(), onGlobale: vi.fn(),
    ...extra,
  };
  return { props, ...render(<Compte {...props} />) };
};

describe("Réglages — tout tient sur un écran", () => {
  it("montre les cinq sujets, repliés", () => {
    rendre();
    ["Ma boutique", "Identité sur tes documents", "Mon compte", "Mes données", "Préférences", "Zone sensible"]
      .filter(x => x !== "Ma boutique") // la boutique n'est pas un bloc pliable
      .forEach(titre => expect(screen.getByText(titre)).toBeInTheDocument());
  });

  it("cache le contenu d'un bloc tant qu'on ne l'ouvre pas", () => {
    rendre();
    // Le thème vit dans Préférences, replié au départ
    expect(screen.queryByRole("button", { name: /Sombre/i })).not.toBeInTheDocument();
  });

  it("ouvre puis referme un bloc", async () => {
    const user = userEvent.setup();
    rendre();
    await user.click(screen.getByText("Préférences"));
    expect(screen.getByRole("button", { name: /Sombre/i })).toBeInTheDocument();
    await user.click(screen.getByText("Préférences"));
    expect(screen.queryByRole("button", { name: /Sombre/i })).not.toBeInTheDocument();
  });

  it("annonce l'état de chaque bloc sans qu'on l'ouvre", () => {
    rendre();
    expect(screen.getByText("patron@example.com")).toBeInTheDocument();       // Mon compte
    expect(screen.getByText(/Clair · Français · XOF/)).toBeInTheDocument();    // Préférences
    expect(screen.getByText(/RCCM non renseigné/)).toBeInTheDocument();        // Factures
  });
});

describe("Réglages — les commandes marchent encore", () => {
  it("change de thème", async () => {
    const user = userEvent.setup();
    const { props } = rendre();
    await user.click(screen.getByText("Préférences"));
    await user.click(screen.getByRole("button", { name: /Sombre/i }));
    expect(props.onTheme).toHaveBeenCalledWith("sombre");
  });

  it("change de devise", async () => {
    const user = userEvent.setup();
    const { props } = rendre();
    await user.click(screen.getByText("Préférences"));
    await user.selectOptions(screen.getByLabelText("Devise affichée"), "EUR");
    expect(props.onDevise).toHaveBeenCalledWith("EUR");
  });

  it("déclenche la sauvegarde", async () => {
    const user = userEvent.setup();
    const { props } = rendre();
    await user.click(screen.getByText("Mes données"));
    await user.click(screen.getByRole("button", { name: /Sauvegarder mes données/i }));
    expect(props.onExport).toHaveBeenCalled();
  });

  it("déconnecte", async () => {
    const user = userEvent.setup();
    const { props } = rendre();
    await user.click(screen.getByRole("button", { name: /Se déconnecter/i }));
    expect(props.onLogout).toHaveBeenCalled();
  });

  it("ferme l'écran", async () => {
    const user = userEvent.setup();
    const { props } = rendre();
    await user.click(screen.getByRole("button", { name: /Fermer/i }));
    expect(props.onClose).toHaveBeenCalled();
  });

  it("garde la suppression de compte derrière un bloc à ouvrir", async () => {
    const user = userEvent.setup();
    rendre();
    expect(screen.queryByRole("button", { name: /Supprimer définitivement/i })).not.toBeInTheDocument();
    await user.click(screen.getByText("Zone sensible"));
    expect(screen.getByRole("button", { name: /Supprimer définitivement/i })).toBeInTheDocument();
  });
});

describe("Réglages — aucun emoji", () => {
  it("n'affiche aucun emoji", async () => {
    const user = userEvent.setup();
    const { container } = rendre();
    // Tout déplier pour couvrir aussi les contenus
    for (const t of ["Identité sur tes documents", "Mon compte", "Mes données", "Préférences", "Zone sensible"]) {
      await user.click(screen.getByText(t));
    }
    // Les drapeaux des langues (🇫🇷 🇬🇧) sont volontairement gardés : ils
    // identifient la langue mieux qu'un mot pour un lecteur non francophone.
    const texte = container.textContent.replace(/[\u{1F1E6}-\u{1F1FF}]/gu, "");
    expect(texte).not.toMatch(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u);
  });
});

describe("Réglages — pays de la boutique", () => {
  it("laisse le patron choisir son pays, et propose bien le Mali", async () => {
    const { props } = rendre();
    await userEvent.click(screen.getByText(/Préférences/i));
    expect(screen.getByLabelText("Pays de la boutique")).toBeTruthy();
    expect(screen.getByRole("option", { name: /Mali/ })).toBeTruthy();
    expect(screen.getByRole("option", { name: /Côte d'Ivoire/ })).toBeTruthy();
    expect(props.onPays).not.toHaveBeenCalled();
  });

  it("prévient quand on change de pays", async () => {
    const { props } = rendre();
    await userEvent.click(screen.getByText(/Préférences/i));
    await userEvent.selectOptions(screen.getByLabelText("Pays de la boutique"), "ML");
    expect(props.onPays).toHaveBeenCalledWith("ML");
  });

  it("cache le réglage à un employé", async () => {
    rendre({ estPatron: false });
    expect(screen.queryByText(/Pays de la boutique/i)).toBe(null);
  });
});
