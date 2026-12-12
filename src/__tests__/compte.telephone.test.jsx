import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";

// Ce que la base contient au départ, et ce qu'on lui a écrit.
let telEnBase = null;
let erreurLecture = null;
let ecritures = [];

vi.mock("../supabase", () => ({
  supabase: {
    from: () => {
      const b = {};
      b.select = () => b;
      b.eq = (col, val) => { b._eq = [col, val]; return b._op === "update" ? Promise.resolve({ error: null }) : b; };
      b.maybeSingle = () => Promise.resolve(
        erreurLecture ? { data: null, error: erreurLecture } : { data: { telephone: telEnBase }, error: null },
      );
      b.update = (champs) => { b._op = "update"; ecritures.push(champs); return b; };
      return b;
    },
  },
}));

vi.mock("../notifications", () => ({
  autorisationNotifs: () => "default",
  demanderNotifications: async () => "default",
}));

import Compte from "../components/Compte";

const PROPS = {
  email: "patron@exemple.ci",
  proprietaireId: "u-1",
  estPatron: true,
  onClose: () => {},
  onLogout: () => {},
  onStatut: () => {},
  onExport: () => {},
  onRestaurer: () => {},
};

const ouvrirMonCompte = () => {
  fireEvent.click(screen.getByText("Mon compte"));
};

beforeEach(() => { telEnBase = null; erreurLecture = null; ecritures = []; });

describe("Téléphone du patron dans Mon compte", () => {
  it("affiche le champ, vide, quand aucun numéro n'est enregistré", async () => {
    render(<Compte {...PROPS} />);
    ouvrirMonCompte();
    const champ = await screen.findByLabelText("Téléphone");
    expect(champ.value).toBe("");
  });

  it("montre le numéro déjà enregistré", async () => {
    telEnBase = "0700000000";
    render(<Compte {...PROPS} />);
    ouvrirMonCompte();
    await waitFor(() => expect(screen.getByLabelText("Téléphone").value).toBe("0700000000"));
  });

  it("écrit le numéro saisi dans l'abonnement", async () => {
    render(<Compte {...PROPS} />);
    ouvrirMonCompte();
    const champ = await screen.findByLabelText("Téléphone");
    fireEvent.change(champ, { target: { value: "0701020304" } });
    fireEvent.click(screen.getByText("Enregistrer"));
    await waitFor(() => expect(ecritures).toEqual([{ telephone: "0701020304" }]));
  });

  it("refuse un numéro trop court : un faux numéro est pire que pas de numéro", async () => {
    const dits = [];
    render(<Compte {...PROPS} onStatut={(m) => dits.push(m)} />);
    ouvrirMonCompte();
    const champ = await screen.findByLabelText("Téléphone");
    fireEvent.change(champ, { target: { value: "0701" } });
    fireEvent.click(screen.getByText("Enregistrer"));
    await waitFor(() => expect(dits.some(m => /trop court/i.test(m))).toBe(true));
    expect(ecritures).toEqual([]);
  });

  it("un champ vidé retire le numéro au lieu d'écrire une chaîne vide", async () => {
    telEnBase = "0700000000";
    render(<Compte {...PROPS} />);
    ouvrirMonCompte();
    await waitFor(() => expect(screen.getByLabelText("Téléphone").value).toBe("0700000000"));
    fireEvent.change(screen.getByLabelText("Téléphone"), { target: { value: "" } });
    fireEvent.click(screen.getByText("Enregistrer"));
    await waitFor(() => expect(ecritures).toEqual([{ telephone: null }]));
  });

  it("le bouton reste inactif tant que rien n'a changé", async () => {
    telEnBase = "0700000000";
    render(<Compte {...PROPS} />);
    ouvrirMonCompte();
    await waitFor(() => expect(screen.getByLabelText("Téléphone").value).toBe("0700000000"));
    expect(screen.getByText("Enregistrer").disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Téléphone"), { target: { value: "0700000001" } });
    expect(screen.getByText("Enregistrer").disabled).toBe(false);
  });

  it("une lecture en panne n'écrit jamais rien en base", async () => {
    telEnBase = "0700000000";
    erreurLecture = { message: "Failed to fetch" };
    render(<Compte {...PROPS} />);
    ouvrirMonCompte();
    const champ = await screen.findByLabelText("Téléphone");
    // Le champ est vide et le bouton inactif : impossible d'écraser le
    // vrai numéro par du vide. C'est le bouton qui garantit ça, pas la
    // lecture — vérifié par mutation, la garde sur `error` seule ne
    // changeait rien ici.
    expect(champ.value).toBe("");
    expect(screen.getByText("Enregistrer").disabled).toBe(true);
    fireEvent.click(screen.getByText("Enregistrer"));
    expect(ecritures).toEqual([]);
  });

  it("un employé ne voit pas ce champ : l'abonnement n'est pas le sien", async () => {
    render(<Compte {...PROPS} estPatron={false} />);
    ouvrirMonCompte();
    await screen.findByText("Changer le mot de passe");
    expect(screen.queryByLabelText("Téléphone")).toBeNull();
  });
});
