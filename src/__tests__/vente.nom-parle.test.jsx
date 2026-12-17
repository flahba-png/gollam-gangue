/* Faire lire par le téléphone le nom déjà écrit.

   C'est le renversement de l'étiquette enregistrée. Au lieu de demander à
   quelqu'un d'enregistrer le nom de chaque article — ce que personne ne
   fera pour quatre cents références —, on fait lire le nom qui est déjà
   écrit. Tous les articles sont couverts d'un coup.

   Et sur Android la voix est installée sur l'appareil : cela fonctionne
   HORS RÉSEAU, à la différence de la reconnaissance vocale. C'est ce qui en
   fait le chemin principal et non un gadget.

   L'étiquette enregistrée ne disparaît pas pour autant : quand elle existe,
   elle passe devant, parce qu'une vraie voix prononce « CD110 » mieux qu'un
   moteur de synthèse. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ProduitSelect from "../components/ProduitSelect";

const PRODUITS = [
  { id: 1, nom: "CASQUE INTEGRAL", stock: 4, prix_vente: 25000 },
  { id: 2, nom: "PNEU AVANT 2.75", stock: 12, prix_vente: 18000 },
];
const IMG = { 1: "data:image/jpeg;base64,CASQUE", 2: "data:image/jpeg;base64,PNEU" };

// Fausse voix de synthèse : jsdom n'en a aucune.
let dits = [];
let annulations = 0;
const installerVoix = () => {
  dits = []; annulations = 0;
  window.speechSynthesis = {
    speak: (u) => dits.push(u),
    cancel: () => { annulations += 1; },
  };
  window.SpeechSynthesisUtterance = function (t) { this.text = t; this.lang = ""; this.rate = 1; };
};

const poser = (props = {}) => {
  const onSelect = vi.fn();
  render(<ProduitSelect produits={PRODUITS} value="" onSelect={onSelect} vignettes={IMG} {...props} />);
  return { onSelect, user: userEvent.setup() };
};
const ouvrirImages = async (user) => {
  await user.click(screen.getByPlaceholderText(/Rechercher/i));
  await waitFor(() => expect(screen.getByText("CASQUE INTEGRAL")).toBeTruthy());
  const bascule = screen.queryByText(/Voir les images/i);
  if (bascule) await user.click(bascule);
};

beforeEach(() => { installerVoix(); try { localStorage.clear(); } catch { /* vide */ } });
afterEach(() => { delete window.speechSynthesis; delete window.SpeechSynthesisUtterance; });

describe("Le téléphone dit le nom écrit", () => {
  it("met un haut-parleur sur TOUS les articles, pas seulement les étiquetés", async () => {
    const { user } = poser();
    await ouvrirImages(user);
    expect(screen.getByLabelText(/Écouter le nom de CASQUE INTEGRAL/i)).toBeTruthy();
    expect(screen.getByLabelText(/Écouter le nom de PNEU AVANT/i)).toBeTruthy();
  });

  it("prononce le nom de l'article en français", async () => {
    const { user } = poser();
    await ouvrirImages(user);
    await user.click(screen.getByLabelText(/Écouter le nom de CASQUE INTEGRAL/i));
    await waitFor(() => expect(dits).toHaveLength(1));
    expect(dits[0].lang).toBe("fr-FR");
    expect(dits[0].text).toMatch(/casque integral/i);
  });

  it("parle en minuscules : sinon les moteurs épellent les capitales", async () => {
    /* Les noms du catalogue sont presque tous en capitales. Plusieurs
       moteurs lisent alors « PATIN » comme « P-A-T-I-N ». */
    const { user } = poser();
    await ouvrirImages(user);
    await user.click(screen.getByLabelText(/Écouter le nom de CASQUE INTEGRAL/i));
    await waitFor(() => expect(dits).toHaveLength(1));
    expect(dits[0].text).toBe("casque integral");
  });

  it("coupe ce qui parlait déjà : deux noms à la fois ne s'entendent pas", async () => {
    const { user } = poser();
    await ouvrirImages(user);
    await user.click(screen.getByLabelText(/Écouter le nom de CASQUE INTEGRAL/i));
    await user.click(screen.getByLabelText(/Écouter le nom de PNEU AVANT/i));
    await waitFor(() => expect(dits).toHaveLength(2));
    expect(annulations).toBe(2);
  });

  it("écouter ne sélectionne toujours pas l'article", async () => {
    const { user, onSelect } = poser();
    await ouvrirImages(user);
    await user.click(screen.getByLabelText(/Écouter le nom de CASQUE INTEGRAL/i));
    await waitFor(() => expect(dits).toHaveLength(1));
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("l'étiquette enregistrée passe devant la voix de synthèse", async () => {
    // Une vraie voix prononce « CD110 » mieux qu'un moteur.
    const chargerVoix = vi.fn(async () => "data:audio/wav;base64,ETIQUETTE");
    const { user } = poser({ avecVoix: new Set([1]), chargerVoix });
    await ouvrirImages(user);
    await user.click(screen.getByLabelText(/Écouter le nom de CASQUE INTEGRAL/i));
    await waitFor(() => expect(chargerVoix).toHaveBeenCalledWith(1));
    expect(dits).toHaveLength(0); // on n'a PAS lu le texte
  });

  it("mais l'article sans étiquette se fait quand même dire son nom", async () => {
    const chargerVoix = vi.fn(async () => "data:audio/wav;base64,ETIQUETTE");
    const { user } = poser({ avecVoix: new Set([1]), chargerVoix });
    await ouvrirImages(user);
    await user.click(screen.getByLabelText(/Écouter le nom de PNEU AVANT/i));
    await waitFor(() => expect(dits).toHaveLength(1));
    expect(dits[0].text).toMatch(/pneu avant/i);
    expect(chargerVoix).not.toHaveBeenCalled();
  });

  it("ne reste pas muet si l'étiquette annoncée est introuvable", async () => {
    /* Réseau tombé, ligne effacée : l'étiquette ne vient pas. Se taire
       laisserait le commerçant sans réponse alors qu'on sait lire le nom. */
    const chargerVoix = vi.fn(async () => "");
    const { user } = poser({ avecVoix: new Set([1]), chargerVoix });
    await ouvrirImages(user);
    await user.click(screen.getByLabelText(/Écouter le nom de CASQUE INTEGRAL/i));
    await waitFor(() => expect(dits).toHaveLength(1));
    expect(dits[0].text).toMatch(/casque integral/i);
  });

  it("se fait dire son nom depuis la LISTE aussi, pas que depuis la grille", async () => {
    /* C'est le seul recours pour un article sans photo — et c'est exactement
       la situation après une recherche vocale, où la liste ne contient plus
       qu'un ou deux noms au lieu de quarante. */
    const onSelect = vi.fn();
    render(<ProduitSelect produits={PRODUITS} value="" onSelect={onSelect} />); // AUCUNE vignette
    const user = userEvent.setup();
    await user.click(screen.getByPlaceholderText(/Rechercher/i));
    await waitFor(() => expect(screen.getByText("CASQUE INTEGRAL")).toBeTruthy());
    // Aucune grille possible : on est bien dans la liste.
    expect(document.querySelector('[style*="grid-template-columns: 1fr 1fr"]')).toBeNull();
    await user.click(screen.getByLabelText(/Écouter le nom de CASQUE INTEGRAL/i));
    await waitFor(() => expect(dits).toHaveLength(1));
    expect(dits[0].text).toMatch(/casque integral/i);
  });

  it("et écouter depuis la liste ne sélectionne pas l'article", async () => {
    const onSelect = vi.fn();
    render(<ProduitSelect produits={PRODUITS} value="" onSelect={onSelect} />);
    const user = userEvent.setup();
    await user.click(screen.getByPlaceholderText(/Rechercher/i));
    await waitFor(() => expect(screen.getByText("CASQUE INTEGRAL")).toBeTruthy());
    await user.click(screen.getByLabelText(/Écouter le nom de CASQUE INTEGRAL/i));
    await waitFor(() => expect(dits).toHaveLength(1));
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("ne reste pas muet non plus si aller chercher l'étiquette échoue", async () => {
    const chargerVoix = vi.fn(async () => { throw new Error("réseau coupé"); });
    const { user } = poser({ avecVoix: new Set([1]), chargerVoix });
    await ouvrirImages(user);
    await user.click(screen.getByLabelText(/Écouter le nom de CASQUE INTEGRAL/i));
    await waitFor(() => expect(dits).toHaveLength(1));
  });
});
