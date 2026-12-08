import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

// Ce qu'on a demandé à Supabase, capturé sans jamais rien envoyer.
const appels = { signUp: [], reset: [] };

vi.mock("../supabase", () => ({
  supabase: {
    auth: {
      signUp: async (args) => { appels.signUp.push(args); return { data: { user: { id: "u1" } }, error: null }; },
      resetPasswordForEmail: async (email, opts) => { appels.reset.push({ email, opts }); return { error: null }; },
      signInWithPassword: async () => ({ data: {}, error: null }),
    },
    // Après l'inscription, l'écran crée la première boutique du patron.
    // Sans ce faux, la promesse échoue en arrière-plan : le test passerait
    // quand même, mais en laissant traîner une erreur non gérée.
    from: () => ({ insert: async () => ({ error: null }) }),
  },
}));

import Auth from "../components/Auth";

beforeEach(() => { appels.signUp.length = 0; appels.reset.length = 0; });

// Les liens que Supabase envoie par email (confirmation, mot de passe oublié)
// pointent par défaut vers l'adresse inscrite dans « Site URL ». Après la
// migration de Netlify vers Cloudflare, cette adresse est restée périmée :
// un commerçant qui cliquait tombait dans le vide. On impose donc à chaque
// envoi l'adresse d'où vient réellement l'utilisateur.
describe("Emails d'authentification : le lien doit revenir sur CE site", () => {
  it("l'inscription dit à Supabase où renvoyer le commerçant", async () => {
    render(<Auth />);
    await userEvent.click(screen.getByText("Inscription"));
    // Le formulaire patron demande aussi la boutique et la ville : sans elles,
    // le navigateur bloque l'envoi et le test ne prouverait rien.
    await userEvent.type(screen.getByPlaceholderText("Nom de votre boutique"), "Quincaillerie Test");
    await userEvent.type(screen.getByPlaceholderText(/^Ville/), "Bouaké");
    await userEvent.type(screen.getByPlaceholderText("Email"), "test@exemple.test");
    await userEvent.type(screen.getByPlaceholderText("Mot de passe"), "motdepasse123");
    const form = document.querySelector("form");
    form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));

    await waitFor(() => expect(appels.signUp.length).toBe(1));
    expect(appels.signUp[0].options.emailRedirectTo).toBe(window.location.origin);
  });

  it("la réinitialisation du mot de passe le dit aussi", async () => {
    render(<Auth />);
    await userEvent.click(screen.getByText("Mot de passe oublié ?"));
    await userEvent.type(screen.getByPlaceholderText("Email"), "test@exemple.test");
    const form = document.querySelector("form");
    form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));

    await waitFor(() => expect(appels.reset.length).toBe(1));
    expect(appels.reset[0].opts.redirectTo).toBe(window.location.origin);
  });
});
