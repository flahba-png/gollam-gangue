/* Le micro sur l'écran de vente : dire le nom au lieu de le lire.

   L'idée vient du terrain, et elle renverse le problème : ne pas savoir lire
   n'empêche pas de savoir dire. Le commerçant prononce le nom de son
   article, et l'application le rapproche des noms DÉJÀ ÉCRITS du catalogue.
   Le nom écrit ne bouge pas — le reçu du client sort donc comme avant.

   Ce fichier garde trois choses, dans cet ordre d'importance :
   1. le micro ne remplace rien — sans lui, tout marche comme avant ;
   2. ce qui est TAPÉ l'emporte toujours sur ce qui a été dit ;
   3. le patron voit ce que la machine a compris, et peut l'annuler. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ProduitSelect from "../components/ProduitSelect";

// Vignettes : sans elles, la grille d'images n'a rien à montrer.
const VIGNETTES = { 1: "data:image/jpeg;base64,CASQUE", 2: "data:image/jpeg;base64,PNEU" };

const PRODUITS = [
  { id: 1, nom: "CASQUE INTEGRAL", stock: 4, prix_vente: 25000 },
  { id: 2, nom: "PNEU AVANT 2.75", stock: 12, prix_vente: 18000 },
  { id: 3, nom: "BIDON HUILE 1L", stock: 6, prix_vente: 3500 },
];

// Faux moteur de reconnaissance, piloté à la main par les tests.
let instances = [];
class FauxMoteur {
  constructor() { this.lang = ""; this.arrete = false; instances.push(this); }
  start() { this.demarre = true; }
  stop() { this.arrete = true; }
  abort() { this.arrete = true; }
  // Simule ce que Chrome renvoie : plusieurs hypothèses par énoncé.
  dire(...textes) {
    act(() => { this.onresult({ results: [textes.map(t => ({ transcript: t }))] }); });
  }
  echouer(code) { act(() => { this.onerror({ error: code }); }); }
}

const poser = (props = {}) => {
  const onSelect = vi.fn();
  render(<ProduitSelect produits={PRODUITS} value="" onSelect={onSelect} {...props} />);
  return { onSelect, user: userEvent.setup() };
};
const ouvrirListe = async (user) => {
  await user.click(screen.getByPlaceholderText(/Rechercher/i));
  await waitFor(() => expect(screen.getByText("CASQUE INTEGRAL")).toBeTruthy());
};
const micro = () => screen.queryByLabelText(/Dire le nom de l'article/i);
// La grille se reconnaît à ses deux colonnes. Le nom de l'article s'affiche
// dans les deux vues, donc le texte seul ne dit pas laquelle est à l'écran.
const grille = () => document.querySelector('[style*="grid-template-columns: 1fr 1fr"]');
const noms = () => PRODUITS.map(p => p.nom).filter(n => screen.queryByText(n));

beforeEach(() => {
  instances = [];
  window.SpeechRecognition = FauxMoteur;
  try { localStorage.clear(); } catch { /* vide */ }
});
afterEach(() => { delete window.SpeechRecognition; delete window.webkitSpeechRecognition; });

describe("Recherche vocale : un chemin de plus, jamais le seul", () => {
  it("n'affiche aucun micro là où le navigateur ne sait pas écouter", async () => {
    delete window.SpeechRecognition;
    const { user } = poser();
    await ouvrirListe(user);
    expect(micro()).toBeNull();
    // et la liste marche exactement comme avant
    expect(noms()).toHaveLength(3);
  });

  it("écoute en français — pas dans la langue du téléphone", async () => {
    const { user } = poser();
    await user.click(micro());
    await waitFor(() => expect(instances).toHaveLength(1));
    expect(instances[0].lang).toBe("fr-FR");
    expect(instances[0].demarre).toBe(true);
  });

  it("réduit la liste à ce qui a été dit", async () => {
    const { user } = poser();
    await ouvrirListe(user);
    await user.click(micro());
    await waitFor(() => expect(instances).toHaveLength(1));
    instances[0].dire("casque integral");
    await waitFor(() => expect(noms()).toEqual(["CASQUE INTEGRAL"]));
  });

  it("retient l'hypothèse qui correspond à un article réel, pas la première", async () => {
    const { user } = poser();
    await ouvrirListe(user);
    await user.click(micro());
    await waitFor(() => expect(instances).toHaveLength(1));
    // Chrome propose d'abord un mot qui n'existe pas dans le stock.
    instances[0].dire("telephone samsung", "casque integral");
    await waitFor(() => expect(noms()).toEqual(["CASQUE INTEGRAL"]));
  });

  it("montre ce qu'il a compris, pour qu'on puisse voir qu'il s'est trompé", async () => {
    const { user } = poser();
    await ouvrirListe(user);
    await user.click(micro());
    await waitFor(() => expect(instances).toHaveLength(1));
    instances[0].dire("bidon huile");
    const banniere = await screen.findByText(/tu as dit/i);
    // Le texte compris doit être lisible dans la bannière elle-même, pas
    // seulement quelque part sur l'écran (le nom de l'article y est aussi).
    expect(banniere.textContent).toMatch(/bidon huile/i);
  });

  it("s'annule d'un geste et rend la liste entière", async () => {
    const { user } = poser();
    await ouvrirListe(user);
    await user.click(micro());
    await waitFor(() => expect(instances).toHaveLength(1));
    instances[0].dire("casque integral");
    await waitFor(() => expect(noms()).toEqual(["CASQUE INTEGRAL"]));
    await user.click(screen.getByLabelText(/Annuler la recherche vocale/i));
    await waitFor(() => expect(noms()).toHaveLength(3));
  });

  it("ce qui est TAPÉ l'emporte sur ce qui a été dit", async () => {
    const { user } = poser();
    await ouvrirListe(user);
    await user.click(micro());
    await waitFor(() => expect(instances).toHaveLength(1));
    instances[0].dire("casque integral");
    await waitFor(() => expect(noms()).toEqual(["CASQUE INTEGRAL"]));
    await user.type(screen.getByPlaceholderText(/Rechercher/i), "pneu");
    await waitFor(() => expect(noms()).toEqual(["PNEU AVANT 2.75"]));
  });

  it("et parler l'emporte sur ce qui avait été tapé", async () => {
    /* L'inverse du test précédent : la dernière action commande, dans les
       deux sens. Sinon le patron doit deviner lequel des deux filtres
       s'applique, et c'est exactement ce qu'on cherche à lui éviter. */
    const { user } = poser();
    await ouvrirListe(user);
    await user.type(screen.getByPlaceholderText(/Rechercher/i), "pneu");
    await waitFor(() => expect(noms()).toEqual(["PNEU AVANT 2.75"]));
    await user.click(micro());
    await waitFor(() => expect(instances).toHaveLength(1));
    instances[0].dire("casque integral");
    await waitFor(() => expect(noms()).toEqual(["CASQUE INTEGRAL"]));
    expect(screen.getByPlaceholderText(/Rechercher/i).value).toBe("");
  });

  it("répond en IMAGES à qui a parlé, même s'il était en mode liste", async () => {
    /* Répondre par une liste de noms écrits à quelqu'un qui vient de parler
       annule tout l'intérêt : s'il a parlé, c'est souvent parce qu'il ne
       lit pas. */
    const { user } = poser({ vignettes: VIGNETTES });
    await ouvrirListe(user);
    /* On s'appuie sur l'intitulé du bouton, pas sur un comptage d'images :
       le mode liste affiche déjà de petites vignettes dans ses rangées. Ce
       bouton propose toujours l'AUTRE vue, donc « Voir les images » prouve
       qu'on est en liste. */
    expect(screen.getByText(/Voir les images/i)).toBeTruthy();
    await user.click(micro());
    await waitFor(() => expect(instances).toHaveLength(1));
    instances[0].dire("casque integral");
    await waitFor(() => expect(screen.getByText(/Voir la liste/i)).toBeTruthy());
    expect(grille()).toBeTruthy();
  });

  it("mais « Voir la liste » rend vraiment la liste après une recherche vocale", async () => {
    // Sinon le bouton ment : il dit « liste » et laisse les images.
    const { user } = poser({ vignettes: VIGNETTES });
    await ouvrirListe(user);
    await user.click(micro());
    await waitFor(() => expect(instances).toHaveLength(1));
    instances[0].dire("casque integral");
    await waitFor(() => expect(screen.getByText(/Voir la liste/i)).toBeTruthy());
    await user.click(screen.getByText(/Voir la liste/i));
    await waitFor(() => expect(screen.getByText(/Voir les images/i)).toBeTruthy());
  });

  it("ne force pas les images quand il n'y en a aucune à montrer", async () => {
    const { user } = poser(); // aucune vignette
    await ouvrirListe(user);
    await user.click(micro());
    await waitFor(() => expect(instances).toHaveLength(1));
    instances[0].dire("casque integral");
    await waitFor(() => expect(noms()).toEqual(["CASQUE INTEGRAL"]));
    // Sans vignette, pas même le bouton de bascule : rien à montrer.
    expect(screen.queryByText(/Voir la liste/i)).toBeNull();
    expect(screen.queryByText(/Voir les images/i)).toBeNull();
    /* Et surtout pas une grille de cases vides, qui serait pire qu'une
       liste : on n'y reconnaîtrait rien du tout. */
    expect(grille()).toBeNull();
  });

  it("dit ce qui marche encore quand le réseau manque", async () => {
    const { user } = poser();
    await ouvrirListe(user);
    await user.click(micro());
    await waitFor(() => expect(instances).toHaveLength(1));
    instances[0].echouer("network");
    await waitFor(() => expect(screen.getByText(/images/i)).toBeTruthy());
    // la liste reste utilisable
    expect(noms()).toHaveLength(3);
  });

  it("explique le micro bloqué au lieu de ne rien faire", async () => {
    const { user } = poser();
    await ouvrirListe(user);
    await user.click(micro());
    await waitFor(() => expect(instances).toHaveLength(1));
    instances[0].echouer("not-allowed");
    await waitFor(() => expect(screen.getByText(/micro est bloqué/i)).toBeTruthy());
  });

  it("le dit quand il n'a pas compris, sans rien choisir à la place", async () => {
    const { user, onSelect } = poser();
    await ouvrirListe(user);
    await user.click(micro());
    await waitFor(() => expect(instances).toHaveLength(1));
    instances[0].dire("telephone portable samsung");
    await waitFor(() => expect(screen.getByText(/pas trouvé/i)).toBeTruthy());
    /* On ne vide pas l'écran : la liste entière reste là, utilisable à la
       main. Un écran vide ferait croire que le stock a disparu. Ce qui
       compte, c'est qu'aucun article n'ait été choisi à sa place. */
    expect(noms()).toHaveLength(3);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("relâche le micro quand l'écran se ferme", async () => {
    /* Un micro resté ouvert, le téléphone dans la poche, c'est de la
       batterie et une petite lumière rouge que personne ne s'explique. */
    const onSelect = vi.fn();
    const { unmount } = render(<ProduitSelect produits={PRODUITS} value="" onSelect={onSelect} />);
    const user = userEvent.setup();
    await user.click(screen.getByLabelText(/Dire le nom de l'article/i));
    await waitFor(() => expect(instances).toHaveLength(1));
    expect(instances[0].arrete).toBe(false);
    unmount();
    expect(instances[0].arrete).toBe(true);
  });
});
