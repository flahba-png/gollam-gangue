import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Verrou from "../components/Verrou";

const GENS = [
  { nom: "Patron", email: "patron@exemple.test" },
  { nom: "Awa", email: "awa@exemple.test" },
  { nom: "Moussa", email: "moussa@exemple.test" },
];

const taper = async (chiffres) => {
  for (const c of chiffres) await userEvent.click(screen.getByRole("button", { name: c }));
};

describe("Écran de verrou — appareil du comptoir", () => {
  it("demande QUI avant de demander le code, quand ils sont plusieurs", () => {
    render(<Verrou mode="ouvrir" comptes={GENS} onValider={vi.fn()} />);
    expect(screen.getByText("Qui travaille ?")).toBeTruthy();
    for (const g of GENS) expect(screen.getByText(g.nom)).toBeTruthy();
  });

  it("va droit au clavier quand il n'y a qu'une personne", () => {
    render(<Verrou mode="ouvrir" comptes={[GENS[1]]} onValider={vi.fn()} />);
    expect(screen.queryByText("Qui travaille ?")).toBe(null);
    expect(screen.getByText("Bonjour Awa")).toBeTruthy();
  });

  it("envoie le code AVEC l'email de la personne touchée", async () => {
    const onValider = vi.fn().mockResolvedValue({ ok: true });
    render(<Verrou mode="ouvrir" comptes={GENS} onValider={onValider} />);
    await userEvent.click(screen.getByText("Awa"));
    expect(screen.getByText("Bonjour Awa")).toBeTruthy();
    await taper("222222");
    await waitFor(() => expect(onValider).toHaveBeenCalled());
    expect(onValider).toHaveBeenCalledWith("222222", "awa@exemple.test");
  });

  it("ne confond pas deux personnes : le patron reçoit bien son email", async () => {
    const onValider = vi.fn().mockResolvedValue({ ok: true });
    render(<Verrou mode="ouvrir" comptes={GENS} onValider={onValider} />);
    await userEvent.click(screen.getByText("Patron"));
    await taper("111111");
    await waitFor(() => expect(onValider).toHaveBeenCalled());
    expect(onValider.mock.calls[0][1]).toBe("patron@exemple.test");
  });

  it("propose d'inscrire quelqu'un de plus", async () => {
    const onAjouter = vi.fn();
    render(<Verrou mode="ouvrir" comptes={GENS} onValider={vi.fn()} onAjouter={onAjouter} />);
    await userEvent.click(screen.getByText(/Ajouter quelqu'un sur cet appareil/));
    expect(onAjouter).toHaveBeenCalled();
  });

  it("ne montre pas la liste quand on vient CRÉER un code", () => {
    render(<Verrou mode="creer" comptes={GENS} onValider={vi.fn()} />);
    expect(screen.queryByText("Qui travaille ?")).toBe(null);
    expect(screen.getByText("Choisis un code")).toBeTruthy();
  });
});
