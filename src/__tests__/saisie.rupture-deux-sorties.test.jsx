/* QUAND LE STOCK NE SUFFIT PAS, L'ÉCRAN PROPOSE DEUX SORTIES.

   Demandé par le patron le 25 décembre 2026. Ce matin on a réparé la
   moitié du défaut : le panier ne s'efface plus quand la vente est
   refusée. Mais il restait un bandeau rouge et rien d'autre — à lui de
   retrouver quelle ligne coinçait et de corriger à la main.

   Il a choisi deux sorties, et elles ne servent pas au même moment :

   · « JE N'AI QUE ÇA » quand le chiffre de la base est juste. La vente
     se ramène à ce qui reste.

   · « C'EST FAUX, VOICI CE QUE J'AI » quand il ment — le cas courant
     chez lui : 747 articles sur 943 sont à zéro dans la base, souvent
     parce qu'un carton reçu le matin n'est pas encore saisi. Il tape le
     vrai nombre, le stock se corrige, la vente repart.

   CE QUE CES TESTS PROTÈGENT SURTOUT : qu'on ne vende jamais plus que ce
   qu'on a dit, et qu'une correction de stock n'invente pas un achat. */
import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import SaisieForm from "../components/SaisieForm";

vi.mock("../supabase", () => ({
  supabase: { from: () => new Proxy({}, { get: () => () => ({}) }) },
}));

const PRODUITS = [
  { id: 1, nom: "Casque SONLINK", stock: 2, prix_vente: 5000, prix_achat: 3000, seuil_alerte: 1 },
  { id: 2, nom: "Patin", stock: 0, prix_vente: 2000, prix_achat: 1000, seuil_alerte: 1 },
  { id: 3, nom: "Ampoule", stock: 50, prix_vente: 500, prix_achat: 200, seuil_alerte: 1 },
];

const choisir = async (user, nom) => {
  await user.click(screen.getByRole("button", { name: /choisir un article/i }));
  const champ = await screen.findByLabelText(/rechercher un article/i);
  await user.clear(champ);
  await user.type(champ, nom.slice(0, 6));
  await user.click(await screen.findByLabelText(`Ajouter ${nom}`));
  await user.click(screen.getByRole("button", { name: /^valider$/i }));
  await waitFor(() => expect(screen.queryByLabelText(/rechercher un article/i)).toBeNull());
};

const rendre = (extra = {}) => {
  const onSubmit = vi.fn(async () => ({ ok: true }));
  const onCorrigerStock = vi.fn(async () => ({ ok: true, faits: 1, rates: [], sansTrace: [] }));
  render(
    <SaisieForm produits={PRODUITS} onSubmit={onSubmit} onCorrigerStock={onCorrigerStock}
      chargement={false} estEntrepot={false} fournisseurs={[]} clientsConnus={[]}
      promos={{}} beneficiairesConnus={[]} {...extra} />
  );
  return { onSubmit, onCorrigerStock };
};

const enregistrer = async (user) =>
  user.click(screen.getByRole("button", { name: /enregistrer/i }));

const mettreQte = async (user, n) => {
  const champ = screen.getByTitle("Quantité");
  await user.clear(champ);
  await user.type(champ, String(n));
};

const ecranRupture = () => screen.queryByRole("dialog", { name: /pas assez en stock/i });

describe("l'écran s'ouvre quand le stock ne suffit pas", () => {
  it("IL S'OUVRE, ET LA VENTE N'EST PAS ENVOYÉE", async () => {
    const user = userEvent.setup();
    const { onSubmit } = rendre();
    await choisir(user, "Casque SONLINK");
    await mettreQte(user, 5);
    await enregistrer(user);

    expect(ecranRupture()).toBeTruthy();
    /* Rien ne part tant qu'il n'a pas tranché : une vente envoyée puis
       refusée par le serveur lui ferait lire un échec pour un geste qu'on
       savait condamné d'avance. */
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("il nomme l'article, le demandé et le disponible", async () => {
    const user = userEvent.setup();
    rendre();
    await choisir(user, "Casque SONLINK");
    await mettreQte(user, 5);
    await enregistrer(user);

    const boite = ecranRupture();
    expect(boite.textContent).toMatch(/Casque SONLINK/);
    expect(boite.textContent).toMatch(/demandé/);
    expect(boite.textContent).toMatch(/dispo/);
  });

  it("IL NE S'OUVRE PAS QUAND LE STOCK SUFFIT", async () => {
    /* Un écran qui s'ouvre pour rien se fait fermer sans être lu, et le
       jour où il dit quelque chose d'important, il est déjà invisible. */
    const user = userEvent.setup();
    const { onSubmit } = rendre();
    await choisir(user, "Ampoule");
    await enregistrer(user);

    expect(ecranRupture()).toBeNull();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
  });
});

describe("« Je n'ai que ça » ramène la vente à ce qui reste", () => {
  it("LA QUANTITÉ DESCEND AU DISPONIBLE", async () => {
    const user = userEvent.setup();
    rendre();
    await choisir(user, "Casque SONLINK");
    await mettreQte(user, 5);
    await enregistrer(user);

    await user.click(screen.getByRole("button", { name: /je n'ai que ça/i }));

    await waitFor(() => expect(ecranRupture()).toBeNull());
    expect(screen.getByTitle("Quantité").value).toBe("2");
  });

  it("N'ENVOIE PAS LA VENTE TOUT SEUL : le total a changé, il doit le voir", async () => {
    /* Une vente dont le montant bouge sans qu'on l'ait vu, c'est une
       vente qu'on conteste au comptoir. */
    const user = userEvent.setup();
    const { onSubmit } = rendre();
    await choisir(user, "Casque SONLINK");
    await mettreQte(user, 5);
    await enregistrer(user);
    await user.click(screen.getByRole("button", { name: /je n'ai que ça/i }));

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("UN ARTICLE À ZÉRO SORT DU PANIER au lieu d'y rester à 0", async () => {
    /* Une ligne à zéro passerait le contrôle sans rien vendre, et le
       ticket porterait le nom d'un article que le client n'a pas eu. */
    const user = userEvent.setup();
    rendre();
    await choisir(user, "Patin");
    await enregistrer(user);

    await user.click(screen.getByRole("button", { name: /je n'ai que ça/i }));

    await waitFor(() => expect(ecranRupture()).toBeNull());
    expect(screen.queryAllByTitle("Quantité").length).toBe(0);
  });
});

describe("« C'est faux, voici ce que j'ai » corrige puis vend", () => {
  it("LE STOCK EST CORRIGÉ AVEC LE CHIFFRE TAPÉ, ET LA VENTE PART", async () => {
    const user = userEvent.setup();
    const { onSubmit, onCorrigerStock } = rendre();
    await choisir(user, "Casque SONLINK");
    await mettreQte(user, 5);
    await enregistrer(user);

    await user.type(screen.getByLabelText(/vrai stock de Casque SONLINK/i), "12");
    await user.click(screen.getByRole("button", { name: /c'est faux/i }));

    await waitFor(() => expect(onCorrigerStock).toHaveBeenCalledTimes(1));
    const corrections = onCorrigerStock.mock.calls[0][0];
    expect(corrections).toHaveLength(1);
    expect(corrections[0].compte).toBe(12);
    expect(corrections[0].produit.id).toBe(1);

    /* La vente repart sans repasser par le contrôle : les produits en
       mémoire portent encore l'ancien stock tant que le rechargement
       n'est pas revenu, et elle se ferait refuser pour rien. */
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0].lignes[0].quantite).toBe(5);
  });

  it("SI LA CORRECTION RATE, ON NE VEND PAS", async () => {
    /* Sinon la vente buterait sur le même stock et le patron verrait
       deux refus pour un seul geste. */
    const user = userEvent.setup();
    const onCorrigerStock = vi.fn(async () => ({ ok: false, rates: ["réseau"] }));
    const { onSubmit } = rendre({ onCorrigerStock });
    await choisir(user, "Casque SONLINK");
    await mettreQte(user, 5);
    await enregistrer(user);

    await user.type(screen.getByLabelText(/vrai stock de Casque SONLINK/i), "12");
    await user.click(screen.getByRole("button", { name: /c'est faux/i }));

    await waitFor(() => expect(onCorrigerStock).toHaveBeenCalledTimes(1));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("le bouton reste éteint tant qu'aucun vrai chiffre n'est tapé", async () => {
    const user = userEvent.setup();
    rendre();
    await choisir(user, "Casque SONLINK");
    await mettreQte(user, 5);
    await enregistrer(user);

    expect(screen.getByRole("button", { name: /c'est faux/i }).disabled).toBe(true);
    await user.type(screen.getByLabelText(/vrai stock de Casque SONLINK/i), "12");
    expect(screen.getByRole("button", { name: /c'est faux/i }).disabled).toBe(false);
  });

  it("SANS onCorrigerStock, LE BOUTON N'APPARAÎT PAS", async () => {
    /* L'écran de saisie ne parle pas à la base. Monté quelque part sans
       ce branchement, il ne doit pas offrir un bouton qui ne fait rien. */
    const user = userEvent.setup();
    rendre({ onCorrigerStock: null });
    await choisir(user, "Casque SONLINK");
    await mettreQte(user, 5);
    await enregistrer(user);

    expect(ecranRupture()).toBeTruthy();
    expect(screen.queryByRole("button", { name: /c'est faux/i })).toBeNull();
    expect(screen.getByRole("button", { name: /je n'ai que ça/i })).toBeTruthy();
  });
});

describe("le code garde la promesse", () => {
  const sansCommentaires = (f) => readFileSync(f, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

  it("CORRIGER LE STOCK N'INVENTE PAS UN ACHAT", () => {
    /* Le piège de ce travail : passer par une réception (action "ajout")
       ferait grossir les dépenses d'une marchandise que personne n'a
       payée ce jour-là, et le bénéfice du mois serait faux. On écrit une
       ligne d'inventaire à montant nul, comme l'écran Inventaire. */
    const s = sansCommentaires("src/operations.js");
    const i = s.indexOf("export const corrigerStockCompte");
    expect(i).toBeGreaterThan(-1);
    const corps = s.slice(i, s.indexOf("export const corrigerStocksComptes"));
    expect(corps).toMatch(/type: "inventaire"/);
    expect(corps).toMatch(/montant: 0/);
    expect(corps).toMatch(/benefice_etabli: 0/);
    expect(corps).not.toMatch(/action: "ajout"/);
  });

  it("le serveur garde son propre refus : l'écran ne le remplace pas", () => {
    /* Lui seul voit ce qu'une autre caisse a vendu pendant que ce panier
       se remplissait. L'écran est la conversation AVANT le garde-fou, pas
       le garde-fou. */
    const s = sansCommentaires("src/operations.js");
    expect(s).toMatch(/if \(actuel < qte\) return \{ ok: false, err: `stock insuffisant/);
  });
});
