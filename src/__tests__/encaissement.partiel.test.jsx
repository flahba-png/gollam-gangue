/* ENCAISSER UNE FACTURE EN PLUSIEURS FOIS — À L'ÉCRAN.

   Le calcul est prouvé dans versements.test.js. Ici, ce qui ne se voit
   qu'à l'écran :

   1. LE CAS COURANT NE COÛTE AUCUNE FRAPPE. Tout régler d'un coup reste
      deux clics, comme avant. Si payer en entier devenait plus long, on
      aurait amélioré le cas rare en abîmant le cas fréquent.
   2. CE QUI RESTE DÛ EST COMPTÉ UNE SEULE FOIS. Sur une facture à moitié
      réglée, l'argent déjà reçu n'est plus une créance — le compter
      encore ferait relancer un client qui a déjà payé.
   3. ON PEUT REVENIR SUR UNE FACTURE PARTIELLE. Sinon l'argent reste
      bloqué dans un état sans issue. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

let DOCS = [];
const maj = [];

vi.mock("../supabase", () => {
  const faire = () => {
    const b = {
      select: () => b, eq: () => b, in: () => b, order: () => b, limit: () => b,
      update: (row) => { maj.push(row); return { eq: () => Promise.resolve({ error: null }) }; },
      insert: () => Promise.resolve({ error: null }),
      delete: () => ({ eq: () => Promise.resolve({ error: null }) }),
      then: (r) => Promise.resolve({ data: DOCS, error: null }).then(r),
    };
    return b;
  };
  return { supabase: { from: faire } };
});

const versements = [];
vi.mock("../operations", async (reel) => {
  const vrai = await reel();
  return {
    ...vrai,
    encaisserDocument: vi.fn(async () => ({ ok: true, recette: 80000, gain: 30000 })),
    encaisserVersement: vi.fn(async (args) => {
      versements.push(args);
      const apres = (args.dejaPaye || 0) + (parseInt(args.montant) || 0);
      return { ok: true, apres, reste: Math.max(0, (args.doc.total_ht || 0) - apres),
        solde: apres >= (args.doc.total_ht || 0) };
    }),
  };
});

import Documents from "../components/Documents";
import { encaisserDocument } from "../operations";

const poser = () => render(
  <Documents produits={[]} boutiqueActive={{ id: "b1", nom: "B" }} boutique={{ id: "b1", nom: "B" }}
    monNom="Awa" onStatut={vi.fn()} onRefresh={vi.fn()} />
);

const facture = (extra = {}) => ({
  id: "d1", type: "facture", numero: "F-001", client: "Awa", date: "2026-12-22",
  statut: "impayee", total_ht: 80000, total_ttc: 80000, paye: 0, lignes: [], ...extra,
});

beforeEach(() => { DOCS = []; maj.length = 0; versements.length = 0; encaisserDocument.mockClear(); });

/* ══════════════════════════════════════════════════════════════════
   ON PASSE MAINTENANT PAR L'ŒIL — 24 décembre 2026.

   Ces tests cliquaient « Encaisser F-001 » directement sur la carte.
   Le patron a demandé que la carte ne porte plus aucune action :

     « Être la porte de visionnage de ce qui se trouve dans le
     document […] PAS DEVANT ET ARRIÈRE. »

   Encaisser vit donc dans l'écran qui s'ouvre sur l'œil. Les sept
   tests ci-dessous n'ont rien perdu de leur objet — ils vérifient le
   calcul des versements, pas l'endroit du bouton — mais ils doivent
   désormais ouvrir la fiche d'abord.

   On passe par CE QUE FAIT L'UTILISATEUR, pas par un raccourci : si
   un jour l'œil cesse d'ouvrir l'écran, ces sept tests tombent avec,
   et c'est exactement ce qu'on veut. */
const ouvrirEncaissement = async (numero = "F-001") => {
  fireEvent.click(await screen.findByLabelText(new RegExp(`Voir le contenu de ${numero}`, "i")));
  const bouton = await screen.findByLabelText(new RegExp(`Encaisser ${numero}`, "i"));
  fireEvent.click(bouton);
  return bouton;
};

describe("Le cas courant : tout régler d'un coup", () => {
  it("LE MONTANT EST DÉJÀ PRÉ-REMPLI AVEC LE RESTE DÛ", async () => {
    DOCS = [facture()];
    poser();
    await ouvrirEncaissement();
    expect((await screen.findByLabelText(/Montant versé/i)).value).toBe("80000");
  });

  it("et il passe par l'ancien chemin, inchangé", async () => {
    DOCS = [facture()];
    poser();
    await ouvrirEncaissement();
    fireEvent.click(await screen.findByText(/Espèces/i));
    await waitFor(() => expect(encaisserDocument).toHaveBeenCalled());
    expect(versements.length).toBe(0);
  });
});

describe("Payer en plusieurs fois", () => {
  it("UN ACOMPTE PASSE PAR LE CHEMIN DES VERSEMENTS", async () => {
    DOCS = [facture()];
    poser();
    await ouvrirEncaissement();
    fireEvent.change(await screen.findByLabelText(/Montant versé/i), { target: { value: "50000" } });
    fireEvent.click(await screen.findByText(/Espèces/i));
    await waitFor(() => expect(versements.length).toBe(1));
    expect(versements[0].montant).toBe(50000);
    expect(encaisserDocument).not.toHaveBeenCalled();
  });

  it("l'écran annonce ce qui restera AVANT de valider", async () => {
    DOCS = [facture()];
    poser();
    await ouvrirEncaissement();
    fireEvent.change(await screen.findByLabelText(/Montant versé/i), { target: { value: "50000" } });
    expect(await screen.findByText(/restera.*30[\s ]?000/i)).toBeTruthy();
  });

  it("ET LA FACTURE PASSE EN « PARTIELLE », PAS EN « PAYÉE »", async () => {
    DOCS = [facture()];
    poser();
    await ouvrirEncaissement();
    fireEvent.change(await screen.findByLabelText(/Montant versé/i), { target: { value: "50000" } });
    fireEvent.click(await screen.findByText(/Espèces/i));
    await waitFor(() => expect(maj.length).toBeGreaterThan(0));
    const m = maj.find(x => x.statut);
    expect(m.statut).toBe("partielle");
    expect(m.paye).toBe(50000);
  });

  it("ON PEUT REVENIR DESSUS : le bouton reste là", async () => {
    DOCS = [facture({ statut: "partielle", paye: 50000 })];
    poser();
    const bouton = await ouvrirEncaissement();
    // Et il propose le RESTE, pas le total.
    expect((await screen.findByLabelText(/Montant versé/i)).value).toBe("30000");
  });

  it("l'écran rappelle ce qui est déjà versé", async () => {
    DOCS = [facture({ statut: "partielle", paye: 50000 })];
    poser();
    await ouvrirEncaissement();
    expect(await screen.findByText(/Déjà versé/i)).toBeTruthy();
  });

  it("le dernier versement solde la facture", async () => {
    DOCS = [facture({ statut: "partielle", paye: 50000 })];
    poser();
    await ouvrirEncaissement();
    fireEvent.click(await screen.findByText(/Espèces/i));
    await waitFor(() => expect(maj.find(x => x.statut)).toBeTruthy());
    expect(maj.find(x => x.statut).statut).toBe("payee");
  });
});

describe("Le compteur de ce qui reste à rentrer", () => {
  it("NE COMPTE QUE LE RESTE D'UNE FACTURE PARTIELLE", async () => {
    /* 80 000 dont 50 000 reçus : il reste 30 000 à attendre. Compter
       80 000 ferait relancer un client qui a déjà payé plus de la moitié. */
    DOCS = [facture({ statut: "partielle", paye: 50000 })];
    poser();
    await screen.findByText(/Pas encore encaissé/i);
    const ligne = screen.getByText(/Pas encore encaissé/i).parentElement;
    expect(ligne.textContent).toMatch(/30[\s ]?000/);
    expect(ligne.textContent).not.toMatch(/80[\s ]?000/);
  });

  it("et compte le total d'une facture pas du tout réglée", async () => {
    DOCS = [facture()];
    poser();
    await screen.findByText(/Pas encore encaissé/i);
    expect(screen.getByText(/Pas encore encaissé/i).parentElement.textContent).toMatch(/80[\s ]?000/);
  });
});
