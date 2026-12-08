import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

// Données entièrement inventées : aucun vrai client n'apparaît ici.
const J = (n) => new Date(Date.now() + n * 86400000).toISOString();

const FAUX = [
  { proprietaire_id: "p1", nom: "Boutique Vivante", email: "a@exemple.test",
    plan: "essai", montant: 0, boutiques_facturees: 1, date_fin: J(20) },
  { proprietaire_id: "p2", nom: "Boutique Morte", email: "b@exemple.test",
    plan: "essai", montant: 0, boutiques_facturees: 1, date_fin: J(20) },
];

// L'activité que renverrait la migration 49 : la première boutique travaille,
// la seconde a été installée et n'a jamais rien enregistré.
const ACTIVITE = [
  { proprietaire_id: "p1", derniere_op: J(0), ops_total: 14, ops_7j: 9 },
  { proprietaire_id: "p2", derniere_op: null, ops_total: 0, ops_7j: 0 },
];

const faireMock = (reponseRpc) => ({
  supabase: {
    rpc: async () => reponseRpc,
    from: () => {
      const b = {};
      b.select = () => b;
      b.order = async () => ({ data: FAUX, error: null });
      b.update = () => b;
      b.eq = async () => ({ error: null });
      b.delete = () => b;
      return b;
    },
  },
});

describe("Admin — savoir qui se sert vraiment de Gollam", () => {
  it("marque « Jamais utilisé » la boutique installée qui n'a rien enregistré", async () => {
    vi.resetModules();
    vi.doMock("../supabase", () => faireMock({ data: ACTIVITE, error: null }));
    const { default: Admin } = await import("../components/Admin");
    render(<Admin onStatut={() => {}} />);

    await waitFor(() => expect(screen.getByText("Boutique Morte")).toBeTruthy());
    // Visible dès l'annuaire, sans avoir à entrer dans la fiche.
    expect(screen.getByText("Jamais utilisé")).toBeTruthy();
    // Et celle qui travaille porte son activité, pas un badge d'alerte.
    expect(screen.getByText("Actif aujourd'hui")).toBeTruthy();

    // En entrant dans la fiche, le détail chiffré est là.
    await userEvent.click(screen.getByText("Boutique Vivante"));
    await waitFor(() => expect(screen.getByText("UTILISATION")).toBeTruthy());
    expect(screen.getByText("14")).toBeTruthy();   // opérations en tout
    expect(screen.getByText("9")).toBeTruthy();    // cette semaine
  });

  it("n'invente AUCUN badge tant que la migration 49 n'est pas passée", async () => {
    vi.resetModules();
    vi.doMock("../supabase", () => faireMock({ data: null, error: { message: "absente" } }));
    const { default: Admin } = await import("../components/Admin");
    render(<Admin onStatut={() => {}} />);

    await waitFor(() => expect(screen.getByText("Boutique Morte")).toBeTruthy());
    // Sans information, afficher « Jamais utilisé » serait un mensonge : on
    // ferait croire à l'utilisateur que ses commerçants n'ouvrent pas l'app.
    expect(screen.queryByText("Jamais utilisé")).toBeNull();
    expect(screen.queryByText("Actif aujourd'hui")).toBeNull();
    // Le compteur affiche un tiret, pas un zéro trompeur.
    expect(screen.getByText("JAMAIS UTILISÉ")).toBeTruthy();
    expect(screen.getByText("—")).toBeTruthy();
  });

  it("garde l'écran utilisable quand l'activité n'est pas disponible", async () => {
    vi.resetModules();
    vi.doMock("../supabase", () => faireMock({ data: null, error: { message: "absente" } }));
    const { default: Admin } = await import("../components/Admin");
    render(<Admin onStatut={() => {}} />);

    await waitFor(() => expect(screen.getByText("Boutique Morte")).toBeTruthy());
    // On peut toujours entrer dans la fiche et la gérer.
    await userEvent.click(screen.getByText("Boutique Morte"));
    await waitFor(() => expect(screen.getByText("← Tous les clients")).toBeTruthy());
    expect(screen.getByText("−1 mois")).toBeTruthy();
    // L'écran dit qu'il ne sait pas, au lieu d'inventer un chiffre.
    expect(screen.getByText("Inconnue.")).toBeTruthy();
  });
  it("dit précisément POURQUOI l'activité manque, au lieu d'un « Inconnue » muet", async () => {
    vi.resetModules();
    // PGRST202 : PostgREST ne connaît pas la fonction = migration pas lancée.
    vi.doMock("../supabase", () => faireMock({ data: null, error: { code: "PGRST202", message: "Could not find the function" } }));
    const { default: Admin } = await import("../components/Admin");
    render(<Admin onStatut={() => {}} />);
    await waitFor(() => expect(screen.getByText("Boutique Morte")).toBeTruthy());
    await userEvent.click(screen.getByText("Boutique Morte"));
    await waitFor(() => expect(screen.getByText("UTILISATION")).toBeTruthy());
    expect(screen.getByText(/lance la migration 49/)).toBeTruthy();
  });

  it("distingue « fonction absente » de « compte pas admin »", async () => {
    vi.resetModules();
    // La fonction répond, mais est_admin() est faux : zéro ligne.
    vi.doMock("../supabase", () => faireMock({ data: [], error: null }));
    const { default: Admin } = await import("../components/Admin");
    render(<Admin onStatut={() => {}} />);
    await waitFor(() => expect(screen.getByText("Boutique Morte")).toBeTruthy());
    // Surtout pas « Jamais utilisé » partout : ce serait un diagnostic faux.
    expect(screen.queryByText("Jamais utilisé")).toBeNull();
    await userEvent.click(screen.getByText("Boutique Morte"));
    await waitFor(() => expect(screen.getByText("UTILISATION")).toBeTruthy());
    expect(screen.getByText(/pas celui déclaré admin/)).toBeTruthy();
  });
});
