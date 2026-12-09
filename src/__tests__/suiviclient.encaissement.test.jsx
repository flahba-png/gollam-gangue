import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

/* L'encaissement depuis la fiche client répartit l'argent sur plusieurs
   fiches de crédit. Aucune de ces écritures n'était vérifiée : l'app
   affichait « ✅ encaissé » même quand rien n'était parti.
   Deux dégâts opposés, aussi graves l'un que l'autre :
     - l'argent compté, la dette inchangée -> on relance un client qui a payé
     - la dette effacée sans trace du paiement -> l'argent disparaît
   Ces trois tests reproduisent chaque coupure. */

let tableQuiEchoue = null;

vi.mock("../supabase", () => ({
  supabase: {
    from: (table) => {
      const rate = () => tableQuiEchoue === table;
      const b = {
        select: () => b, eq: () => b, ilike: () => b, order: () => b, limit: () => b,
        gt: () => b, lt: () => b, is: () => b, not: () => b, or: () => b, in: () => b,
        insert: () => b, update: () => b, delete: () => b, upsert: () => b,
        maybeSingle: async () => ({ data: null, error: null }),
        single: async () => ({ data: null, error: null }),
        then: (r) => Promise.resolve(rate()
          ? { data: null, error: { message: "réseau coupé" } }
          : { data: [], error: null }).then(r),
      };
      return b;
    },
    rpc: async () => ({ data: null, error: null }),
    storage: { from: () => ({ createSignedUrls: async () => ({ data: [], error: null }) }) },
  },
}));

import SuiviClient from "../components/SuiviClient";

const CREDITS = [
  { id: "c1", client: "MME KONE", article: "Tôles", total: 20000, avance: 0, reste_a_payer: 8000, created_at: "2026-11-01" },
  { id: "c2", client: "MME KONE", article: "Ciment", total: 12000, avance: 0, reste_a_payer: 5000, created_at: "2026-11-20" },
];

async function ouvrirEtEncaisser(montant, onStatut) {
  render(<SuiviClient credits={CREDITS} historique={[]} boutiqueId="b1" boutique={{ nom: "Q" }}
    boutiqueActive={{ id: "b1", nom: "Q" }} estPatron monNom="Patron"
    onStatut={onStatut} onRefresh={() => {}} />);

  await userEvent.click(await screen.findByText(/MME KONE/));
  const bouton = await screen.findByText(/Encaisser|💰/);
  await userEvent.click(bouton);
  const champ = await screen.findByPlaceholderText(/Montant reçu/);
  await userEvent.type(champ, String(montant));
  await userEvent.click(screen.getByText("Encaisser"));
}

describe("encaissement depuis la fiche client", () => {
  beforeEach(() => { tableQuiEchoue = null; });

  it("si le paiement ne s'enregistre pas, il ne dit pas « encaissé »", async () => {
    const onStatut = vi.fn();
    tableQuiEchoue = "historique";
    await ouvrirEtEncaisser(3000, onStatut);

    await waitFor(() => expect(onStatut).toHaveBeenCalled());
    const dit = onStatut.mock.calls.map(c => c[0]).join(" | ");
    expect(dit, "il ne doit jamais annoncer un encaissement qui a échoué").not.toMatch(/✅/);
    expect(dit).toMatch(/n'a pas été enregistré|Rien n'a changé/);
  });

  it("si la dette ne bouge pas, il prévient de ne pas relancer le client", async () => {
    const onStatut = vi.fn();
    tableQuiEchoue = "credits";
    await ouvrirEtEncaisser(3000, onStatut);

    await waitFor(() => expect(onStatut).toHaveBeenCalled());
    const dit = onStatut.mock.calls.map(c => c[0]).join(" | ");
    expect(dit).not.toMatch(/✅/);
    expect(dit, "le patron doit savoir que l'argent est compté mais la dette non")
      .toMatch(/bien comptés/);
    expect(dit).toMatch(/avant de le relancer/);
  });

  it("tout va bien : il confirme le montant encaissé", async () => {
    const onStatut = vi.fn();
    await ouvrirEtEncaisser(3000, onStatut);

    await waitFor(() => {
      const dit = onStatut.mock.calls.map(c => c[0]).join(" | ");
      expect(dit).toMatch(/✅/);
    });
  });
});
