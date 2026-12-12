import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

let ecritures = [];

vi.mock("../supabase", () => ({
  supabase: {
    from: () => {
      const b = {};
      b.select = () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) });
      b.update = (champs) => { ecritures.push(champs); return { eq: async () => ({ error: null }) }; };
      return b;
    },
  },
}));

vi.mock("../notifications", () => ({
  autorisationNotifs: () => "default",
  demanderNotifications: async () => "default",
}));

import Compte from "../components/Compte";

const BOUTIQUE = { id: "b-1", nom: "ETS TEST", ville: "Issia", taux_tva: 0 };

const PROPS = {
  email: "patron@exemple.ci",
  proprietaireId: "u-1",
  estPatron: true,
  boutiqueActive: BOUTIQUE,
  boutiques: [BOUTIQUE],
  vueGlobale: false,
  onClose: () => {}, onLogout: () => {}, onStatut: () => {},
  onExport: () => {}, onRestaurer: () => {},
};

const ouvrirIdentite = () => fireEvent.click(screen.getByText("Identité sur tes documents"));

beforeEach(() => { ecritures = []; });

describe("Le taux de TVA se règle dans Réglages, plus dans Stats", () => {
  it("le champ est là, à côté des mentions légales", async () => {
    render(<Compte {...PROPS} />);
    ouvrirIdentite();
    expect(await screen.findByLabelText("Taux de TVA (%)")).toBeTruthy();
  });

  it("montre le taux déjà enregistré", async () => {
    render(<Compte {...PROPS} boutiqueActive={{ ...BOUTIQUE, taux_tva: 18 }} />);
    ouvrirIdentite();
    expect((await screen.findByLabelText("Taux de TVA (%)")).value).toBe("18");
  });

  it("enregistre le taux saisi", async () => {
    render(<Compte {...PROPS} />);
    ouvrirIdentite();
    fireEvent.change(await screen.findByLabelText("Taux de TVA (%)"), { target: { value: "18" } });
    fireEvent.click(screen.getByText("OK"));
    await waitFor(() => expect(ecritures).toEqual([{ taux_tva: 18 }]));
  });

  it("accepte la virgule, comme on l'écrit ici", async () => {
    render(<Compte {...PROPS} />);
    ouvrirIdentite();
    fireEvent.change(await screen.findByLabelText("Taux de TVA (%)"), { target: { value: "9,5" } });
    fireEvent.click(screen.getByText("OK"));
    await waitFor(() => expect(ecritures).toEqual([{ taux_tva: 9.5 }]));
  });

  it("refuse un taux hors de 0–100 : des factures entières calculées faux", async () => {
    const dits = [];
    render(<Compte {...PROPS} onStatut={(m) => dits.push(m)} />);
    ouvrirIdentite();
    const champ = await screen.findByLabelText("Taux de TVA (%)");
    fireEvent.change(champ, { target: { value: "-5" } });
    fireEvent.click(screen.getByText("OK"));
    fireEvent.change(champ, { target: { value: "180" } });
    fireEvent.click(screen.getByText("OK"));
    await waitFor(() => expect(dits.filter(m => /entre 0 et 100/.test(m)).length).toBe(2));
    expect(ecritures).toEqual([]);
  });

  it("0 est accepté : c'est la désactivation", async () => {
    render(<Compte {...PROPS} boutiqueActive={{ ...BOUTIQUE, taux_tva: 18 }} />);
    ouvrirIdentite();
    fireEvent.change(await screen.findByLabelText("Taux de TVA (%)"), { target: { value: "0" } });
    fireEvent.click(screen.getByText("OK"));
    await waitFor(() => expect(ecritures).toEqual([{ taux_tva: 0 }]));
  });

  it("un employé ne règle pas la TVA de la boutique", async () => {
    render(<Compte {...PROPS} estPatron={false} />);
    expect(screen.queryByText("Identité sur tes documents")).toBeNull();
  });
});
