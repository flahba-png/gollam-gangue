/* Deux fiches pour une personne : le numéro tranche.

   « Ahmad » et « Flaba » au même numéro faisaient deux contacts dans la
   liste, alors que c'était un seul client. Rien dans les deux noms ne
   permettait de le deviner — seul le téléphone le disait.

   Ce fichier garde surtout ce que la fusion NE DOIT PAS faire : elle ne
   doit rien masquer. Si l'on réunit les deux fiches et qu'on affiche
   « Flaba », tout ce qui a été enregistré sous « Ahmad » doit rester
   visible. Faire disparaître des achats ou des dettes serait bien pire que
   le doublon qu'on corrige. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

let clientsEnBase = [];
let inserts = [];
vi.mock("../supabase", () => {
  const faire = (table) => {
    const b = {
      select: () => b, eq: () => b, ilike: () => b, in: () => b, order: () => b, not: () => b,
      single: () => Promise.resolve({ data: null, error: null }),
      insert: (v) => { inserts.push({ table, v }); return Promise.resolve({ data: null, error: null }); },
      update: () => ({ eq: () => Promise.resolve({ error: null }), ilike: () => Promise.resolve({ error: null }) }),
      delete: () => ({ eq: () => Promise.resolve({ error: null }) }),
      then: (r) => Promise.resolve({ data: table === "clients" ? clientsEnBase : [], error: null }).then(r),
    };
    return b;
  };
  return { supabase: { from: faire } };
});
vi.mock("../affiche", () => ({ compresserPhoto: vi.fn(async () => "data:image/jpeg;base64,X") }));

import SuiviClient from "../components/SuiviClient";

const TEL = "2250700000001";
const credit = (id, client, phone, article, reste) => ({
  id, client, client_phone: phone, article,
  total: reste, avance: 0, reste_a_payer: reste, date: "08/12/2026",
  created_at: `2026-12-${id.padStart(2, "0")}T10:00:00Z`,
});
const vente = (id, client, phone, montant, texte, jour = "01") => ({
  id, type: "vente", montant, date_iso: `2026-12-${jour}`, heure: "10:00",
  created_at: `2026-12-${jour}T10:00:00Z`, texte,
  details_facture: { client, clientPhone: phone, article: texte },
});

const poser = (credits, historique = []) => {
  render(<SuiviClient credits={credits} historique={historique} boutiqueId="b1"
    boutique={{ nom: "Boutique Test" }} boutiqueActive={{ id: "b1" }}
    monNom="Patron" onStatut={vi.fn()} onRefresh={() => {}} />);
  return { user: userEvent.setup() };
};

beforeEach(() => { clientsEnBase = []; inserts = []; try { localStorage.clear(); } catch { /* vide */ } });

describe("Suivi Client : un numéro, un contact", () => {
  it("réunit deux noms sans rapport portant le même numéro", async () => {
    poser([credit("1", "Ahmad", TEL, "1x Batterie", 10000),
           credit("2", "Flaba", TEL, "2x Pneu", 15000)]);
    // Un seul contact, pas deux.
    await waitFor(() => expect(screen.getByText(/aussi :/i)).toBeTruthy());
    expect(screen.getByText(/aussi : Ahmad/i)).toBeTruthy();
  });

  it("additionne la dette des deux fiches", async () => {
    poser([credit("1", "Ahmad", TEL, "1x Batterie", 10000),
           credit("2", "Flaba", TEL, "2x Pneu", 15000)]);
    await waitFor(() => expect(screen.getByText(/aussi :/i)).toBeTruthy());
    expect(screen.getByText(/25[\s  ]?000/)).toBeTruthy();
  });

  it("affiche le nom le plus récent, celui qu'on écrit aujourd'hui", async () => {
    poser([credit("1", "Ahmad", TEL, "1x Batterie", 10000),
           credit("2", "Flaba", TEL, "2x Pneu", 15000)]);
    // « Flaba » est le crédit le plus récent (created_at du 02 contre le 01).
    await waitFor(() => expect(screen.getByText(/aussi : Ahmad/i)).toBeTruthy());
  });

  it("PIÈGE : deux personnes SANS numéro restent deux contacts", async () => {
    poser([credit("1", "Amadou", null, "1x Batterie", 10000),
           credit("2", "Fatou", null, "2x Pneu", 15000)]);
    await waitFor(() => expect(screen.getByText("Amadou")).toBeTruthy());
    expect(screen.getByText("Fatou")).toBeTruthy();
    expect(screen.queryByText(/aussi :/i)).toBeNull();
  });

  it("deux numéros différents restent deux contacts", async () => {
    poser([credit("1", "Amadou", "2250700000001", "1x Batterie", 10000),
           credit("2", "Amadou", "2250700000002", "2x Pneu", 15000)]);
    await waitFor(() => expect(screen.getAllByText("Amadou").length).toBe(2));
  });

  it("retrouve le contact en tapant l'ANCIENNE orthographe", async () => {
    const { user } = poser([credit("1", "Ahmad", TEL, "1x Batterie", 10000),
                            credit("2", "Flaba", TEL, "2x Pneu", 15000)]);
    await screen.findByText(/aussi :/i);
    const champ = document.querySelector('input[type="text"], input:not([type])');
    await user.type(champ, "Ahmad");
    // Le contact ne doit pas disparaître parce qu'il s'affiche « Flaba ».
    await waitFor(() => expect(screen.getByText(/aussi :/i)).toBeTruthy());
  });

  it("RÉGRESSION : la fusion ne masque pas les achats de l'autre nom", async () => {
    /* Le danger réel de ce changement. Le fil filtrait par le nom affiché :
       fusionner aurait fait disparaître de l'écran tout ce qui était
       enregistré sous « Ahmad ». */
    const { user } = poser(
      [credit("10", "Flaba", TEL, "2x Pneu", 15000)],
      [vente("h1", "Ahmad", TEL, 7000, "Achat casque sous Ahmad", "01")]
    );
    const autre = await screen.findByText(/aussi :/i);
    // On ouvre la fiche en cliquant la rangée, pas le libellé lui-même.
    await user.click(autre);
    await waitFor(() => expect(screen.getByText(/Achat casque sous Ahmad/i)).toBeTruthy());
  });
});

describe("La fusion ne doit rien laisser hors de portée", () => {
  it("RÉGRESSION : on encaisse aussi le crédit noté sous l'ancien nom", async () => {
    /* Le danger d'argent de ce changement. La fiche affiche « Flaba » et
       annonce 25 000 de dette, les deux crédits confondus. Si l'encaissement
       ne retrouve que les crédits au nom affiché, le patron encaisse 25 000
       et les 10 000 de « Ahmad » restent dus : il relancerait un client qui
       a payé, et la caisse ne tomberait plus juste. */
    const { user } = poser([
      credit("01", "Ahmad", TEL, "1x Batterie", 10000),
      credit("10", "Flaba", TEL, "2x Pneu", 15000),
    ]);
    const autre = await screen.findByText(/aussi :/i);
    await user.click(autre);
    await user.click(await screen.findByText(/Paiement/i));
    await user.type(await screen.findByPlaceholderText(/Montant reçu/i), "25000");
    await user.click(screen.getByText("Encaisser"));

    await waitFor(() => expect(inserts.filter(i => i.table === "historique").length).toBeGreaterThan(1));
    const versements = inserts.filter(i => i.table === "historique").map(i => i.v.texte).join(" | ");
    expect(versements).toMatch(/Ahmad/);
    expect(versements).toMatch(/Flaba/);
  });
});
