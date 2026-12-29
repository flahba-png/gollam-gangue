/* CRÉER UN PRODUIT AVEC TOUTE SA FICHE.
   28 décembre 2026 — « dans stock nouveau produit on doit pouvoir
   mettre toutes les informations du produit », puis « mets la photo
   aussi dans la création ».

   La création n'écrivait que six colonnes sur dix-neuf. Les tarifs de
   gros, les seuils, le code-barres, la référence OEM, la photo
   n'existaient que derrière le crayon — donc un commerçant qui saisit
   son catalogue le faisait deux fois, article par article.

   Deux garanties comptent plus que la liste des champs, et ce sont
   elles que ces tests protègent :

   · un tarif de gros laissé vide reste VIDE, jamais zéro — un prix de
     gros à 0 F se vendrait à zéro francs ;
   · la photo passe par le MÊME traitement que la fiche, et par
     l'appareil photo INTÉGRÉ : `capture="environment"` lance
     l'application caméra d'Android, qui tue Gollam pour récupérer la
     mémoire, et la photo n'a nulle part où revenir (signalé le
     27 décembre 2026 par un client). */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

let dernierInsert = null;

vi.mock("../supabase", () => {
  const vide = { data: [], error: null };
  const builder = new Proxy({}, {
    get(_, prop) {
      if (prop === "then") return (resoudre) => Promise.resolve(vide).then(resoudre);
      if (prop === "insert") return (lignes) => { dernierInsert = lignes; return builder; };
      return () => builder;
    },
  });
  return { supabase: { from: () => builder } };
});

const compresser = vi.fn(async (f, max) => (max ? "data:image/jpeg;base64,MINI" : "data:image/jpeg;base64,PHOTO"));
vi.mock("../affiche", () => ({
  compresserPhoto: (f, max) => compresser(f, max),
  vignetteDepuisDataUrl: async () => "data:image/jpeg;base64,MINI",
  partagerPubArticle: vi.fn(),
}));

import Stock from "../components/Stock";

const afficher = (extra = {}) => {
  const onStatut = vi.fn();
  render(<Stock produits={[]} boutiqueId={1} boutique={{ id: 1, nom: "Q" }}
    onRefresh={vi.fn()} fournisseurs={[{ id: "f1", nom: "Grossiste" }]} tranches={[]}
    onTransfer={null} voirPrixAchat peutModifier onAudit={vi.fn()} onStatut={onStatut} {...extra} />);
  return { user: userEvent.setup(), onStatut };
};

const ouvrirCreation = async (user) => {
  const bouton = screen.getByText(/Nouveau produit|Ajouter un produit|^\+/i);
  await user.click(bouton);
};

beforeEach(() => { dernierInsert = null; compresser.mockClear(); });

describe("les détails se déplient, ils ne s'imposent pas", () => {
  it("le formulaire court reste court", async () => {
    /* Le catalogue se saisit debout, entre deux clients : nom, prix,
       quantité, suivant. Dérouler dix-neuf champs devant quelqu'un qui
       en veut quatre lui coûterait chaque jour ce qu'il gagne une fois. */
    const { user } = afficher();
    await ouvrirCreation(user);
    expect(screen.getByPlaceholderText(/Nom du produit/i)).toBeTruthy();
    // Les champs avancés sont absents tant qu'on ne les demande pas.
    expect(screen.queryByPlaceholderText(/Prix demi-gros/i)).toBeNull();
    expect(screen.queryByPlaceholderText(/Référence OEM/i)).toBeNull();
  });

  it("et tout apparaît quand on le demande", async () => {
    const { user } = afficher();
    await ouvrirCreation(user);
    await user.click(screen.getByText(/Plus de détails/i));
    for (const champ of [/Prix demi-gros/i, /Prix gros/i, /Code-barres/i,
                         /Référence OEM/i, /Compatibilité/i, /Unités\/carton/i,
                         /Frais\/unité/i, /Alerte/i]) {
      expect(screen.getByPlaceholderText(champ), `champ manquant : ${champ}`).toBeTruthy();
    }
  });
});

describe("ce qui part dans la base", () => {
  it("UN TARIF DE GROS LAISSÉ VIDE RESTE VIDE, jamais zéro", async () => {
    /* La garantie la plus coûteuse si elle saute : un prix de gros à
       0 F se vendrait à zéro francs, et personne ne le verrait avant
       la première vente en gros. */
    const { user } = afficher();
    await ouvrirCreation(user);
    await user.type(screen.getByPlaceholderText(/Nom du produit/i), "PLAQUETTE");
    await user.click(screen.getByText(/Créer le produit/i));
    await waitFor(() => expect(dernierInsert).not.toBeNull());
    expect(dernierInsert.prix_demi_gros).toBeNull();
    expect(dernierInsert.prix_gros).toBeNull();
    expect(dernierInsert.seuil_gros).toBeNull();
  });

  it("le seuil d'alerte vaut 2 comme partout ailleurs", async () => {
    // `p.seuil_alerte ?? 2` est la règle du reste de l'app : un article
    // créé ne doit pas se comporter autrement qu'un article importé.
    const { user } = afficher();
    await ouvrirCreation(user);
    await user.type(screen.getByPlaceholderText(/Nom du produit/i), "PLAQUETTE");
    await user.click(screen.getByText(/Créer le produit/i));
    await waitFor(() => expect(dernierInsert).not.toBeNull());
    expect(dernierInsert.seuil_alerte).toBe(2);
    expect(dernierInsert.unites_par_carton).toBe(1);
  });

  it("porte les champs d'identification saisis", async () => {
    const { user } = afficher();
    await ouvrirCreation(user);
    await user.type(screen.getByPlaceholderText(/Nom du produit/i), "PLAQUETTE");
    await user.click(screen.getByText(/Plus de détails/i));
    await user.type(screen.getByPlaceholderText(/Code-barres/i), "123456");
    await user.type(screen.getByPlaceholderText(/Référence OEM/i), "OEM-9");
    await user.type(screen.getByPlaceholderText(/Prix demi-gros/i), "4000");
    await user.click(screen.getByText(/Créer le produit/i));
    await waitFor(() => expect(dernierInsert).not.toBeNull());
    expect(dernierInsert.code_barre).toBe("123456");
    expect(dernierInsert.reference_oem).toBe("OEM-9");
    expect(dernierInsert.prix_demi_gros).toBe(4000);
  });
});

describe("la photo, dès la création", () => {
  it("offre l'appareil photo INTÉGRÉ, pas celui du téléphone", async () => {
    /* `capture="environment"` lance l'application caméra d'Android,
       qui tue Gollam pour récupérer la mémoire : au retour, la photo
       n'a nulle part où revenir. « Ça rouvre l'application et puis ça
       prend pas » — un client, 27 décembre 2026. */
    const { user } = afficher();
    await ouvrirCreation(user);
    await user.click(screen.getByText(/Plus de détails/i));
    expect(screen.getAllByText(/Appareil photo/i).length).toBeGreaterThan(0);
    const champs = document.querySelectorAll('input[type="file"][capture]');
    expect(champs.length).toBe(0);
  });

  it("propose aussi la galerie", async () => {
    const { user } = afficher();
    await ouvrirCreation(user);
    await user.click(screen.getByText(/Plus de détails/i));
    expect(screen.getAllByText(/Galerie/i).length).toBeGreaterThan(0);
  });
});
