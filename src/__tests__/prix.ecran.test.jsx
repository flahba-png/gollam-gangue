/* LE PRIX PLANCHER SUR L'ÉCRAN DE VENTE.

   La logique est prouvée dans prixPlancher.test.js. Ici, ce qui ne se
   voit qu'à l'écran — et chacun de ces points décide si l'alerte sert
   à quelque chose :

   1. L'ALERTE EST SUR LA LIGNE, pas en bas de l'écran. Un message
      ailleurs arrive après que le vendeur est passé à l'article suivant.
   2. LE VENDEUR EST ARRÊTÉ, LE PATRON PASSE.
   3. LE VENDEUR NE REÇOIT AUCUN CHIFFRE : le montant de la perte
      donnerait le prix d'achat par simple soustraction. */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import SaisieForm from "../components/SaisieForm";

/* Acheté 10 000, transporté 500 : il a coûté 10 500. */
const PRODUITS = [
  { id: "1", nom: "Patin CD110", prix_achat: 10000, frais_unitaire: 500,
    prix_vente: 15000, stock: 20 },
];

const poser = (props = {}) => {
  const onSubmit = vi.fn();
  render(<SaisieForm produits={PRODUITS} onSubmit={onSubmit} chargement={false} {...props} />);
  return { onSubmit };
};

/* On ouvre le catalogue, on choisit l'article, on ferme — comme un
   vendeur. Le catalogue est un panneau, pas une liste toujours là. */
const auPanier = () => {
  fireEvent.click(screen.getByText(/Choisir un article/));
  fireEvent.click(screen.getByText("Patin CD110"));
  const fermer = [...document.querySelectorAll("button")]
    .find(b => /termin|fermer|retour|valider/i.test(b.textContent));
  if (fermer) fireEvent.click(fermer);
};
const fixerPrix = (valeur) => {
  const champ = document.querySelector('input[title="Prix unitaire"]')
    || [...document.querySelectorAll('input[type="number"]')]
         .find(i => i.style.textAlign === "right");
  fireEvent.change(champ, { target: { value: String(valeur) } });
};

describe("L'alerte sur la ligne", () => {
  it("SOUS LE COÛT : LE PATRON VOIT LA PERTE EXACTE", () => {
    /* 10 200 est au-dessus des 10 000 d'achat, et perd pourtant 300 F
       de transport. C'est exactement la vente qu'on ne voyait pas. */
    poser({ voirPrixAchat: true });
    auPanier();
    fixerPrix(10200);
    expect(screen.getByText(/Refusé — à perte : 300 F sous le coût/)).toBeTruthy();
  });

  it("LE VENDEUR EST PRÉVENU SANS AUCUN CHIFFRE", () => {
    poser({ voirPrixAchat: false });
    auPanier();
    fixerPrix(10200);
    const alerte = screen.getByText(/impossible de vendre/i);
    expect(alerte).toBeTruthy();
    expect(alerte.textContent).not.toMatch(/300|10 ?500/);
  });

  it("exactement au coût : « aucun bénéfice »", () => {
    poser({ voirPrixAchat: true });
    auPanier();
    fixerPrix(10500);
    expect(screen.getByText(/Refusé — aucun bénéfice/)).toBeTruthy();
  });

  it("un prix correct n'affiche rien", () => {
    poser({ voirPrixAchat: true });
    auPanier();
    fixerPrix(15000);
    expect(screen.queryByText(/Refusé|impossible de vendre/i)).toBeNull();
  });
});

describe("Personne n'enregistre une vente à perte", () => {
  it("LE VENDEUR EST ARRÊTÉ", () => {
    const { onSubmit } = poser({ voirPrixAchat: false });
    auPanier();
    fixerPrix(9000);
    fireEvent.submit(document.querySelector("form"));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("ET LE PATRON AUSSI — décision du 23 déc. 2026", () => {
    /* « Un blocage net, parce qu'on doit vendre pour pouvoir gagner
       dessus. » Un bandeau qu'on peut ignorer ne protège rien. */
    const { onSubmit } = poser({ voirPrixAchat: true });
    auPanier();
    fixerPrix(9000);
    fireEvent.submit(document.querySelector("form"));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("AU COÛT EXACT NON PLUS", () => {
    const { onSubmit } = poser({ voirPrixAchat: true });
    auPanier();
    fixerPrix(10500);
    fireEvent.submit(document.querySelector("form"));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("et le vendeur enregistre normalement un prix correct", () => {
    const { onSubmit } = poser({ voirPrixAchat: false });
    auPanier();
    fixerPrix(15000);
    fireEvent.submit(document.querySelector("form"));
    expect(onSubmit).toHaveBeenCalled();
  });
});

describe("Le total de la perte", () => {
  it("DIT QUE LA VENTE EST REFUSÉE ET COMBIEN", () => {
    /* Ligne par ligne, 300 F ne font pas lever la tête. Le total, si. */
    poser({ voirPrixAchat: true });
    auPanier();
    fixerPrix(10200);
    expect(screen.getByText(/VENTE REFUSÉE/)).toBeTruthy();
  });

  it("et pas au vendeur : le montant lui donnerait le prix d'achat", () => {
    poser({ voirPrixAchat: false });
    auPanier();
    fixerPrix(10200);
    expect(screen.queryByText(/VENTE REFUSÉE/)).toBeNull();
  });
});
