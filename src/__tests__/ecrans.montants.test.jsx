/* LES AUTRES ÉCRANS QUI ACCEPTAIENT UN MONTANT IMPOSSIBLE.

   Trouvés en balayant chaque champ numérique de l'application après la
   correction de l'avance d'un crédit. Deux avaient exactement le même
   défaut : un plafond, pas de plancher.

   · DETTES FOURNISSEURS — le miroir du crédit client. Avance négative, et le
     commerçant doit à son fournisseur PLUS que la facture.

   · INVENTAIRE — le comptage partait tel quel dans le stock. Un « -5 » tapé
     pendant qu'on compte les cartons écrivait moins cinq. On ne compte pas
     des articles en négatif.

   Les deux autres écrans à champs d'argent — encaissement d'un crédit et
   d'une fiche client — étaient déjà bornés des deux côtés, et le restent
   (voir credits.* et suiviclient.*). */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const inserts = [];
const updates = [];
vi.mock("../supabase", () => {
  const b = {
    select: () => b, eq: () => b, order: () => b, limit: () => b, ilike: () => b,
    gt: () => b, gte: () => b, lt: () => b, lte: () => b, in: () => b, is: () => b, not: () => b, or: () => b,
    single: () => Promise.resolve({ data: null, error: null }),
    maybeSingle: () => Promise.resolve({ data: null, error: null }),
    insert: (p) => { inserts.push(p); return { select: () => b, then: (r) => Promise.resolve({ error: null }).then(r) }; },
    update: (p) => { updates.push(p); return { eq: () => ({ then: (r) => Promise.resolve({ error: null }).then(r), select: () => Promise.resolve({ data: [{ id: 1 }], error: null }) }) }; },
    then: (r) => Promise.resolve({ data: [], error: null }).then(r),
  };
  return { supabase: { from: () => b } };
});
vi.mock("../defilement", () => ({ useBloquerFond: () => {} }));

import DettesFournisseurs from "../components/DettesFournisseurs";
import Inventaire from "../components/Inventaire";

describe("dettes fournisseurs : l'avance est bornée des deux côtés", () => {
  it("UNE AVANCE NÉGATIVE ne fait pas devoir plus que la facture", async () => {
    inserts.length = 0;
    render(<DettesFournisseurs boutiqueId="b1" fournisseurs={[]} monNom="Patron" onStatut={vi.fn()} />);
    fireEvent.click(await screen.findByText(/Nouvelle dette|Enregistrer une dette|\+ /i));

    const nom = screen.queryByPlaceholderText(/fournisseur/i);
    if (nom) fireEvent.change(nom, { target: { value: "Diallo" } });
    const nums = document.querySelectorAll('input[type="number"]');
    expect(nums.length).toBeGreaterThanOrEqual(2);
    fireEvent.change(nums[0], { target: { value: "100000" } });  // total
    fireEvent.change(nums[1], { target: { value: "-20000" } });  // avance
    fireEvent.click(await screen.findByText(/Enregistrer/i));

    await waitFor(() => expect(inserts.length).toBeGreaterThan(0));
    const dette = inserts.find(p => p && p.total !== undefined);
    expect(dette.paye).toBe(0);
    // Sans plancher, le reste serait monté à 120 000.
    expect(dette.reste_a_payer).toBe(100000);
  });
});

describe("inventaire : un comptage négatif n'écrit pas un stock négatif", () => {
  const PRODUITS = [{ id: "p1", nom: "Pneu", stock: 10, prix_achat: 5000 }];

  it("UN COMPTAGE NÉGATIF est ramené à zéro avant d'écrire", async () => {
    updates.length = 0;
    render(<Inventaire produits={PRODUITS} boutiqueActive={{ id: "b1", nom: "T" }}
      monNom="Patron" onStatut={vi.fn()} onRefresh={vi.fn()} />);
    const nums = document.querySelectorAll('input[type="number"]');
    expect(nums.length).toBeGreaterThan(0);
    fireEvent.change(nums[0], { target: { value: "-5" } });
    fireEvent.click(await screen.findByText(/Valider l'inventaire/i));
    await waitFor(() => expect(updates.length).toBeGreaterThan(0));
    const maj = updates.find(u => u && u.stock !== undefined);
    expect(maj.stock).toBe(0);
    expect(maj.stock).toBeGreaterThanOrEqual(0);
  });

  it("un comptage normal passe tel quel", async () => {
    updates.length = 0;
    render(<Inventaire produits={PRODUITS} boutiqueActive={{ id: "b1", nom: "T" }}
      monNom="Patron" onStatut={vi.fn()} onRefresh={vi.fn()} />);
    const nums = document.querySelectorAll('input[type="number"]');
    fireEvent.change(nums[0], { target: { value: "7" } });
    fireEvent.click(await screen.findByText(/Valider l'inventaire/i));
    await waitFor(() => expect(updates.length).toBeGreaterThan(0));
    expect(updates.find(u => u && u.stock !== undefined).stock).toBe(7);
  });
});
