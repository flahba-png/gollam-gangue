import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

// Données entièrement inventées : aucun vrai client n'apparaît ici.
const FAUX = [
  { proprietaire_id: "p1", nom: "Boutique Essai", email: "essai@exemple.test",
    plan: "pro", montant: 5000, boutiques_facturees: 1,
    date_fin: "2027-02-10T23:59:59.000Z" },
];

// On capture ce que l'écran essaie d'écrire, sans jamais toucher de base.
const ecritures = [];
vi.mock("../supabase", () => ({
  supabase: {
    // L'écran demande l'activité (migration 49). Ici on répond "pas
    // disponible" : les tests portent sur les abonnements, et l'écran doit
    // rester entièrement utilisable quand la fonction n'existe pas encore.
    rpc: async () => ({ data: null, error: { message: "fonction absente" } }),
    from: () => {
      const b = {};
      b.select = () => b;
      b.order = async () => ({ data: FAUX, error: null });
      b.update = (payload) => { ecritures.push(payload); return b; };
      b.eq = async () => ({ error: null });
      b.delete = () => b;
      return b;
    },
  },
}));

import Admin from "../components/Admin";

beforeEach(() => { ecritures.length = 0; });

const rendre = () => {
  const onStatut = vi.fn();
  render(<Admin onStatut={onStatut} />);
  return { onStatut };
};

// L'écran est un répertoire : la liste ne montre qu'une ligne par client, et
// on entre dans sa fiche pour agir. On fait donc comme l'utilisateur — on
// clique sur son nom.
const ouvrirFiche = async () => {
  await waitFor(() => expect(screen.getByText("Boutique Essai")).toBeTruthy());
  await userEvent.click(screen.getByText("Boutique Essai"));
  await waitFor(() => expect(screen.getByText("← Tous les clients")).toBeTruthy());
};

describe("Admin — corriger un abonnement donné par erreur", () => {
  it("affiche le bouton qui retire un mois", async () => {
    rendre();
    await ouvrirFiche();
    expect(screen.getByText("−1 mois")).toBeTruthy();
  });

  it("recule bien l'échéance d'un mois au lieu de l'avancer", async () => {
    const { onStatut } = rendre();
    await ouvrirFiche();
    await userEvent.click(screen.getByText("−1 mois"));
    await waitFor(() => expect(ecritures.length).toBeGreaterThan(0));
    const ecrit = ecritures.find(e => e.date_fin);
    expect(new Date(ecrit.date_fin) < new Date("2027-02-10T00:00:00.000Z")).toBe(true);
    expect(new Date(ecrit.date_fin).getMonth()).toBe(0); // janvier
    expect(onStatut).toHaveBeenCalled();
  });

  it("fixe l'échéance à la date tapée à la main", async () => {
    const { onStatut } = rendre();
    await ouvrirFiche();
    const champ = screen.getByLabelText("Échéance");
    await userEvent.clear(champ);
    await userEvent.type(champ, "2027-01-15");
    await userEvent.click(screen.getByText("Fixer"));
    await waitFor(() => expect(ecritures.length).toBeGreaterThan(0));
    const ecrit = ecritures.find(e => e.date_fin);
    const d = new Date(ecrit.date_fin);
    expect(d.getFullYear()).toBe(2027);
    expect(d.getMonth()).toBe(0);
    expect(d.getDate()).toBe(15);
    expect(onStatut).toHaveBeenCalled();
  });

  it("montre la date d'échéance déjà en place dans le champ", async () => {
    rendre();
    await ouvrirFiche();
    expect(screen.getByLabelText("Échéance").value).toBe("2027-02-10");
  });
});

describe("Admin — remettre un client en essai gratuit", () => {
  it("écrit le plan essai, un montant nul et une échéance dans 30 jours", async () => {
    const confirmer = vi.spyOn(window, "confirm").mockReturnValue(true);
    const { onStatut } = rendre();
    await ouvrirFiche();
    await userEvent.click(screen.getByText("Essai 30 j"));
    await waitFor(() => expect(ecritures.length).toBeGreaterThan(0));
    const ecrit = ecritures.find(e => e.plan === "essai");
    expect(ecrit).toBeTruthy();
    // Montant nul : il ne doit plus compter dans le revenu mensuel.
    expect(ecrit.montant).toBe(0);
    const jours = Math.round((new Date(ecrit.date_fin) - new Date()) / 86400000);
    expect(jours).toBeGreaterThanOrEqual(29);
    expect(jours).toBeLessThanOrEqual(30);
    expect(onStatut).toHaveBeenCalled();
    confirmer.mockRestore();
  });

  it("n'écrit rien si on annule la confirmation", async () => {
    const confirmer = vi.spyOn(window, "confirm").mockReturnValue(false);
    rendre();
    await ouvrirFiche();
    await userEvent.click(screen.getByText("Essai 30 j"));
    expect(ecritures.find(e => e.plan === "essai")).toBe(undefined);
    confirmer.mockRestore();
  });
});
