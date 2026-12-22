/* L'OUVERTURE DE CAISSE À L'ÉCRAN.

   Trois choses verrouillées, et aucune n'est cosmétique :

   1. LE FOND DU MATIN REMPLIT LE CHAMP DU SOIR. C'est tout l'intérêt : le
      commerçant ne retape pas de mémoire ce qu'il a compté le matin.
   2. MAIS IL N'ÉCRASE PAS CE QUE LE COMMERÇANT A TAPÉ. Un écran qui
      efface une frappe est insupportable, et on finit par s'en méfier.
   3. SANS LA MIGRATION, LA CAISSE MARCHE COMME AVANT. Une base pas encore
      à jour ne doit jamais empêcher de clôturer sa journée. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

let ouvertureEnBase = null;
let erreurLecture = null;
let erreurInsert = null;
const inserts = [];

vi.mock("../caisse", async (reel) => {
  const vrai = await reel();
  return {
    ...vrai,
    lireOuverture: async () => ({ ouverture: ouvertureEnBase, error: erreurLecture }),
    ouvrirCaisse: async (args) => {
      if (erreurInsert) return { error: erreurInsert };
      inserts.push(args);
      ouvertureEnBase = { fond: parseInt(args.fond) || 0, heure: "08:15", ouvert_par: args.parQui };
      return { error: null };
    },
  };
});

vi.mock("../supabase", () => {
  const chaine = new Proxy({}, {
    get(_, prop) {
      if (prop === "then") return (r) => Promise.resolve({ data: [], error: null }).then(r);
      return () => chaine;
    },
  });
  return { supabase: { from: () => chaine } };
});

import Cloture from "../components/Cloture";

const poser = (props = {}) => render(
  <Cloture historique={[]} boutiqueActive={{ id: "b1", nom: "Boutique" }}
    monNom="Awa" estPatron onStatut={vi.fn()} {...props} />
);

beforeEach(() => {
  ouvertureEnBase = null; erreurLecture = null; erreurInsert = null; inserts.length = 0;
});

describe("Ouvrir la caisse le matin", () => {
  it("propose de compter le tiroir quand rien n'est ouvert", async () => {
    poser();
    expect(await screen.findByText(/Compte le tiroir/i)).toBeTruthy();
  });

  it("ENREGISTRE LE FOND COMPTÉ", async () => {
    poser();
    fireEvent.change(await screen.findByLabelText(/Fond de caisse à l'ouverture/i),
      { target: { value: "25000" } });
    fireEvent.click(screen.getByText("Ouvrir"));
    await waitFor(() => expect(inserts.length).toBe(1));
    expect(inserts[0].fond).toBe("25000");
    expect(inserts[0].parQui).toBe("Awa");
  });

  it("et un champ vide n'enregistre rien", async () => {
    poser();
    fireEvent.click(await screen.findByText("Ouvrir"));
    await waitFor(() => expect(inserts.length).toBe(0));
  });

  it("une fois ouverte, elle montre le fond, l'heure et qui l'a fait", async () => {
    ouvertureEnBase = { fond: 30000, heure: "08:15", ouvert_par: "Moussa" };
    poser();
    expect(await screen.findByText(/À 08:15 par Moussa/)).toBeTruthy();
  });
});

describe("Le lien avec la clôture du soir", () => {
  it("LE FOND DU MATIN REMPLIT LE CHAMP DU SOIR", async () => {
    ouvertureEnBase = { fond: 30000, heure: "08:15", ouvert_par: "Moussa" };
    poser();
    await screen.findByText(/À 08:15/);
    expect(await screen.findByText(/Compté ce matin à l'ouverture/i)).toBeTruthy();
  });

  it("et l'écran dit quand le fond est tapé de mémoire", async () => {
    poser();
    await screen.findByText(/Compte le tiroir/i);
    const champs = screen.getAllByPlaceholderText("0");
    fireEvent.change(champs[0], { target: { value: "18000" } });
    expect(await screen.findByText(/Tapé de mémoire/i)).toBeTruthy();
  });

  it("IL N'ÉCRASE PAS CE QUE LE COMMERÇANT A TAPÉ LUI-MÊME", async () => {
    /* PREMIÈRE VERSION DE CE TEST : le commerçant tapait, sans aucune
       ouverture en base. Elle ne prouvait rien — j'ai cassé le code exprès
       (relecture qui écrase toujours) et le test est resté vert. Il n'y
       avait simplement rien à écraser.

       LE VRAI CAS : une ouverture existe, le commerçant corrige le champ à
       la main, puis l'effet se relance (ici parce qu'il change de date).
       Sa frappe doit survivre — un écran qui efface ce qu'on vient de
       taper, on finit par s'en méfier. */
    ouvertureEnBase = { fond: 30000, heure: "08:15", ouvert_par: "Moussa" };
    poser();
    await screen.findByText(/Compté ce matin à l'ouverture/i);

    const champs = screen.getAllByPlaceholderText("0");
    fireEvent.change(champs[0], { target: { value: "18000" } });
    await waitFor(() => expect(screen.getByText(/Tapé de mémoire/i)).toBeTruthy());

    // L'effet se relance : le fond du matin ne doit PAS revenir par-dessus.
    const dates = document.querySelectorAll('input[type="date"]');
    fireEvent.change(dates[0], { target: { value: "2026-12-21" } });
    await waitFor(() => expect(champs[0].value).toBe("18000"));
    expect(screen.queryByText(/Compté ce matin/i)).toBeNull();
  });
});

describe("Quand la base n'est pas encore à jour", () => {
  it("LA CAISSE CONTINUE DE MARCHER, et l'écran l'explique", async () => {
    erreurLecture = { code: "42P01", message: 'relation "ouvertures_caisse" does not exist' };
    poser();
    expect(await screen.findByText(/migration 65/i)).toBeTruthy();
    // Le comptage du soir reste disponible : on peut toujours clôturer.
    expect(screen.getAllByPlaceholderText("0").length).toBeGreaterThan(0);
  });

  it("et une panne réseau n'affiche pas le message de migration", async () => {
    erreurLecture = { message: "network error" };
    poser();
    await screen.findByText(/OUVERTURE DE LA CAISSE/i);
    expect(screen.queryByText(/migration 65/i)).toBeNull();
  });
});

describe("La vue toutes boutiques", () => {
  it("N'OFFRE PAS D'OUVRIR : on ouvre la caisse D'UNE boutique", async () => {
    render(<Cloture historique={[]} boutiqueActive={{ id: "b1", nom: "B" }}
      boutiqueIds={["b1", "b2"]} nomsBoutiques={{ b1: "Une", b2: "Deux" }}
      monNom="Awa" estPatron onStatut={vi.fn()} />);
    await waitFor(() => expect(screen.queryByText(/OUVERTURE DE LA CAISSE/i)).toBeNull());
  });
});
