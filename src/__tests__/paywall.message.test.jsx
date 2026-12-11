import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

/* LE MESSAGE D'ABONNEMENT DOIT PORTER LE PLAN DEMANDÉ.

   Les deux boutons — « Prendre l'abonnement Pro » et, sous la carte
   Entreprise, « Parler à quelqu'un » — envoyaient le MÊME message, avec
   le prix du Pro. Un commerçant lisait 25 000 F sur la carte Entreprise,
   cliquait, et le patron recevait une demande chiffrée à 5 000 F.

   Il devait alors annoncer cinq fois le prix que le client venait de
   lire : céder 20 000 F par mois, ou passer pour quelqu'un qui change
   ses prix en cours de route. Devant un commerçant, les deux coûtent
   cher.

   Le défaut ne se voyait pas à l'écran : les deux cartes affichaient
   déjà le bon prix. Il était dans le message qui part. */

const envois = [];
vi.mock("../theme", async (original) => {
  const vrai = await original();
  return { ...vrai, envoyerWhatsApp: (tel, msg) => envois.push(msg) };
});

const Paywall = (await import("../components/Paywall")).default;

const base = {
  abonnement: { plan: "essai", date_fin: "2026-01-01" },
  nomBoutique: "Boutique Gangue",
  email: "x@y.z",
  stats: { boutiques: 1, produits: 40, ventes: 120, ca: 900000 },
  onDeconnexion: () => {},
};

beforeEach(() => { envois.length = 0; });

// Le séparateur de milliers est un espace insécable en français : on ne le
// fige pas dans les attentes, sinon le test casse au premier changement de
// format sans que rien de réel ne soit cassé.
describe("le message qui part sur WhatsApp", () => {
  it("le bouton Pro annonce le Pro, au prix du Pro", async () => {
    render(<Paywall {...base} nbBoutiques={1} />);
    await userEvent.click(screen.getByText(/Prendre l'abonnement Pro/i));
    expect(envois).toHaveLength(1);
    expect(envois[0]).toContain("Plan : Pro");
    expect(envois[0]).toMatch(/Montant : 5.?000/);
  });

  it("le bouton Entreprise annonce l'Entreprise, à SON prix", async () => {
    // C'est précisément ce qui manquait.
    render(<Paywall {...base} nbBoutiques={1} />);
    await userEvent.click(screen.getByText(/Parler à quelqu'un/i));
    expect(envois).toHaveLength(1);
    expect(envois[0]).toContain("Plan : Entreprise");
    expect(envois[0]).toMatch(/Montant : 25.?000/);
  });

  it("une seule boutique en Entreprise coûte bien 25 000, pas 5 000", async () => {
    /* Le cas exact du commerçant d'une boutique qui a besoin des
       permissions ou du journal : il ne paie pas le tarif d'une
       boutique, il paie le plan. */
    render(<Paywall {...base} nbBoutiques={1} />);
    await userEvent.click(screen.getByText(/Parler à quelqu'un/i));
    expect(envois[0]).not.toMatch(/Montant : 5.?000/);
  });

  it("le plan figure toujours dans le message, quel que soit le bouton", async () => {
    // Sans lui, le patron doit deviner ce que le client a cliqué.
    render(<Paywall {...base} nbBoutiques={3} />);
    await userEvent.click(screen.getByText(/Prendre l'abonnement Pro/i));
    expect(envois[0]).toMatch(/^.*Plan : /ms);
  });

  it("le nombre de boutiques reste indiqué, pour vérifier le calcul", async () => {
    render(<Paywall {...base} nbBoutiques={3} />);
    await userEvent.click(screen.getByText(/Prendre l'abonnement Pro/i));
    expect(envois[0]).toContain("Nombre de boutiques : 3");
    expect(envois[0]).toMatch(/Montant : 15.?000/);
  });
});
