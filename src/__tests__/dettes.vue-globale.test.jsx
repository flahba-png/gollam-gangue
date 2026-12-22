/* VOIR TOUTES LES BOUTIQUES D'UN COUP.

   Le 21 déc. 2026, le patron a comparé Gollam à un logiciel concurrent vu
   chez un commerçant : « la manière dont on peut savoir les mouvements des
   boutiques différentes d'un coup ». Chez eux, chaque liste porte un filtre
   « toutes les boutiques » qui marche, avec ses compteurs au-dessus.

   Chez nous, douze écrans répondaient « Choisis une boutique précise ». Un
   patron à trois boutiques ne pouvait donc pas savoir combien il devait EN
   TOUT : il entrait dans chaque boutique et additionnait de tête.

   Les données étaient pourtant déjà chargées pour toutes les boutiques. Le
   refus n'était que dans l'affichage.

   LA RÈGLE VERROUILLÉE ICI : EN GLOBAL ON LIT, ON N'ÉCRIT PAS. Enregistrer,
   payer ou supprimer demande de savoir dans QUELLE boutique on agit. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

let lu = null;
vi.mock("../supabase", () => {
  const faire = () => {
    const b = {
      select: () => b,
      eq: (col, val) => { lu = { mode: "eq", col, val }; return b; },
      in: (col, vals) => { lu = { mode: "in", col, vals }; return b; },
      gt: () => b,
      order: () => Promise.resolve({ data: DETTES, error: null }),
      insert: () => b, update: () => b, delete: () => b,
      then: (r) => Promise.resolve({ data: DETTES, error: null }).then(r),
    };
    return b;
  };
  return { supabase: { from: () => faire() } };
});

import DettesFournisseurs from "../components/DettesFournisseurs";

const DETTES = [
  { id: "d1", boutique_id: "b1", fournisseur_nom: "Diallo", description: "Filtres",
    total: 300000, paye: 100000, reste_a_payer: 200000, echeance: null },
  { id: "d2", boutique_id: "b2", fournisseur_nom: "Konaté", description: "Pneus",
    total: 500000, paye: 0, reste_a_payer: 500000, echeance: null },
  { id: "d3", boutique_id: "b2", fournisseur_nom: "Traoré", description: "Huile",
    total: 50000, paye: 0, reste_a_payer: 50000, echeance: null },
];

const NOMS = { b1: "Boutique du marché", b2: "Boutique de la gare" };

const poserGlobal = () => render(
  <DettesFournisseurs boutiqueId={null} boutiqueIds={["b1", "b2"]} nomsBoutiques={NOMS}
    boutique={{ nom: "Toutes les boutiques" }} fournisseurs={[]} monNom="Amadou" onStatut={vi.fn()} />
);

const poserUne = () => render(
  <DettesFournisseurs boutiqueId="b1" boutiqueIds={null} nomsBoutiques={NOMS}
    boutique={{ nom: "Boutique du marché" }} fournisseurs={[]} monNom="Amadou" onStatut={vi.fn()} />
);

beforeEach(() => { lu = null; });

describe("Dettes fournisseurs — toutes les boutiques d'un coup", () => {
  it("L'ÉCRAN NE REFUSE PLUS : il lit les deux boutiques", async () => {
    poserGlobal();
    await waitFor(() => expect(lu).toBeTruthy());
    expect(lu.mode).toBe("in");
    expect(lu.col).toBe("boutique_id");
    expect(lu.vals).toEqual(["b1", "b2"]);
  });

  it("une seule boutique reste une seule boutique", async () => {
    poserUne();
    await waitFor(() => expect(lu).toBeTruthy());
    expect(lu.vals).toEqual(["b1"]);
  });

  it("le total additionne les deux boutiques", async () => {
    poserGlobal();
    // 200 000 + 500 000 + 50 000 = 750 000
    expect(await screen.findByText(/750[\s ]?000/)).toBeTruthy();
  });

  it("LE TOTAL NE SUFFIT PAS : la répartition dit où aller", async () => {
    poserGlobal();
    /* getAllByText, pas findByText : chaque nom apparaît DEUX fois — dans la
       répartition en haut et sur l'étiquette de la ligne. C'est voulu. */
    await waitFor(() => expect(screen.getAllByText("Boutique du marché").length).toBeGreaterThan(0));
    expect(screen.getAllByText("Boutique de la gare").length).toBeGreaterThan(0);
    // La gare doit 550 000, le marché 200 000.
    expect(await screen.findByText(/550[\s ]?000/)).toBeTruthy();
  });

  it("chaque ligne dit de quelle boutique elle vient", async () => {
    poserGlobal();
    await screen.findByText("Konaté");
    // Deux dettes sur la gare : son nom apparaît au moins deux fois
    // (répartition + lignes).
    await waitFor(() => {
      expect(screen.getAllByText("Boutique de la gare").length).toBeGreaterThan(1);
    });
  });

  it("EN GLOBAL ON N'ÉCRIT PAS : ni enregistrer, ni payer, ni supprimer", async () => {
    poserGlobal();
    await screen.findByText("Diallo");
    expect(screen.queryByText(/Enregistrer une dette/i)).toBeNull();
    expect(screen.queryByText(/^Payer$/)).toBeNull();
    expect(screen.queryByLabelText(/Supprimer/i)).toBeNull();
  });

  it("et l'écran dit pourquoi, au lieu de se taire", async () => {
    poserGlobal();
    expect(await screen.findByText(/choisis la boutique en haut/i)).toBeTruthy();
  });

  it("DANS UNE BOUTIQUE, TOUT REVIENT : on écrit comme avant", async () => {
    poserUne();
    expect(await screen.findByText(/Enregistrer une dette/i)).toBeTruthy();
    await waitFor(() => expect(screen.getAllByText(/^Payer$/).length).toBeGreaterThan(0));
    expect(screen.getAllByLabelText(/Supprimer/i).length).toBeGreaterThan(0);
  });
});
