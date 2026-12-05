import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Paywall from "../components/Paywall";

const base = {
  abonnement: { plan: "essai", date_fin: "2026-01-01" },
  nomBoutique: "Boutique Gangue",
  email: "x@y.z",
  stats: { boutiques: 1, produits: 40, ventes: 120, ca: 900000 },
  onDeconnexion: () => {},
};

describe("écran d'offre", () => {
  it("montre les trois offres ensemble, jamais un prix seul", () => {
    render(<Paywall {...base} nbBoutiques={1} />);
    expect(screen.getByText("Gratuit")).toBeInTheDocument();
    expect(screen.getByText("Pro")).toBeInTheDocument();
    expect(screen.getByText("Entreprise")).toBeInTheDocument();
  });

  it("ne se présente pas comme un mur", () => {
    render(<Paywall {...base} nbBoutiques={1} />);
    expect(screen.getByText(/Tu peux continuer gratuitement/i)).toBeInTheDocument();
  });

  it("affiche le prix du jour, pas seulement celui du mois", () => {
    render(<Paywall {...base} nbBoutiques={1} />);
    expect(screen.getAllByText(/167 F par jour/).length).toBeGreaterThan(0);
  });

  // Le prix par jour vaut temoin : il est unique a chaque nombre de boutiques,
  // la ou "5 000" se retrouve aussi dans 25 000 et 50 000.
  it("calcule le prix selon le nombre de boutiques", () => {
    const { unmount } = render(<Paywall {...base} nbBoutiques={3} />);
    expect(screen.getAllByText(/500 F par jour/).length).toBeGreaterThan(0);
    expect(screen.getByText(/3 boutiques/)).toBeInTheDocument();
    unmount();
    render(<Paywall {...base} nbBoutiques={1} />);
    expect(screen.getAllByText(/167 F par jour/).length).toBeGreaterThan(0);
  });

  it("plafonne au-dela de cinq boutiques", () => {
    render(<Paywall {...base} nbBoutiques={12} />);
    // 12 x 5 000 = 60 000 : le plafond doit ramener a 25 000, soit 833 F/jour
    expect(screen.getByText(/833 F par jour/)).toBeInTheDocument();
    expect(screen.queryByText(/2 000 F par jour/)).toBeNull();
    expect(screen.getByText(/jamais plus de/)).toBeInTheDocument();
  });

  it("annonce l'économie annuelle en francs, pas en pourcentage", () => {
    render(<Paywall {...base} nbBoutiques={1} />);
    expect(screen.getByText(/2 mois offerts/)).toBeInTheDocument();
    expect(screen.getByText(/tu économises/)).toBeInTheDocument();
    expect(screen.queryByText(/%/)).toBeNull();
  });

  it("laisse continuer gratuitement", async () => {
    const continuer = vi.fn();
    render(<Paywall {...base} nbBoutiques={1} onContinuerGratuit={continuer} />);
    await userEvent.click(screen.getByRole("button", { name: /Continuer gratuitement/i }));
    expect(continuer).toHaveBeenCalledTimes(1);
  });

  it("dit ce que le plan gratuit garde et ce qu'il met en pause", () => {
    render(<Paywall {...base} nbBoutiques={1} />);
    expect(screen.getByText(/Ventes et produits illimités/)).toBeInTheDocument();
    expect(screen.getByText(/Bénéfices et statistiques/)).toBeInTheDocument();
  });
});
