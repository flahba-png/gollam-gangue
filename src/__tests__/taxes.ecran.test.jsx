/* LES TAXES À L'ÉCRAN.

   Le calcul est prouvé dans taxes.test.js. Ici :

   1. UNE BOUTIQUE SANS TAXE NE VOIT AUCUN MENU. Un menu d'un seul choix
      est un obstacle, pas une fonction.
   2. LE DOCUMENT ENREGISTRE LE TAUX APPLIQUÉ, pas une référence. Un bon
      déjà émis ne doit jamais changer de total parce qu'un réglage a
      bougé après coup.
   3. L'EXEMPLE EST EN FRANCS sur l'écran de réglage. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

let DONNEES = [];
const ecrits = [];

vi.mock("../supabase", () => {
  const faire = () => {
    const b = {
      select: () => b, eq: () => b, in: () => b, order: () => b, limit: () => b, gt: () => b,
      insert: (row) => { ecrits.push(row); return Promise.resolve({ error: null }); },
      update: (row) => { ecrits.push(row); const u = { eq: () => u, then: (r) => Promise.resolve({ error: null }).then(r) }; return u; },
      delete: () => ({ eq: () => Promise.resolve({ error: null }) }),
      then: (r) => Promise.resolve({ data: DONNEES, error: null }).then(r),
    };
    return b;
  };
  return { supabase: { from: faire } };
});

import Documents from "../components/Documents";
import Taxes from "../components/Taxes";

const TVA18 = { id: "t1", code: "TVA18", libelle: "TVA 18 %", type: "tva", taux: 18, par_defaut: true, actif: true };
const TVA9 = { id: "t2", code: "TVA9", libelle: "TVA réduite", type: "tva", taux: 9, par_defaut: false, actif: true };

const PRODUITS = [{ id: "p1", nom: "Moteur", prix_vente: 10000, stock: 5 }];

const poserDocs = (taxes, boutique = { id: "b1", nom: "B" }) => render(
  <Documents produits={PRODUITS} taxes={taxes} boutiqueActive={boutique} boutique={boutique}
    monNom="Awa" onStatut={vi.fn()} onRefresh={vi.fn()} />
);

/* Le sélecteur de taxe vit dans le formulaire de création : il faut
   l'ouvrir, comme le ferait le commerçant. */
const ouvrirFormulaire = async () => {
  fireEvent.click(await screen.findByText(/Nouveau bon de vente/i));
};

beforeEach(() => { DONNEES = []; ecrits.length = 0; });

describe("Le choix de la taxe sur un document", () => {
  it("AUCUN MENU QUAND IL N'Y A PAS DE CHOIX À FAIRE", async () => {
    poserDocs([]);
    await ouvrirFormulaire();
    expect(screen.queryByLabelText(/Taxe appliquée/i)).toBeNull();
  });

  it("et un menu dès qu'une taxe existe", async () => {
    poserDocs([TVA18, TVA9]);
    await ouvrirFormulaire();
    expect(await screen.findByLabelText(/Taxe appliquée/i)).toBeTruthy();
  });

  it("la taxe par défaut est annoncée dans le menu", async () => {
    poserDocs([TVA18, TVA9]);
    await ouvrirFormulaire();
    const menu = await screen.findByLabelText(/Taxe appliquée/i);
    expect(menu.textContent).toMatch(/Par défaut — TVA 18 %/);
  });

  it("une taxe éteinte n'est pas proposée", async () => {
    poserDocs([{ ...TVA9, actif: false }, TVA18]);
    await ouvrirFormulaire();
    const menu = await screen.findByLabelText(/Taxe appliquée/i);
    expect(menu.textContent).not.toMatch(/TVA réduite/);
  });
});

describe("L'écran de réglage", () => {
  it("DIT CE QUI S'APPLIQUE AUJOURD'HUI avant tout le reste", async () => {
    DONNEES = [TVA18];
    render(<Taxes boutiqueId="b1" boutique={{ id: "b1", taux_tva: 0 }} onStatut={vi.fn()} />);
    expect(await screen.findByText(/TVA 18 % par défaut/i)).toBeTruthy();
  });

  it("et rappelle l'ancien taux quand aucune taxe n'existe", async () => {
    DONNEES = [];
    render(<Taxes boutiqueId="b1" boutique={{ id: "b1", taux_tva: 18 }} onStatut={vi.fn()} />);
    expect(await screen.findByText(/taux unique de la boutique : 18/i)).toBeTruthy();
  });

  it("L'EXEMPLE EST EN FRANCS, PAS EN POURCENTAGE", async () => {
    DONNEES = [];
    render(<Taxes boutiqueId="b1" boutique={{ id: "b1" }} onStatut={vi.fn()} />);
    fireEvent.click(await screen.findByText(/Créer une taxe/i));
    fireEvent.change(screen.getByLabelText(/Taux en pourcentage/i), { target: { value: "18" } });
    /* 10 000 HORS TAXE à 18 % → taxe 1 800, le client paie 11 800.
       Ce test attendait 1 525 et 8 475 : c'était juste tant que les prix
       étaient TTC. Le patron a tranché l'inverse le 24 déc. 2026, et
       l'aperçu de l'écran a suivi tout seul parce qu'il passe par
       `calculerDocument` au lieu de recalculer la taxe lui-même. */
    /* REGEX ANCRÉES : sans les ancres, /1 800/ correspond aussi à
       « 11 800 » et le test trouve deux éléments au lieu d'un. */
    expect(await screen.findByText(/^1[\s ]?800\s*F/)).toBeTruthy();
    expect(screen.getByText(/^11[\s ]?800\s*F/)).toBeTruthy();
    expect(screen.getByText(/^10[\s ]?000\s*F/)).toBeTruthy();
  });

  it("sans code, rien n'est enregistré", async () => {
    DONNEES = [];
    render(<Taxes boutiqueId="b1" boutique={{ id: "b1" }} onStatut={vi.fn()} />);
    fireEvent.click(await screen.findByText(/Créer une taxe/i));
    fireEvent.click(screen.getByText(/Enregistrer la taxe/i));
    await waitFor(() => expect(ecrits.filter(e => e.code).length).toBe(0));
  });

  it("UNE SEULE PAR DÉFAUT : l'ancienne est éteinte avant", async () => {
    DONNEES = [];
    render(<Taxes boutiqueId="b1" boutique={{ id: "b1" }} onStatut={vi.fn()} />);
    fireEvent.click(await screen.findByText(/Créer une taxe/i));
    fireEvent.change(screen.getByLabelText(/Code de la taxe/i), { target: { value: "tva18" } });
    fireEvent.click(screen.getByLabelText(/L'appliquer par défaut/i));
    fireEvent.click(screen.getByText(/Enregistrer la taxe/i));
    await waitFor(() => expect(ecrits.some(e => e.par_defaut === false)).toBe(true));
    // Et le code est mis en majuscules : « tva18 » et « TVA18 » ne doivent
    // pas pouvoir coexister.
    expect(ecrits.find(e => e.code)?.code).toBe("TVA18");
  });

  it("SUPPRIMER DIT QUE LES DOCUMENTS ÉMIS NE CHANGENT PAS", async () => {
    const confirme = vi.fn(() => false);
    vi.stubGlobal("confirm", confirme);
    DONNEES = [TVA18];
    render(<Taxes boutiqueId="b1" boutique={{ id: "b1" }} onStatut={vi.fn()} />);
    fireEvent.click(await screen.findByLabelText(/Supprimer TVA 18 %/i));
    await waitFor(() => expect(confirme).toHaveBeenCalled());
    expect(confirme.mock.calls[0][0]).toMatch(/aucun total ne change/i);
  });
});
