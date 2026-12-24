/* L'ÉCRAN DOCUMENTS SAISIT COMME L'ÉCRAN DE VENTE.

   Signalé par le patron : « la manière dont on saisit la facture là-bas
   devrait être la même chose que là où on fait les ventes ». Il avait raison,
   et le motif était plus sérieux que l'allure.

   Documents gardait l'ancienne manière : une liste déroulante portant TOUS les
   articles à faire défiler, puis la quantité et le prix tapés à la main. Le
   prix pris était TOUJOURS le prix de détail.

   D'où le vrai dégât : un devis pour 50 bidons sortait au détail, le client
   acceptait, et la vente appliquait le prix de gros. Le papier remis au client
   ne correspondait plus à ce qu'on lui facturait — la discussion se passe
   devant le comptoir, et c'est le commerçant qui a l'air de tricher.

   Ces tests verrouillent les trois choses qui comptent : le palier s'applique
   comme à la vente, la désignation libre reste possible pour ce qui n'est pas
   au stock, et la base ne reçoit que ce qui s'imprime. */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const inserts = [];
vi.mock("../supabase", () => {
  const b = {
    /* `in` MANQUAIT — 24 décembre 2026.

       L'écran lit ses documents avec `.select("*").in("boutique_id",
       ids)`. Ce faux client s'arrêtait à `select` et `eq` : l'appel
       partait sur `undefined.in(...)`, la promesse était rejetée, et
       personne ne l'attrapait.

       Le test passait quand même — il ne regardait pas ce chargement
       — mais vitest comptait le rejet, et la suite SORTAIT EN ERREUR
       avec zéro test raté. Seize fois. Un code de sortie rouge en
       permanence n'apprend plus rien : on arrête de le lire, et le
       jour où il signale une vraie panne, personne ne le voit.

       Un faux client doit répondre à tout ce que le vrai sait faire,
       même à ce que le test ne vérifie pas. */
    select: () => b, eq: () => b, in: () => b, order: () => b, limit: () => b,
    single: () => Promise.resolve({ data: { id: "d1", numero: "FAC-001", lignes: [] }, error: null }),
    insert: (p) => { inserts.push(p); return b; },
    then: (r) => Promise.resolve({ data: [], error: null }).then(r),
  };
  return { supabase: { from: () => b } };
});
vi.mock("../defilement", () => ({ useBloquerFond: () => {} }));

const faussePage = { document: { write: () => {}, close: () => {} }, focus: () => {}, print: () => {}, close: () => {} };
vi.stubGlobal("open", () => faussePage);

import Documents from "../components/Documents";

// Un article à paliers : gros à partir de 20, demi-gros à partir de 5.
const BATTERIE = {
  id: "p1", nom: "Batterie 12V",
  prix_vente: 45000, prix_demi_gros: 42000, prix_gros: 38000,
  seuil_demi_gros: 5, seuil_gros: 20, stock: 70,
};

const poser = () => render(
  <Documents produits={[BATTERIE]} boutiqueActive={{ id: "b1", nom: "Test" }}
    boutique={{ nom: "Test" }} credits={[]} historique={[]} clientsExtra={[]}
    onStatut={vi.fn()} prefill={null} onPrefillDone={vi.fn()} />
);

const ouvrirCreation = async () => {
  fireEvent.click(await screen.findByText(/Nouveau bon de vente/i));
};

/* ON OUVRE LE GRAND CATALOGUE, COMME A LA VENTE.

   Jusqu'au 21 déc. 2026 cet écran avait son propre petit menu déroulant
   pendant que la vente montrait les photos en plein écran. Le patron l'a
   vu : « bon des ventes, c'est différent de l'écran saisie de vente ». */
const ouvrirCatalogue = async () => {
  fireEvent.click(await screen.findByText(/Choisir des articles/i));
};

const ajouterBatterie = async () => {
  await ouvrirCatalogue();
  fireEvent.click(await screen.findByLabelText(/Ajouter Batterie 12V/i));
  fireEvent.click(await screen.findByLabelText(/Revenir à la saisie/i));
};

describe("Documents saisit les articles comme l'écran de vente", () => {
  it("on cherche l'article au lieu de le dérouler", async () => {
    poser();
    await ouvrirCreation();
    await ouvrirCatalogue();
    expect(await screen.findByPlaceholderText(/Rechercher un article/i)).toBeTruthy();
  });

  it("LE MÊME ÉCRAN QU'À LA VENTE : les articles sortent avec leur photo", async () => {
    poser();
    await ouvrirCreation();
    await ouvrirCatalogue();
    // Le bouton d'ajout par article n'existe que dans le grand catalogue ;
    // l'ancien menu déroulant n'en avait aucun.
    expect(await screen.findByLabelText(/Ajouter Batterie 12V/i)).toBeTruthy();
    expect(await screen.findByLabelText(/Revenir à la saisie/i)).toBeTruthy();
  });

  it("LE CATALOGUE RESTE OUVERT : un bon porte plusieurs lignes", async () => {
    poser();
    await ouvrirCreation();
    await ouvrirCatalogue();
    fireEvent.click(await screen.findByLabelText(/Ajouter Batterie 12V/i));
    // Toujours dans le catalogue : on peut en prendre un deuxième sans rouvrir.
    expect(screen.queryByLabelText(/Ajouter Batterie 12V/i)).toBeTruthy();
  });

  it("le scanner code-barres est là, comme à la vente", async () => {
    poser();
    await ouvrirCreation();
    expect(await screen.findByLabelText(/Scanner un code-barres/i)).toBeTruthy();
  });

  it("une quantité de 1 prend le prix de détail", async () => {
    poser();
    await ouvrirCreation();
    await ajouterBatterie();
    expect(await screen.findByText(/TOTAL\s*:\s*45[\s ]?000/)).toBeTruthy();
  });

  it("LE DÉGÂT RÉPARÉ : 25 pièces prennent le prix de gros, pas le détail", async () => {
    poser();
    await ouvrirCreation();
    await ajouterBatterie();
    fireEvent.change(await screen.findByLabelText(/Quantité de Batterie 12V/i), { target: { value: "25" } });
    // 25 × 38 000 (gros), et surtout PAS 25 × 45 000 (détail) = 1 125 000.
    expect(await screen.findByText(/38[\s ]?000/)).toBeTruthy();
    expect(screen.queryByText(/1[\s ]?125[\s ]?000/)).toBeNull();
  });

  it("le palier affiché suit la quantité", async () => {
    poser();
    await ouvrirCreation();
    await ajouterBatterie();
    fireEvent.change(await screen.findByLabelText(/Quantité de Batterie 12V/i), { target: { value: "25" } });
    await waitFor(() => expect(screen.getAllByText("Gros").length).toBeGreaterThan(0));
  });

  it("la désignation libre reste possible : un devis porte aussi du transport", async () => {
    poser();
    await ouvrirCreation();
    const libre = await screen.findByPlaceholderText(/désignation libre/i);
    fireEvent.change(libre, { target: { value: "Transport Bouaké" } });
    fireEvent.click(await screen.findByLabelText(/Ajouter la désignation libre/i));
    expect(await screen.findByText("Transport Bouaké")).toBeTruthy();
  });

  it("LA BASE NE REÇOIT QUE CE QUI S'IMPRIME : ni palier, ni grille de tarifs", async () => {
    inserts.length = 0;
    poser();
    await ouvrirCreation();
    await ajouterBatterie();
    fireEvent.click(await screen.findByText(/Créer \+ imprimer/i));
    await waitFor(() => expect(inserts.length).toBeGreaterThan(0));
    const doc = inserts.find(p => p && p.lignes);
    expect(doc).toBeTruthy();
    /* CE GARDE EXISTE POUR QUE LA BASE NE REÇOIVE PAS LA MÉCANIQUE DES PRIX
       — palier, grille de tarifs, prix d'achat, marge. Un document est un
       papier : il ne porte que ce qui s'imprime dessus, plus de quoi
       retrouver l'article.

       produitId est entré le 18 déc. 2026, quand le bon de livraison s'est
       mis à faire bouger le stock : sans lui, un article renommé après la
       livraison perdait son lien et son stock ne revenait pas. C'est une
       référence, pas un prix — d'où la liste fermée ci-dessous, qui laisse
       passer celui-là et refuse tout le reste. */
    expect(Object.keys(doc.lignes[0]).sort()).toEqual(["nom", "produitId", "pu", "qte"]);
  });
});
