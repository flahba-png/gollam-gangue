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

  /* Ces tests prenaient le prix au jour comme témoin, parce qu'il est unique
     à chaque nombre de boutiques là où « 5 000 » se retrouve aussi dans
     25 000 et 50 000. Le patron a fait retirer ce montant quotidien le
     9 déc. 2026. Le témoin est maintenant le GRAND prix lui-même, lu sur son
     élément exact : une égalité stricte ne peut pas confondre 5 000 et
     50 000, là où une expression régulière le pouvait. */
  const grandPrix = () =>
    screen.getByText((txt, el) =>
      el?.tagName === "SPAN" && parseInt(getComputedStyle(el).fontSize) >= 30 && txt.trim() !== ""
    ).textContent.trim().replace(/ | /g, " ");

  it("calcule le prix selon le nombre de boutiques", () => {
    const { unmount } = render(<Paywall {...base} nbBoutiques={3} />);
    expect(grandPrix()).toBe("15 000 F");
    expect(screen.getByText(/3 boutiques/)).toBeInTheDocument();
    unmount();
    render(<Paywall {...base} nbBoutiques={1} />);
    expect(grandPrix()).toBe("5 000 F");
  });

  it("au-dela de 4 boutiques, la carte Pro dit sa limite au lieu d'un faux compte", () => {
    /* Cette carte affichait « 12 boutiques » sous le prix du Pro. Le
       commerçant lisait donc que ses 12 boutiques tenaient dans ce
       tarif — alors que le Pro s'arrête à 4 et qu'il lui faut
       l'Entreprise. Elle doit dire la limite, pas le chiffre du client. */
    render(<Paywall {...base} nbBoutiques={12} />);
    expect(screen.queryByText(/12 boutiques/), "un compte que le Pro ne sert pas").toBeNull();
    expect(screen.getByText(/4 boutiques au maximum/)).toBeInTheDocument();
    expect(screen.getByText(/jamais plus de/)).toBeInTheDocument();
  });

  it("au-dela de 4 boutiques, RECOMMANDÉ passe sur l'Entreprise", () => {
    // Recommander un plan qui ne peut pas le servir l'enverrait au mauvais.
    const { unmount } = render(<Paywall {...base} nbBoutiques={12} />);
    const badge = screen.getByText("RECOMMANDÉ");
    expect(badge.parentElement.textContent).toContain("Entreprise");
    unmount();
    render(<Paywall {...base} nbBoutiques={2} />);
    expect(screen.getByText("RECOMMANDÉ").parentElement.textContent).toContain("Pro");
  });

  it("jusqu'à 4 boutiques, le Pro compte bien les boutiques du client", () => {
    render(<Paywall {...base} nbBoutiques={4} />);
    expect(grandPrix()).toBe("20 000 F");
    expect(screen.getByText(/4 boutiques/)).toBeInTheDocument();
  });

  it("ne découpe plus LE PRIX en montant quotidien", () => {
    render(<Paywall {...base} nbBoutiques={1} />);
    // « par jour » subsiste, mais pour le VENDEUR malhonnête, pas pour Gollam :
    // la comparaison se dit en mois des deux côtés, 60 000 contre 5 000.
    expect(screen.queryByText(/^soit/), "la ligne « soit 167 F par jour »").toBeNull();
    const phrase = screen.getByText(/60 ?000 F par mois/).textContent;
    expect(phrase).toMatch(/Gollam te coûte 5.000 F\.$/);
    expect(phrase, "le prix de Gollam ne doit plus être dit au jour")
      .not.toMatch(/Gollam.*par jour/);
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
