/* Deux orthographes, un seul numéro : un seul message.

   L'écran Promotions envoie son annonce à la liste des clients connus, une
   ligne par entrée, chacune avec son bouton « Envoyer » et sa propre marque
   « ✅ Envoyé ». Tant que cette liste était rangée par NOM, la même personne
   notée « Ahmad » un jour et « Flaba » le lendemain y figurait deux fois avec
   le même numéro : elle recevait deux fois le même message, et cocher une
   ligne ne cochait pas l'autre — rien ne signalait au commerçant qu'il
   venait d'écrire deux fois à son client.

   Ce fichier garde la règle là où elle se décide (fusionnerParTel) et là où
   elle se voit (la liste d'envoi). */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { fusionnerParTel } from "../clients";

const envois = [];
vi.mock("../theme", async (orig) => {
  const vrai = await orig();
  return { ...vrai, envoyerWhatsApp: (tel, msg) => { envois.push({ tel, msg }); } };
});
let promosEnBase = [];
vi.mock("../supabase", () => {
  const b = {
    select: () => b, eq: () => b,
    order: () => Promise.resolve({ data: promosEnBase, error: null }),
    insert: () => Promise.resolve({ data: null, error: null }),
    then: (r) => Promise.resolve({ data: promosEnBase, error: null }).then(r),
  };
  return { supabase: { from: () => b } };
});

const TEL = "0700000001";

describe("La règle de regroupement d'une liste de clients", () => {
  it("réunit deux orthographes d'un même numéro en une entrée", () => {
    const r = fusionnerParTel([
      { nom: "Ahmad", phone: TEL },
      { nom: "Flaba", phone: "+225 07 00 00 00 01" },
    ]);
    expect(r).toHaveLength(1);
    expect(r[0].noms).toEqual(["Ahmad", "Flaba"]);
  });

  it("PIÈGE : deux clients sans numéro restent deux entrées", () => {
    const r = fusionnerParTel([{ nom: "Amadou", phone: "" }, { nom: "Fatou", phone: null }]);
    expect(r).toHaveLength(2);
  });

  it("deux numéros différents restent deux entrées, même nom", () => {
    const r = fusionnerParTel([
      { nom: "Amadou", phone: "0700000001" },
      { nom: "Amadou", phone: "0700000002" },
    ]);
    expect(r).toHaveLength(2);
  });

  it("ne répète pas une orthographe écrite deux fois pareil", () => {
    const r = fusionnerParTel([
      { nom: "Amadou", phone: TEL },
      { nom: " AMADOU ", phone: TEL },
    ]);
    expect(r[0].noms).toHaveLength(1);
  });

  it("ne plante pas sur une liste vide ou absente", () => {
    expect(fusionnerParTel([])).toEqual([]);
    expect(fusionnerParTel(undefined)).toEqual([]);
  });
});

const PROMO = {
  id: "p1", pourcentage: 10, date_debut: "2026-01-01", date_fin: "2099-12-31",
  produits: ["Casque SONLINK"], boutique_id: "b1",
};

describe("Promotions : un numéro ne reçoit qu'un message", () => {
  beforeEach(() => { envois.length = 0; promosEnBase = [PROMO]; });

  const poser = async (clientsConnus) => {
    const { default: Promotions } = await import("../components/Promotions");
    render(<Promotions produits={[]} boutiqueId="b1" monNom="Patron"
      onStatut={vi.fn()} onRefresh={() => {}} clientsConnus={clientsConnus}
      boutique={{ nom: "Boutique Test" }} />);
    return userEvent.setup();
  };

  it("RÉGRESSION : n'affiche qu'une ligne d'envoi par personne", async () => {
    /* Le dégât réel : deux lignes, deux boutons, deux messages au même
       numéro — et la marque « Envoyé » de l'une n'apparaissait pas sur
       l'autre, donc rien n'avertissait le commerçant. */
    const liste = fusionnerParTel([{ nom: "Ahmad", phone: TEL }, { nom: "Flaba", phone: TEL }]);
    await poser(liste);
    expect(await screen.findByText(/Annoncer aux clients \(1\)/)).toBeTruthy();
  });

  it("compte séparément deux personnes à numéros différents", async () => {
    const liste = fusionnerParTel([
      { nom: "Amadou", phone: "0700000001" },
      { nom: "Fatou", phone: "0700000002" },
    ]);
    await poser(liste);
    expect(await screen.findByText(/Annoncer aux clients \(2\)/)).toBeTruthy();
  });
});
