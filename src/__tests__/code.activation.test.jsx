import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

/* Le commerçant paie comme il veut, puis tape un code : son abonnement
   s'ouvre tout seul, la nuit comme le dimanche. Décidé avec le patron le
   10 déc. 2026.

   TOUT LE CONTRÔLE EST DANS LA BASE. L'app ne décide rien — elle transmet
   et affiche. C'est la seule façon sûre : ce qui serait décidé ici est
   contournable depuis la console du navigateur. Ces tests vérifient donc
   ce que l'app ENVOIE et ce qu'elle MONTRE, jamais qu'elle juge. */

let reponse = { data: { ok: true, jours: 30, plan: "pro" }, error: null };
let codeEnvoye = null;

vi.mock("../codes", async (vrai) => ({
  ...(await vrai()),
  rechargerApp: () => {},   // jsdom refuse de redéfinir window.location.reload
}));

vi.mock("../supabase", () => ({
  supabase: {
    rpc: async (nom, args) => { codeEnvoye = { nom, args }; return reponse; },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }),
  },
}));

import Paywall from "../components/Paywall";

const ABO = { plan: "essai", date_fin: "2020-01-01T00:00:00.000Z" };
const afficher = () =>
  render(<Paywall abonnement={ABO} nomBoutique="Q" email="a@b.ci" nbBoutiques={1} />);

const champ = () => screen.getByLabelText("Code d'activation");
const activer = () => userEvent.click(screen.getByText("Activer"));

describe("activer par code", () => {
  beforeEach(() => {
    codeEnvoye = null;
    reponse = { data: { ok: true, jours: 30, plan: "pro" }, error: null };
  });

  it("le champ est là, même dans un pays sans tarif", async () => {
    const { appliquerDevise } = await import("../theme");
    appliquerDevise("GNF");
    afficher();
    expect(champ(), "un code peut être donné partout").toBeTruthy();
    appliquerDevise("XOF");
  });

  it("envoie le code nettoyé, pas ce qui a été tapé", async () => {
    afficher();
    await userEvent.type(champ(), "  glm-4k7p-9xq2 ");
    await activer();
    await waitFor(() => expect(codeEnvoye).toBeTruthy());
    expect(codeEnvoye.nom).toBe("utiliser_code");
    expect(codeEnvoye.args.p_code, "minuscules, espaces et tirets doivent disparaître")
      .toBe("GLM4K7P9XQ2");
  });

  it("dit que c'est bon, et combien de jours", async () => {
    afficher();
    await userEvent.type(champ(), "GLM-4K7P-9XQ2");
    await activer();
    expect(await screen.findByText(/30 jours ajoutés/)).toBeTruthy();
  });

  it("un code déjà utilisé est expliqué, pas juste refusé", async () => {
    reponse = { data: { ok: false, erreur: "deja_utilise" }, error: null };
    afficher();
    await userEvent.type(champ(), "GLM-4K7P-9XQ2");
    await activer();
    const m = await screen.findByText(/déjà servi/);
    expect(m.textContent).toMatch(/écris-nous/i);
  });

  it("un code inconnu ne fait pas croire à une panne", async () => {
    reponse = { data: { ok: false, erreur: "inconnu" }, error: null };
    afficher();
    await userEvent.type(champ(), "GLM-ZZZZ-ZZZZ");
    await activer();
    expect(await screen.findByText(/n'existe pas/)).toBeTruthy();
  });

  it("une coupure réseau rassure sur le code", async () => {
    // Le commerçant a payé : il doit savoir que son code n'est pas perdu.
    reponse = { data: null, error: { message: "fetch failed" } };
    afficher();
    await userEvent.type(champ(), "GLM-4K7P-9XQ2");
    await activer();
    expect(await screen.findByText(/reste valable/)).toBeTruthy();
  });

  it("trop d'essais : on le dit, et on donne une issue", async () => {
    reponse = { data: { ok: false, erreur: "trop_d_essais" }, error: null };
    afficher();
    await userEvent.type(champ(), "GLM-4K7P-9XQ2");
    await activer();
    expect(await screen.findByText(/Attends une heure/)).toBeTruthy();
  });

  it("un champ vide n'appelle pas la base", async () => {
    afficher();
    await activer();
    await waitFor(() => expect(screen.getByText(/Entre ton code/)).toBeTruthy());
    expect(codeEnvoye, "rien ne doit partir").toBeNull();
  });

  it("n'active jamais rien lui-même : il ne fait qu'appeler la base", () => {
    const src = require("node:fs").readFileSync("src/components/Paywall.jsx", "utf8");
    expect(src, "l'app ne doit pas écrire la date de fin")
      .not.toMatch(/from\("abonnements"\)/);
    expect(src).toContain('rpc("utiliser_code"');
  });
});
