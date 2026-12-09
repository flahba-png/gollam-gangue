import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("../supabase", () => ({ supabase: {
  from: () => { const b = { select:()=>b, eq:()=>b, order:()=>b, insert:()=>b, update:()=>b, delete:()=>b,
    then:(r)=>Promise.resolve({ data: [], error: null }).then(r) }; return b; },
} }));

const ouvertures = [];
vi.stubGlobal("open", (url) => { ouvertures.push(url); return null; });

import Credits from "../components/Credits";

// Trois clients en retard de plus de 30 jours, dont un sans numéro.
const vieux = (jours) => {
  const d = new Date(); d.setDate(d.getDate() - jours);
  return `${String(d.getDate()).padStart(2,"0")}/${String(d.getMonth()+1).padStart(2,"0")}/${d.getFullYear()}`;
};
const CRED = [
  { id: 1, client: "AMADOU", client_phone: "2250700000001", article: "100x PATIN", total: 50000, avance: 0, reste_a_payer: 50000, date: vieux(70) },
  { id: 2, client: "SALIF", client_phone: "2250700000002", article: "2x PNEU", total: 36000, avance: 0, reste_a_payer: 36000, date: vieux(50) },
  { id: 3, client: "MME KONE", client_phone: "", article: "1x BATTERIE", total: 18000, avance: 0, reste_a_payer: 18000, date: vieux(40) },
];

const rendre = () => {
  const onStatut = vi.fn();
  render(<Credits credits={CRED} kpi={{ dettes: 104000 }} boutiqueId="b1"
    boutique={{ nom: "Boutique Test" }} onStatut={onStatut} onRefresh={() => {}} />);
  return { onStatut };
};
const bouton = (regex) => [...document.querySelectorAll("button")].find(b => regex.test(b.textContent));

beforeEach(() => { ouvertures.length = 0; });

describe("Relancer plusieurs clients : une discussion à la fois, et sans mentir", () => {
  it("n'ouvre qu'une seule discussion par clic, pas toutes d'un coup", async () => {
    const { onStatut } = rendre();
    await userEvent.click(bouton(/Relancer les retards un par un/));
    // Avant correction : l'app ouvrait 2 fenêtres d'affilée et annonçait
    // « 2 relance(s) ouverte(s) ». Une seule partait réellement.
    expect(ouvertures.length).toBe(0);
    await userEvent.click(bouton(/Ouvrir WhatsApp pour AMADOU/));
    expect(ouvertures.length).toBe(1);
    expect(decodeURIComponent(ouvertures[0])).toContain("2250700000001");
  });

  it("passe au client suivant, et dit où on en est", async () => {
    rendre();
    await userEvent.click(bouton(/Relancer les retards un par un/));
    expect(screen.getByText(/Client 1 sur 2/)).toBeTruthy();
    await userEvent.click(bouton(/Ouvrir WhatsApp pour AMADOU/));
    await waitFor(() => expect(screen.getByText(/Client 2 sur 2/)).toBeTruthy());
    expect(bouton(/Ouvrir WhatsApp pour SALIF/)).toBeTruthy();
  });

  it("ne compte pas les clients sans numéro, et les nomme", async () => {
    rendre();
    // MME KONE n'a pas de numéro : la relancer ouvrirait le carnet
    // d'adresses de WhatsApp, ce que le patron prenait pour un bug.
    expect(bouton(/Relancer les retards un par un \(2\)/)).toBeTruthy();
    expect(screen.getByText(/sans numéro/).textContent).toContain("MME KONE");
    expect(screen.getByText(/sans numéro/)).toBeTruthy();
  });

  it("annonce la fin au lieu de laisser le panneau ouvert", async () => {
    const { onStatut } = rendre();
    await userEvent.click(bouton(/Relancer les retards un par un/));
    await userEvent.click(bouton(/Ouvrir WhatsApp pour AMADOU/));
    await waitFor(() => expect(bouton(/Ouvrir WhatsApp pour SALIF/)).toBeTruthy());
    await userEvent.click(bouton(/Ouvrir WhatsApp pour SALIF/));
    await waitFor(() => {
      const dit = onStatut.mock.calls.map(c => c[0]).join(" | ");
      expect(dit).toMatch(/parcouru tous les clients/);
    });
    expect(bouton(/Relancer les retards un par un/)).toBeTruthy();
  });
});
