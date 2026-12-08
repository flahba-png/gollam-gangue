import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

// On contrôle à la main le moment où Supabase répond, pour reproduire le
// délai réel de relecture de la session sur le disque.
let repondre;
const sessionDifferee = () => new Promise(r => { repondre = r; });

vi.mock("../verrou", () => ({
  verrouPose: () => false, codeMemorise: () => null, listeComptes: () => [],
  compteActif: () => null, oublierCompteActif: () => {}, oublierCode: () => {},
  retirerCompte: () => 0, poserVerrou: async () => {}, ouvrirVerrou: async () => null,
  rafraichirVerrou: async () => {}, lireVerrou: () => null, stockageMemoire: {},
  memoriserCode: () => {},
}));

vi.mock("../supabase", () => ({
  supabase: {
    auth: {
      getSession: () => sessionDifferee(),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
    from: () => { const b = {}; b.select = () => b; b.eq = () => b; b.is = () => b;
      b.ilike = async () => ({ data: [], error: null }); b.order = async () => ({ data: [], error: null });
      b.maybeSingle = async () => ({ data: null, error: null }); b.update = () => b; b.insert = () => b;
      return b; },
    rpc: async () => ({ data: false, error: null }),
    channel: () => ({ on: function () { return this; }, subscribe: () => {} }),
    removeChannel: () => {},
  },
  protegerStockageLocal: async () => ({ possible: false }),
}));

import App from "../App";

beforeEach(() => { repondre = undefined; });

describe("Ouverture de l'app : ne pas réclamer le mot de passe pour rien", () => {
  it("n'affiche PAS l'écran de connexion pendant que la session est relue", async () => {
    render(<App />);
    // Supabase n'a pas encore répondu : à cet instant, le commerçant ne doit
    // voir ni champ email ni champ mot de passe. C'est le défaut qu'il
    // signalait — il croyait être déconnecté et retapait son mot de passe.
    expect(screen.queryByPlaceholderText("Email")).toBeNull();
    expect(screen.queryByPlaceholderText("Mot de passe")).toBeNull();
    expect(screen.getByText("Gollam")).toBeTruthy();   // écran d'attente
  });

  it("affiche l'écran de connexion une fois qu'on sait que personne n'est connecté", async () => {
    render(<App />);
    repondre({ data: { session: null } });
    await waitFor(() => expect(screen.getByPlaceholderText("Email")).toBeTruthy());
  });
});
