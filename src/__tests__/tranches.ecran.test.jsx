/* L'ÉCRAN DES TRANCHES DE PRIX.

   Son cœur n'est pas le formulaire : c'est L'EXEMPLE EN FRANCS. Un
   pourcentage ne se visualise pas — « moins 7 % » ne dit rien devant un
   comptoir. On montre donc, sous le réglage, ce que ça donne sur un vrai
   article du stock. Le patron décide sur un prix, pas sur un taux.

   Trois autres choses sont verrouillées, et chacune évite un dégât :
     - une seule tranche par défaut (deux rendraient le prix imprévisible) ;
     - le seuil du gros au-dessus de celui du demi-gros, sinon le demi-gros
       ne s'applique jamais et le réglage ment ;
     - supprimer une tranche ne supprime AUCUN article, et on le dit avant. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const ecrits = [];
let misAZero = 0;
vi.mock("../supabase", () => {
  const faire = (table) => {
    const b = {
      select: () => b, eq: () => b, order: () => Promise.resolve({ data: TRANCHES, error: null }),
      insert: (row) => { ecrits.push({ table, row }); return { then: (r) => Promise.resolve({ error: null }).then(r) }; },
      update: (row) => {
        if (row && row.par_defaut === false) misAZero += 1;
        const u = { eq: () => u, then: (r) => Promise.resolve({ error: null }).then(r) };
        return u;
      },
      delete: () => ({ eq: () => Promise.resolve({ error: null }) }),
      then: (r) => Promise.resolve({ data: TRANCHES, error: null }).then(r),
    };
    return b;
  };
  return { supabase: { from: faire } };
});

import TranchesPrix from "../components/TranchesPrix";

const TRANCHES = [
  { id: "t1", nom: "Gros standard", seuil_demi_gros: 5, pct_demi_gros: 7,
    seuil_gros: 20, pct_gros: 15, par_defaut: true, actif: true },
];

const PRODUITS = [
  { id: "p1", nom: "Sachet", prix_vente: 200 },
  { id: "p2", nom: "Bidon", prix_vente: 1750, tranche_id: "t1" },
];

const poser = () => render(
  <TranchesPrix boutiqueId="b1" produits={PRODUITS} monNom="Amadou"
    onStatut={vi.fn()} onRefresh={vi.fn()} />
);

const ouvrirFormulaire = async () => {
  fireEvent.click(await screen.findByText(/Créer une tranche/i));
};

const regler = (champ, valeur) =>
  fireEvent.change(screen.getByLabelText(champ), { target: { value: String(valeur) } });

beforeEach(() => { ecrits.length = 0; misAZero = 0; });

describe("L'exemple en francs, cœur de l'écran", () => {
  it("l'article témoin est le plus cher : c'est là que la remise se voit", async () => {
    poser();
    await ouvrirFormulaire();
    // Bidon à 1 750 F, pas Sachet à 200 F.
    expect(await screen.findByText(/SUR « BIDON »/i)).toBeTruthy();
  });

  it("LE PRIX OBTENU EST ÉCRIT, PAS SEULEMENT LE POURCENTAGE", async () => {
    poser();
    await ouvrirFormulaire();
    regler(/Seuil du demi-gros/i, 5);
    regler(/Remise du demi-gros/i, 7);
    // 1750 × 0,93 = 1627,50 → arrondi au supérieur par pas de 5 → 1 630
    expect(await screen.findByText(/1[\s ]?630/)).toBeTruthy();
  });

  it("et l'exemple suit la frappe", async () => {
    poser();
    await ouvrirFormulaire();
    regler(/Remise du demi-gros/i, 40);
    // 1750 × 0,6 = 1050, et la remise consentie vaut 700.
    expect(await screen.findByText(/1[\s ]?050/)).toBeTruthy();
    expect(screen.getByText(/700/)).toBeTruthy();
  });
});

describe("Les garde-fous", () => {
  it("UN SEUIL DE GROS SOUS CELUI DU DEMI-GROS EST REFUSÉ À L'ÉCRAN", async () => {
    poser();
    await ouvrirFormulaire();
    regler(/Seuil du demi-gros/i, 20);
    regler(/Seuil du gros/i, 5);
    expect(await screen.findByText(/doit être au-dessus/i)).toBeTruthy();
  });

  it("et rien n'est enregistré dans ce cas", async () => {
    poser();
    await ouvrirFormulaire();
    fireEvent.change(screen.getByLabelText(/Nom de la tranche/i), { target: { value: "Test" } });
    regler(/Seuil du demi-gros/i, 20);
    regler(/Seuil du gros/i, 5);
    fireEvent.click(screen.getByText(/Enregistrer la tranche/i));
    await waitFor(() => expect(ecrits.length).toBe(0));
  });

  it("UNE SEULE TRANCHE PAR DÉFAUT : l'ancienne est éteinte avant", async () => {
    poser();
    await ouvrirFormulaire();
    fireEvent.change(screen.getByLabelText(/Nom de la tranche/i), { target: { value: "Nouvelle" } });
    fireEvent.click(screen.getByLabelText(/L'appliquer à tous/i, { selector: "input" }));
    fireEvent.click(screen.getByText(/Enregistrer la tranche/i));
    await waitFor(() => expect(ecrits.length).toBe(1));
    expect(misAZero).toBeGreaterThan(0);
  });

  it("sans nom, rien n'est enregistré", async () => {
    poser();
    await ouvrirFormulaire();
    fireEvent.click(screen.getByText(/Enregistrer la tranche/i));
    await waitFor(() => expect(ecrits.length).toBe(0));
  });
});

describe("La liste", () => {
  it("compte les articles rattachés à chaque tranche", async () => {
    poser();
    // Bidon porte tranche_id t1.
    expect(await screen.findByText(/1 article\(s\) rattaché\(s\)/)).toBeTruthy();
  });

  it("SUPPRIMER DIT CE QUI SE PASSE AVANT DE DEMANDER", async () => {
    const confirme = vi.fn(() => false);
    vi.stubGlobal("confirm", confirme);
    poser();
    fireEvent.click(await screen.findByLabelText(/Supprimer la tranche Gros standard/i));
    await waitFor(() => expect(confirme).toHaveBeenCalled());
    const texte = confirme.mock.calls[0][0];
    expect(texte).toMatch(/1 article\(s\) y sont rattachés/);
    expect(texte).toMatch(/Aucun article n'est supprimé/);
  });
});
