import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

/* ===== LE PLAN D'UN CODE D'ACTIVATION =====

   `plan: "pro"` était écrit en dur dans la fabrication des codes. Il
   était donc impossible de VENDRE un abonnement Entreprise par code.

   Or le code est exactement ce qui permet de vendre sans être là : on en
   confie un lot à un revendeur, et le commerçant active tout seul. Le
   client Entreprise — celui qui paie cinq fois plus — était le seul
   qu'il fallait activer à la main, un par un.

   Et le montant enregistré valait toujours 5 000 F : le chiffre
   d'affaires de l'écran Admin comptait donc les ventes Entreprise au
   tarif du Pro.

   La base savait déjà faire : utiliser_code écrit v_code.plan dans
   l'abonnement, et aucune contrainte ne limite la colonne. Tout le
   défaut était dans cet écran. */

// Codes entièrement inventés : aucun vrai code vendu n'apparaît ici.
const FAUX = [
  { code: "AAABBBBCCCCC", plan: "pro", jours: 30, montant: 5000,
    lot: "revendeur essai", utilise_le: null },
  { code: "DDDEEEEFFFFF", plan: "entreprise", jours: 30, montant: 25000,
    lot: "revendeur essai", utilise_le: null },
];

// On capture ce que l'écran essaie d'écrire, sans jamais toucher de base.
const insertions = [];
vi.mock("../supabase", () => ({
  supabase: {
    from: () => {
      const b = {};
      b.select = () => b;
      b.order = () => b;
      b.limit = async () => ({ data: FAUX, error: null });
      b.insert = async (lignes) => { insertions.push(...lignes); return { error: null }; };
      b.delete = () => b;
      b.eq = async () => ({ error: null });
      return b;
    },
  },
}));

const envois = [];
vi.mock("../theme", async (original) => {
  const vrai = await original();
  return { ...vrai, envoyerWhatsApp: (tel, msg) => envois.push(msg) };
});

const CodesActivation = (await import("../components/CodesActivation")).default;

beforeEach(() => { insertions.length = 0; envois.length = 0; });

const rendre = async () => {
  const onStatut = vi.fn();
  render(<CodesActivation onStatut={onStatut} />);
  await waitFor(() => expect(screen.getByText(/AAA-BBBB/)).toBeInTheDocument());
  return { onStatut };
};

describe("fabriquer des codes", () => {
  it("laisse choisir entre Pro et Entreprise", async () => {
    // Le choix n'existait pas : tout code était un code Pro.
    await rendre();
    expect(screen.getByRole("button", { name: /^Pro · / })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Entreprise · / })).toBeInTheDocument();
  });

  it("annonce le prix de chaque plan sur son bouton", async () => {
    await rendre();
    expect(screen.getByRole("button", { name: /^Pro · / }).textContent).toMatch(/5.?000/);
    expect(screen.getByRole("button", { name: /^Entreprise · / }).textContent).toMatch(/25.?000/);
  });

  it("par défaut, un code reste un code Pro à 5 000 F", async () => {
    // Le défaut le plus courant doit rester le plus facile.
    await rendre();
    await userEvent.click(screen.getByRole("button", { name: /^Créer/ }));
    await waitFor(() => expect(insertions.length).toBeGreaterThan(0));
    expect(insertions[0].plan).toBe("pro");
    expect(insertions[0].montant).toBe(5000);
  });

  it("un code Entreprise s'enregistre en Entreprise, à 25 000 F", async () => {
    /* C'est le cœur du correctif : le plan ET le montant doivent
       suivre, sinon le chiffre d'affaires compte une vente Entreprise
       au tarif du Pro. */
    await rendre();
    await userEvent.click(screen.getByRole("button", { name: /^Entreprise · / }));
    await userEvent.click(screen.getByRole("button", { name: /^Créer/ }));
    await waitFor(() => expect(insertions.length).toBeGreaterThan(0));
    expect(insertions[0].plan).toBe("entreprise");
    expect(insertions[0].montant).toBe(25000);
  });

  it("le montant d'un code annuel suit le plan, deux mois offerts compris", async () => {
    // 1 an = 10 mois payés. Entreprise : 25 000 x 10 = 250 000.
    await rendre();
    await userEvent.click(screen.getByRole("button", { name: /^Entreprise · / }));
    await userEvent.click(screen.getByRole("button", { name: "1 an" }));
    await userEvent.click(screen.getByRole("button", { name: /^Créer/ }));
    await waitFor(() => expect(insertions.length).toBeGreaterThan(0));
    expect(insertions[0].montant).toBe(250000);
    expect(insertions[0].jours).toBe(365);
  });

  it("tous les codes d'un lot portent le même plan", async () => {
    await rendre();
    await userEvent.click(screen.getByRole("button", { name: /^Entreprise · / }));
    await userEvent.click(screen.getByRole("button", { name: /^Créer/ }));
    await waitFor(() => expect(insertions.length).toBeGreaterThan(1));
    expect(insertions.every(l => l.plan === "entreprise")).toBe(true);
  });
});

describe("relire et transmettre un code", () => {
  it("la liste dit le plan de chaque code", async () => {
    /* Sans lui, deux codes de même durée sont indistinguables dans la
       liste : impossible de savoir ce qu'on est en train de vendre. */
    await rendre();
    const pro = screen.getByText(/AAA-BBBB/).closest("div").parentElement;
    expect(pro.textContent).toMatch(/Pro · 30 jours/);
    const ent = screen.getByText(/DDD-EEEE/).closest("div").parentElement;
    expect(ent.textContent).toMatch(/Entreprise · 30 jours/);
  });

  it("le message WhatsApp dit ce que le code ouvre", async () => {
    // Le commerçant doit savoir ce qu'il a acheté avant de taper le code.
    await rendre();
    // Visé par le libellé d'accessibilité : il porte le code, donc il
    // désigne la bonne ligne sans dépendre de la forme du HTML.
    await userEvent.click(screen.getByRole("button", { name: /Envoyer le code DDD-EEEE.*WhatsApp/ }));
    expect(envois).toHaveLength(1);
    expect(envois[0]).toContain("en Entreprise");
  });
});
