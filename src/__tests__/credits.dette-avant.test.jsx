import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const ecrits = { credits: [], historique: [] };
vi.mock("../supabase", () => ({
  supabase: {
    from: (table) => {
      const b = {
        select: () => b, eq: () => b, ilike: () => b, order: () => b,
        update: () => b, delete: () => b,
        insert: async (row) => { ecrits[table]?.push(row); return { error: null }; },
        then: (r) => Promise.resolve({ data: [], error: null }).then(r),
      };
      return b;
    },
  },
}));

import Credits from "../components/Credits";

const KPI = { dettes: 0 };
const monter = (credits = []) => {
  const onStatut = vi.fn(), onRefresh = vi.fn();
  render(<Credits credits={credits} kpi={KPI} boutiqueId={7} onRefresh={onRefresh} onStatut={onStatut}
    boutique={{ id: 7, nom: "GANGUE.SERVICES" }} clientsConnus={[]} monNom="Patron" />);
  return { user: userEvent.setup(), onStatut, onRefresh };
};

beforeEach(() => { ecrits.credits.length = 0; ecrits.historique.length = 0; });

describe("L'écran Crédit sait faire entrer le carnet papier", () => {
  it("propose « Dette d'avant Gollam » même quand il n'y a aucun crédit", async () => {
    // C'est exactement ce moment-là qui compte : le commerçant découvre
    // Gollam, l'écran est vide, et son carnet est plein à côté de lui.
    monter([]);
    expect(screen.getByRole("button", { name: /Dette d'avant Gollam/i })).toBeInTheDocument();
  });

  it("ouvre le formulaire et enregistre la dette de bout en bout", async () => {
    const { user, onRefresh } = monter([]);
    await user.click(screen.getByRole("button", { name: /Dette d'avant Gollam/i }));
    await user.type(await screen.findByLabelText("Client"), "Moussa Kone");
    await user.type(screen.getByLabelText("Montant total"), "120000");
    await user.type(screen.getByLabelText("Déjà versé"), "20000");
    await user.click(screen.getByRole("button", { name: /Enregistrer la dette/i }));
    await waitFor(() => expect(ecrits.credits).toHaveLength(1));
    expect(ecrits.credits[0].reste_a_payer).toBe(100000);
    expect(ecrits.historique[0].montant).toBe(0);
    expect(onRefresh).toHaveBeenCalled();
  });

  it("se referme sans rien écrire quand on annule", async () => {
    const { user } = monter([]);
    await user.click(screen.getByRole("button", { name: /Dette d'avant Gollam/i }));
    await user.click(await screen.findByLabelText("Fermer"));
    await waitFor(() => expect(screen.queryByLabelText("Montant total")).toBeNull());
    expect(ecrits.credits).toHaveLength(0);
  });
});
