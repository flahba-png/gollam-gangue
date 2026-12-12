import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, act } from "@testing-library/react";

// On contrôle à la main le moment où Supabase répond, pour reproduire le
// délai réel de relecture de la session sur le disque.
let repondre;
// Le rappel que l'app donne à onAuthStateChange : on veut pouvoir le
// déclencher nous-mêmes, comme la librairie le fait à l'abonnement.
let notifier;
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
      onAuthStateChange: (cb) => { notifier = cb; return { data: { subscription: { unsubscribe: () => {} } } }; },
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

beforeEach(() => { repondre = undefined; notifier = undefined; localStorage.clear(); });

const SESSION_STOCKEE = {
  access_token: "jeton-expire", refresh_token: "jeton-renouvellement",
  expires_at: 1, user: { id: "u-1", email: "boutique@exemple.ci" },
};
const poserSessionSurLAppareil = () =>
  localStorage.setItem("sb-abcdef-auth-token", JSON.stringify(SESSION_STOCKEE));
// Ce que la librairie renvoie quand le jeton a expiré et que le
// renouvellement n'a pas pu partir : pas de session, et une erreur réseau.
const ERREUR_RESEAU = { name: "AuthRetryableFetchError", message: "Failed to fetch" };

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

describe("Ouverture sans données internet", () => {
  // Le défaut signalé le 12 décembre 2026 : « pourquoi quand on ouvre Gollam
  // sans activer les données internet, ça ouvre sur l'écran de connexion
  // comme au début ? » Le jeton d'accès expire en une heure ; son
  // renouvellement demande le réseau. Sans réseau, la librairie répond
  // `null` — alors que la session est toujours sur l'appareil.
  it("n'affiche PAS l'écran de connexion : la session est encore sur l'appareil", async () => {
    poserSessionSurLAppareil();
    render(<App />);
    repondre({ data: { session: null }, error: ERREUR_RESEAU });
    await waitFor(() => expect(screen.queryByText("Gollam")).toBeNull());
    expect(screen.queryByPlaceholderText("Email")).toBeNull();
    expect(screen.queryByPlaceholderText("Mot de passe")).toBeNull();
  });

  it("INITIAL_SESSION à null n'efface pas la session reprise", async () => {
    poserSessionSurLAppareil();
    render(<App />);
    repondre({ data: { session: null }, error: ERREUR_RESEAU });
    await waitFor(() => expect(screen.queryByText("Gollam")).toBeNull());
    // La librairie notifie aussi l'abonné, hors ligne, avec `null`. Écrire ce
    // `null` ramènerait l'écran de connexion une seconde plus tard.
    //
    // `act` n'est pas un détail : sans lui, le rendu déclenché par la
    // notification n'a pas encore eu lieu quand on regarde, et le test
    // passerait même avec le défaut en place (vérifié par mutation).
    await act(async () => { notifier("INITIAL_SESSION", null); });
    expect(screen.queryByPlaceholderText("Email")).toBeNull();
    expect(screen.queryByPlaceholderText("Mot de passe")).toBeNull();
  });

  it("une déconnexion vraie, elle, ramène bien l'écran de connexion", async () => {
    poserSessionSurLAppareil();
    render(<App />);
    repondre({ data: { session: null }, error: ERREUR_RESEAU });
    await waitFor(() => expect(screen.queryByText("Gollam")).toBeNull());
    await act(async () => { notifier("SIGNED_OUT", null); });
    await waitFor(() => expect(screen.getByPlaceholderText("Email")).toBeTruthy());
  });

  it("rien sur l'appareil : l'écran de connexion reste la bonne réponse", async () => {
    render(<App />);
    repondre({ data: { session: null }, error: ERREUR_RESEAU });
    await waitFor(() => expect(screen.getByPlaceholderText("Email")).toBeTruthy());
  });
});
