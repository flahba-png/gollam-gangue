import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

// Quelle table refuse l'écriture, pour ce test-ci.
let tableQuiEchoue = null;

vi.mock("../supabase", () => ({
  supabase: {
    from: (table) => {
      const rate = () => tableQuiEchoue === table;
      const reponse = () => (rate()
        ? { data: null, error: { message: "réseau coupé" } }
        : { data: [{ id: "c1" }], error: null });
      const b = {
        select: () => b, eq: () => b, ilike: () => b, order: () => b,
        insert: () => b, update: () => b, delete: () => b,
        then: (r) => Promise.resolve(reponse()).then(r),
      };
      return b;
    },
  },
}));

import Credits from "../components/Credits";

// Dette inventée.
const FICHE = {
  id: "c1", client: "AMAD", client_phone: "2250700000001", article: "100x PATIN CD110",
  total: 25000, avance: 0, reste_a_payer: 25000, date: "08/12/2026",
};

const rendre = () => {
  const onStatut = vi.fn();
  render(<Credits credits={[FICHE]} kpi={{ dettes: 25000 }} boutiqueId="b1"
    onStatut={onStatut} onRefresh={() => {}} boutique={{ nom: "Boutique Test" }} />);
  return { onStatut };
};

const encaisserTout = async () => {
  const champ = document.querySelector('input[type="number"]');
  await userEvent.type(champ, "25000");
  const bouton = [...document.querySelectorAll("button")]
    .find(b => /encaisser|valider|noter|ok/i.test(b.textContent));
  await userEvent.click(bouton);
};

beforeEach(() => { tableQuiEchoue = null; });

describe("Encaisser un crédit : ne jamais dire « soldé » si ça n'a pas marché", () => {
  it("prévient quand le versement lui-même n'est pas enregistré", async () => {
    tableQuiEchoue = "historique";
    const { onStatut } = rendre();
    await encaisserTout();
    await waitFor(() => expect(onStatut).toHaveBeenCalled());
    const dit = onStatut.mock.calls.map(c => c[0]).join(" | ");
    expect(dit).toMatch(/n'a pas été enregistré/);
    expect(dit).not.toMatch(/soldé/);
  });

  it("prévient quand l'argent est compté mais que la dette n'a pas bougé", async () => {
    // Le pire cas : le client a payé, l'app dirait « soldé », et le
    // commerçant relancerait par WhatsApp quelqu'un qui a déjà payé.
    tableQuiEchoue = "credits";
    const { onStatut } = rendre();
    await encaisserTout();
    await waitFor(() => expect(onStatut).toHaveBeenCalled());
    const dit = onStatut.mock.calls.map(c => c[0]).join(" | ");
    expect(dit).toMatch(/dette de AMAD/);
    expect(dit).toMatch(/avant de le relancer/);
    expect(dit).not.toMatch(/✅/);
  });

  it("confirme le solde quand tout s'écrit vraiment", async () => {
    const { onStatut } = rendre();
    await encaisserTout();
    await waitFor(() => expect(onStatut).toHaveBeenCalled());
    expect(onStatut.mock.calls.map(c => c[0]).join(" | ")).toMatch(/soldé/);
  });
});
