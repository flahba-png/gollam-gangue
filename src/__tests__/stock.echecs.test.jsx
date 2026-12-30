/* QUAND LE STOCK RÉSISTE, L'ÉCRAN NE DOIT PAS DIRE QUE C'EST FAIT.

   Deuxième balayage des écritures muettes. Le premier avait un angle mort :
   il exigeait que la ligne COMMENCE par « await », donc il ne voyait pas
   « if (prod) await supabase… », qui est précisément la forme utilisée par
   tous les réajustements de stock. 28 écritures au lieu de 10.

   Après tri, quatre chemins perdaient de la marchandise en silence. Trois
   sont dans App.jsx (le retour, et les réajustements à la suppression d'un
   mouvement), testés par le code source faute de pouvoir monter toute
   l'application ; celui-ci teste le quatrième, la réception d'un bon de
   commande — le même défaut que la réception de stock, par une autre porte,
   que j'avais manqué en le corrigeant dans operations.js.

   Le danger n'est pas seulement le message : c'est que le bon passait en
   « reçu » et la ligne en « quantité reçue », donc la réception n'était plus
   recommençable. La marchandise livrée restait invisible pour toujours. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const etat = { echecStock: false, majBon: [], statuts: [] };

vi.mock("../supabase", () => ({
  supabase: {
    from: (table) => {
      const b = {};
      b.select = () => b; b.eq = () => b; b.order = () => b; b.limit = () => b; b.ilike = () => b;
      b.gte = () => b; b.lte = () => b; b.in = () => b; b.is = () => b; b.not = () => b;
      b.maybeSingle = async () => ({
        data: table === "produits" ? { id: "p1", stock: 4 } : null, error: null,
      });
      b.single = async () => ({ data: null, error: null });
      b.insert = () => ({ select: async () => ({ data: [{ id: 1 }], error: null }),
                          then: (r) => Promise.resolve({ error: null }).then(r) });
      b.update = (row) => {
        if (table === "bons_commande") etat.majBon.push(row);
        /* 30 DÉCEMBRE 2026 — `data` est maintenant renseigné.

           La réception du stock passe par `rendreAuStock`, qui n'écrit que
           si la ligne n'a pas bougé : `.update(...).eq("stock", actuel)
           .select("id")`. En vraie base, PostgREST renvoie alors la ligne
           modifiée ; la maquette ne renvoyait que `{ error: null }`, sans
           `data`. Le verrou en concluait « rien écrit », réessayait cinq
           fois et abandonnait sur « stock très sollicité ».

           C'était la maquette qui mentait, pas le code. On lui fait donc
           rendre ce que rend la vraie base — sinon le prochain qui touche à
           cet écran croira avoir cassé la réception. */
        const rep = table === "produits" && etat.echecStock
          ? { data: null, error: { message: "réseau coupé" } }
          : { data: table === "produits" ? [{ id: "p1" }] : [], error: null };
        const u = { eq: () => u, in: () => u, select: async () => rep,
                    then: (r) => Promise.resolve(rep).then(r) };
        return u;
      };
      // La recherche d'article demande désormais deux lignes (.limit(2)) au
      // lieu d'un maybeSingle() : voir src/articleParNom.js.
      b.then = (r) => Promise.resolve({
        data: table === "produits" ? [{ id: "p1", stock: 4 }] : [], error: null,
      }).then(r);
      return b;
    },
  },
}));
vi.mock("../defilement", () => ({ useBloquerFond: () => {} }));

import BonsCommande from "../components/BonsCommande";

const BON = {
  id: "b-1", boutique_id: "b1", fournisseur_nom: "Diallo", date: "2026-12-18",
  statut: "en_attente", montant: 50000,
  lignes: [{ nom: "Pneu", qte: 5, prix: 10000, qte_recue: 0 }],
};

const ouvrirReception = async () => {
  render(<BonsCommande boutiqueId="b1" produits={[{ id: "p1", nom: "Pneu", prix_achat: 10000 }]}
    fournisseurs={[]} monNom="Patron" onStatut={(m) => etat.statuts.push(m)} onRefresh={vi.fn()} />);
  const rec = await screen.findByRole("button", { name: /Réceptionner/i });
  fireEvent.click(rec);
  return await screen.findByRole("button", { name: /J.ai bien reçu/i });
};

beforeEach(() => {
  etat.echecStock = false; etat.majBon = []; etat.statuts = [];
  vi.spyOn(Storage.prototype, "getItem").mockImplementation((k) =>
    k.startsWith("bons_commande_") ? JSON.stringify([BON]) : null);
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {});
});

describe("réception d'un bon de commande : le stock doit vraiment entrer", () => {
  it("quand tout va bien, la ligne est marquée reçue", async () => {
    const valider = await ouvrirReception();
    fireEvent.click(valider);
    await waitFor(() => expect(etat.statuts.length).toBeGreaterThan(0));
    expect(etat.statuts.join(" ")).toMatch(/stock mis à jour/);
  });

  it("SI LE STOCK NE S'ÉCRIT PAS, l'écran ne dit pas « stock mis à jour »", async () => {
    etat.echecStock = true;
    const valider = await ouvrirReception();
    fireEvent.click(valider);
    await waitFor(() => expect(etat.statuts.length).toBeGreaterThan(0));
    const msg = etat.statuts.join(" ");
    expect(msg).not.toMatch(/^✅/);
    expect(msg).toMatch(/Pneu/);
  });

  it("et la ligne RESTE à recevoir, pour que la réception soit recommençable", async () => {
    etat.echecStock = true;
    const valider = await ouvrirReception();
    fireEvent.click(valider);
    await waitFor(() => expect(etat.statuts.length).toBeGreaterThan(0));
    // Sans ce correctif, qte_recue passait à 5 et le bon à « reçu » :
    // la marchandise livrée devenait invisible pour toujours.
    const lignes = etat.majBon.flatMap(m => m.lignes || []);
    if (lignes.length) expect(lignes[0].qte_recue).toBe(0);
    expect(etat.statuts.join(" ")).toMatch(/restent à recevoir|reste à recevoir/i);
  });
});
