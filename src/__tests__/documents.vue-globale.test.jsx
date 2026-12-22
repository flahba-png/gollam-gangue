/* LES DOCUMENTS DE TOUTES LES BOUTIQUES, ET LES COMPTEURS AU-DESSUS.

   Deux manques signalés le 21 déc. 2026 en comparant Gollam à un logiciel
   concurrent : on ne pouvait pas voir les documents de plusieurs boutiques
   d'un coup, et il fallait ouvrir la liste pour savoir ce qu'elle contenait.

   Chez eux, au-dessus de chaque liste : combien au total, combien par état,
   et surtout le reste à encaisser. Le chiffre AVANT d'ouvrir.

   Ici on verrouille : la lecture couvre toutes les boutiques, les compteurs
   comptent juste, le montant somme ce qui n'est PAS encore rentré, chaque
   ligne dit d'où elle vient, et en global on n'écrit rien. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

let lu = null;
const DOCS = [
  { id: "x1", boutique_id: "b1", type: "facture", numero: "FAC-2026-0001", client: "Awa",
    date: "20/12/2026", total_ttc: 100000, statut: "impayee", lignes: [] },
  { id: "x2", boutique_id: "b2", type: "facture", numero: "FAC-2026-0002", client: "Moussa",
    date: "20/12/2026", total_ttc: 250000, statut: "impayee", lignes: [] },
  { id: "x3", boutique_id: "b2", type: "facture", numero: "FAC-2026-0003", client: "Ibrahim",
    date: "19/12/2026", total_ttc: 900000, statut: "payee", lignes: [] },
];

vi.mock("../supabase", () => {
  const faire = () => {
    const b = {
      select: () => b, eq: () => b,
      in: (col, vals) => { lu = { col, vals }; return b; },
      gte: () => b, lte: () => b, limit: () => b,
      order: () => Promise.resolve({ data: DOCS, error: null }),
      single: async () => ({ data: null, error: null }),
      insert: () => ({ select: async () => ({ data: [{ id: 1 }], error: null }), then: (r) => Promise.resolve({ error: null }).then(r) }),
      update: () => b, delete: () => b,
      then: (r) => Promise.resolve({ data: DOCS, error: null }).then(r),
    };
    return b;
  };
  return { supabase: { from: () => faire() } };
});
vi.mock("../defilement", () => ({ useBloquerFond: () => {} }));

import Documents from "../components/Documents";

const NOMS = { b1: "Boutique du marché", b2: "Boutique de la gare" };

const poserGlobal = () => render(
  <Documents produits={[]} boutiqueActive={null} boutique={{ nom: "Toutes les boutiques" }}
    boutiqueIds={["b1", "b2"]} nomsBoutiques={NOMS}
    credits={[]} historique={[]} clientsExtra={[]} monNom="Amadou"
    onStatut={vi.fn()} prefill={null} onPrefillDone={vi.fn()} />
);

const poserUne = () => render(
  <Documents produits={[]} boutiqueActive={{ id: "b1", nom: "Marché" }} boutique={{ nom: "Marché" }}
    boutiqueIds={null} nomsBoutiques={NOMS}
    credits={[]} historique={[]} clientsExtra={[]} monNom="Amadou"
    onStatut={vi.fn()} prefill={null} onPrefillDone={vi.fn()} />
);

beforeEach(() => { lu = null; });

describe("Documents — toutes les boutiques, et les compteurs", () => {
  it("L'ÉCRAN NE REFUSE PLUS : il lit les deux boutiques", async () => {
    poserGlobal();
    await waitFor(() => expect(lu).toBeTruthy());
    expect(lu.col).toBe("boutique_id");
    expect(lu.vals).toEqual(["b1", "b2"]);
  });

  it("une seule boutique reste une seule boutique", async () => {
    poserUne();
    await waitFor(() => expect(lu).toBeTruthy());
    expect(lu.vals).toEqual(["b1"]);
  });

  it("LE CHIFFRE AVANT D'OUVRIR : les compteurs par état", async () => {
    poserGlobal();
    await screen.findByText("TOTAL");
    expect(await screen.findByText("IMPAYÉE")).toBeTruthy();
    expect(await screen.findByText("PAYÉE")).toBeTruthy();
  });

  it("ON NE SOMME QUE CE QUI N'EST PAS RENTRÉ", async () => {
    poserGlobal();
    // 100 000 + 250 000 impayés = 350 000. Surtout PAS 1 250 000 (tout).
    expect(await screen.findByText(/350[\s ]?000/)).toBeTruthy();
    expect(screen.queryByText(/1[\s ]?250[\s ]?000/)).toBeNull();
  });

  it("chaque ligne dit de quelle boutique elle vient", async () => {
    poserGlobal();
    expect(await screen.findByText("Boutique du marché")).toBeTruthy();
    await waitFor(() => expect(screen.getAllByText("Boutique de la gare").length).toBe(2));
  });

  it("EN GLOBAL ON N'ÉCRIT PAS : ni créer, ni supprimer", async () => {
    poserGlobal();
    await screen.findByText(/FAC-2026-0001/);
    expect(screen.queryByText(/Nouveau/i)).toBeNull();
    expect(screen.queryByLabelText(/Supprimer ce document/i)).toBeNull();
  });

  it("DANS UNE BOUTIQUE, TOUT REVIENT", async () => {
    poserUne();
    expect(await screen.findByText(/Nouveau/i)).toBeTruthy();
    await waitFor(() => expect(screen.getAllByLabelText(/Supprimer ce document/i).length).toBeGreaterThan(0));
  });
});
