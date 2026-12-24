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
import { render, screen, waitFor, fireEvent } from "@testing-library/react";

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
    /* ON EXCLUT LES <option> DES MENUS. Depuis la barre de filtres du
       24 déc. 2026, « IMPAYÉE » est à la fois un COMPTEUR en haut et un
       CHOIX dans le menu des statuts. Ce test parle des compteurs : il
       doit le dire, sinon il tombera encore au prochain menu ajouté. */
    const compteur = (mot) => screen.getAllByText(mot)
      .filter(n => n.tagName !== "OPTION");
    expect(compteur("IMPAYÉE").length).toBe(1);
    expect(compteur("PAYÉE").length).toBe(1);
  });

  it("ON NE SOMME QUE CE QUI N'EST PAS RENTRÉ", async () => {
    poserGlobal();
    // 100 000 + 250 000 impayés = 350 000. Surtout PAS 1 250 000 (tout).
    expect(await screen.findByText(/350[\s ]?000/)).toBeTruthy();
    expect(screen.queryByText(/1[\s ]?250[\s ]?000/)).toBeNull();
  });

  it("chaque ligne dit de quelle boutique elle vient", async () => {
    poserGlobal();
    /* Même raison : le nom d'une boutique est maintenant aussi un choix
       dans le menu « Toutes les boutiques ». Ici on vérifie les CARTES. */
    const surCarte = (nom) => screen.getAllByText(nom).filter(n => n.tagName !== "OPTION");
    await waitFor(() => expect(surCarte("Boutique du marché").length).toBe(1));
    await waitFor(() => expect(surCarte("Boutique de la gare").length).toBe(2));
  });

  it("EN GLOBAL ON N'ÉCRIT PAS : ni créer, ni supprimer", async () => {
    poserGlobal();
    await screen.findByText(/FAC-2026-0001/);
    expect(screen.queryByText(/Nouveau/i)).toBeNull();
    /* On vise le bouton « ··· » : depuis le 24 déc. 2026, supprimer et
       transformer sont rangés derrière lui pour que les cartes tiennent
       en hauteur. Pas de « ··· » = aucune action d'écriture. */
    expect(screen.queryByLabelText(/Autres actions pour/i)).toBeNull();
    expect(screen.queryByLabelText(/^Supprimer /i)).toBeNull();
  });

  it("DANS UNE BOUTIQUE, TOUT REVIENT", async () => {
    poserUne();
    expect(await screen.findByText(/Nouveau/i)).toBeTruthy();

    /* LE BOUTON EXISTE, MAIS IL EST RANGÉ. Ce test cherchait
       directement « Supprimer ce document ». Depuis que tout est
       derrière l'œil, le trouver du premier coup voudrait dire que le
       rangement ne marche pas — on ouvre, PUIS on vérifie.

       C'est d'ailleurs ce que le rangement protège : un bouton de
       suppression qu'on frôle est un risque, pas un service. */
    const plus = await screen.findAllByLabelText(/Voir le contenu de/i);
    expect(plus.length).toBeGreaterThan(0);
    expect(screen.queryByLabelText(/^Supprimer /i)).toBeNull();

    fireEvent.click(plus[0]);
    await waitFor(() => expect(screen.getAllByLabelText(/^Supprimer /i).length).toBe(1));
  });
});
