/* ========================================================================
   L'ENREGISTREMENT DES STOCKS AVEC LES PHOTOS

   Demandé par le patron le 19 déc. 2026 : « n'oublie pas l'enregistrement
   des stocks aussi, ça doit s'afficher comme ce qu'on vient de faire du
   côté saisie de vente ».

   C'était criant à la lecture du code : l'écran Entrée / Sortie de stock
   passait le petit menu SANS AUCUNE vignette. Le commerçant qui ne lit pas
   n'avait donc rien pour reconnaître son article au moment de recevoir sa
   marchandise — et c'est justement le moment où il a des cartons dans les
   mains, pas un clavier.

   Ces tests tiennent les deux écrans où l'on enregistre du stock, et
   surtout le chemin qui a failli disparaître : l'article qui n'existe pas
   encore.
   ======================================================================== */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("../supabase", () => {
  const vide = { data: [], error: null };
  const builder = new Proxy({}, {
    get(_, prop) {
      if (prop === "then") return (r) => Promise.resolve(vide).then(r);
      return () => builder;
    },
  });
  return { supabase: { from: () => builder } };
});

import MouvementsStock from "../components/MouvementsStock";
import SaisieForm from "../components/SaisieForm";

const produits = [
  { id: 1, nom: "Batterie 12V", marque: "YUXING", categorie: "Batteries", stock: 4, prix_vente: 18000, prix_achat: 14000 },
  { id: 2, nom: "Huile moteur 1L", marque: "RAAS", categorie: "Huiles", stock: 20, prix_vente: 3500, prix_achat: 2500 },
];
const vignettes = { 1: "data:image/jpeg;base64,BATT", 2: "data:image/jpeg;base64,HUILE" };

beforeEach(() => {
  window.speechSynthesis = { speak: vi.fn(), cancel: vi.fn(), getVoices: () => [] };
  window.SpeechSynthesisUtterance = function () { return {}; };
});
afterEach(() => { delete window.speechSynthesis; delete window.SpeechSynthesisUtterance; });

const choisir = async (user, nom) => {
  await user.click(screen.getByRole("button", { name: /quel article/i }));
  await user.click(await screen.findByLabelText(`Ajouter ${nom}`));
};

describe("Entrée de stock : le grand écran avec les photos", () => {
  const poser = (mode = "entree") => {
    render(<MouvementsStock mode={mode} produits={produits} vignettes={vignettes}
      historique={[]} boutiqueId={1} fournisseurs={[]} monNom="Patron"
      onRefresh={vi.fn()} onStatut={vi.fn()} />);
    return userEvent.setup();
  };

  it("ouvre le catalogue et affiche les photos des articles", async () => {
    const user = poser();
    await user.click(screen.getByRole("button", { name: /quel article as-tu reçu/i }));
    /* Les images du catalogue portent volontairement un texte alternatif
       vide : le nom de l'article est écrit juste à côté, et le faire lire
       deux fois par un lecteur d'écran n'aide personne. On vérifie donc la
       photo sur la carte elle-même. */
    const carte = await screen.findByLabelText("Ajouter Batterie 12V");
    expect(carte.querySelector("img").getAttribute("src")).toBe("data:image/jpeg;base64,BATT");
  });

  it("choisir un article le retient et referme le catalogue", async () => {
    /* UNE différence avec la vente : ici on enregistre UN article, donc le
       catalogue se referme dès qu'il est pris. */
    const user = poser();
    await choisir(user, "Batterie 12V");
    expect(screen.queryByLabelText(/rechercher un article/i)).toBeNull();
    expect(screen.getByRole("button", { name: /Batterie 12V/ })).toBeInTheDocument();
  });

  it("reprend le prix d'achat et le prix de vente de la fiche", async () => {
    const user = poser();
    await choisir(user, "Batterie 12V");
    const champs = screen.getAllByRole("spinbutton").map(c => c.value);
    expect(champs).toContain("14000");
    expect(champs).toContain("18000");
  });

  it("LE CHEMIN QUI A FAILLI DISPARAÎTRE : l'article qui n'existe pas encore", async () => {
    /* L'ancien menu permettait de créer un article en tapant son nom. En le
       remplaçant par le catalogue, ce chemin serait parti sans bruit — et un
       commerçant recevant une marchandise nouvelle n'aurait plus rien pu
       enregistrer. */
    const user = poser();
    await user.click(screen.getByRole("button", { name: /n'existe pas encore/i }));
    const champ = screen.getByLabelText(/nom du nouvel article/i);
    await user.type(champ, "Pneu arrière");
    expect(screen.getByText(/Nouvel article : « Pneu arrière »/)).toBeInTheDocument();
  });

  it("une SORTIE de stock ne propose pas de créer un article", () => {
    /* On ne peut pas sortir du stock un article qu'on n'a jamais eu. */
    poser("sortie");
    expect(screen.queryByRole("button", { name: /n'existe pas encore/i })).toBeNull();
    expect(screen.getByRole("button", { name: /quel article sort du stock/i })).toBeInTheDocument();
  });
});

describe("Réception de stock depuis l'écran de vente", () => {
  const poser = async () => {
    render(<SaisieForm produits={produits} vignettes={vignettes} onSubmit={vi.fn()}
      chargement={false} fournisseurs={[]} clientsConnus={[]} journal={[]} moi="Patron" />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /^stock$/i }));
    return user;
  };

  it("le même grand écran qu'en vente, avec les photos", async () => {
    const user = await poser();
    await user.click(screen.getByRole("button", { name: /quel article as-tu reçu/i }));
    const carte = await screen.findByLabelText("Ajouter Huile moteur 1L");
    expect(carte.querySelector("img").getAttribute("src")).toBe("data:image/jpeg;base64,HUILE");
  });

  it("CHOISIR UN ARTICLE NE LE MET PAS DANS UNE VENTE", async () => {
    /* Le piège de la mise en commun : le catalogue de la vente ajoute au
       panier. En réception de stock, un article envoyé au panier
       apparaîtrait dans une vente qui n'a jamais eu lieu — une recette
       inventée. */
    const user = await poser();
    await choisir(user, "Huile moteur 1L");
    expect(screen.queryByText(/PANIER/)).toBeNull();
    expect(screen.getByRole("button", { name: /Huile moteur 1L/ })).toBeInTheDocument();
  });

  it("l'article qui n'existe pas encore reste possible ici aussi", async () => {
    const user = await poser();
    await user.click(screen.getByRole("button", { name: /n'existe pas encore/i }));
    await user.type(screen.getByLabelText(/nom du nouvel article/i), "Chambre à air");
    expect(screen.getByLabelText(/nom du nouvel article/i).value).toBe("Chambre à air");
  });
});
