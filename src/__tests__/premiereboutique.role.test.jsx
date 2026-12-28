/* L'ÉCRAN « AUCUNE BOUTIQUE » DEMANDE D'ABORD QUI EST DEVANT.

   27 décembre 2026 : un gérant invité, dont l'invitation n'avait pas été
   reconnue, est tombé sur cet écran. Il proposait « Crée ta boutique »,
   curseur dans le champ. Il en a créé une et y a chargé 487 articles et
   24 ventes — sous SON compte. Son patron ouvrait une boutique vide.

   Ces tests gardent la seule chose qui empêche ça : tant qu'on n'a pas
   répondu à la question, aucun champ de création n'existe à l'écran. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const inserer = vi.fn();
vi.mock("../supabase", () => {
  const reponse = { data: { id: "neuve" }, error: null };
  const builder = {
    insert: (...a) => { inserer(...a); return builder; },
    select: () => builder,
    single: () => Promise.resolve(reponse),
    then: (r) => Promise.resolve(reponse).then(r),
  };
  return { supabase: { from: () => builder } };
});

import PremiereBoutique from "../components/PremiereBoutique";

const rendre = (props = {}) => render(
  <PremiereBoutique email="gerant@duekoue.ci" proprietaireId="u1"
    onCreated={() => {}} onLogout={() => {}} onRafraichir={() => {}} {...props} />
);

beforeEach(() => inserer.mockClear());

describe("avant toute réponse", () => {
  it("pose la question au lieu de proposer une création", () => {
    rendre();
    expect(screen.getByText(/Je suis le patron/i)).toBeTruthy();
    expect(screen.getByText(/Je travaille dans une boutique/i)).toBeTruthy();
  });

  it("n'affiche AUCUN champ de nom de boutique", () => {
    rendre();
    expect(screen.queryByText(/NOM DE LA BOUTIQUE/i)).toBeNull();
  });

  it("n'affiche aucun bouton de création", () => {
    rendre();
    expect(screen.queryByRole("button", { name: /Créer ma boutique/i })).toBeNull();
  });
});

describe("chemin de l'employé", () => {
  it("montre son adresse exacte et aucun champ de création", async () => {
    rendre();
    await userEvent.click(screen.getByText(/Je travaille dans une boutique/i));
    expect(screen.getByText("gerant@duekoue.ci")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Créer ma boutique/i })).toBeNull();
  });

  it("le prévient que créer une boutique la lui attribuerait", async () => {
    rendre();
    await userEvent.click(screen.getByText(/Je travaille dans une boutique/i));
    // « Ne crée pas de boutique » paraît deux fois : dans le sous-titre et
    // dans l'avertissement. C'est la CONSÉQUENCE qui compte, et elle est dite
    // une seule fois.
    expect(screen.getByText(/il ne verrait ni ton stock ni tes ventes/i)).toBeTruthy();
  });

  it("offre de revérifier une fois le patron prévenu", async () => {
    const rafraichir = vi.fn();
    rendre({ onRafraichir: rafraichir });
    await userEvent.click(screen.getByText(/Je travaille dans une boutique/i));
    await userEvent.click(screen.getByRole("button", { name: /vérifier/i }));
    expect(rafraichir).toHaveBeenCalled();
  });

  it("n'écrit jamais en base sur ce chemin", async () => {
    rendre();
    await userEvent.click(screen.getByText(/Je travaille dans une boutique/i));
    expect(inserer).not.toHaveBeenCalled();
  });
});

describe("chemin du patron", () => {
  it("ouvre le formulaire de création", async () => {
    rendre();
    await userEvent.click(screen.getByText(/Je suis le patron/i));
    expect(screen.getByText(/NOM DE LA BOUTIQUE/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Créer ma boutique/i })).toBeTruthy();
  });

  it("refuse de créer une boutique sans nom", async () => {
    rendre();
    await userEvent.click(screen.getByText(/Je suis le patron/i));
    await userEvent.click(screen.getByRole("button", { name: /Créer ma boutique/i }));
    expect(inserer).not.toHaveBeenCalled();
    // Le sous-titre dit déjà « Donne un nom à ta boutique pour commencer » :
    // on vise le message d'erreur, qui s'arrête au point.
    expect(screen.getByText((t) => t.trim() === "Donne un nom à ta boutique.")).toBeTruthy();
  });
});

describe("se corriger", () => {
  it("permet de revenir sur sa réponse", async () => {
    rendre();
    await userEvent.click(screen.getByText(/Je suis le patron/i));
    await userEvent.click(screen.getByRole("button", { name: /Ce n'est pas mon cas/i }));
    expect(screen.getByText(/Je travaille dans une boutique/i)).toBeTruthy();
    expect(screen.queryByText(/NOM DE LA BOUTIQUE/i)).toBeNull();
  });
});
