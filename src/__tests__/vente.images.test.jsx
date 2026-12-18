/* La vente en images : une grille de photos au lieu d'une liste de noms.

   L'enjeu n'est pas décoratif. Un commerçant qui lit mal ne peut pas se
   servir d'une liste de quarante noms ; il reconnaît une image en un coup
   d'œil. Ce fichier vérifie surtout que le chemin texte, celui dont treize
   commerçants se servent aujourd'hui, n'est jamais remplacé — seulement
   doublé. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import ProduitSelect from "../components/ProduitSelect";

const PRODUITS = [
  { id: 1, nom: "Casque intégral", stock: 4, prix_vente: 25000 },
  { id: 2, nom: "Pneu avant 2.75", stock: 12, prix_vente: 18000 },
  { id: 3, nom: "Bidon huile 1L", stock: 0, prix_vente: 3500 },
];
const IMG = { 1: "data:image/jpeg;base64,CASQUE", 2: "data:image/jpeg;base64,PNEU" };

const poser = (props = {}) => {
  const onSelect = vi.fn();
  render(<ProduitSelect produits={PRODUITS} value="" onSelect={onSelect} {...props} />);
  return { onSelect, user: userEvent.setup() };
};
const ouvrirListe = async (user) => {
  await user.click(screen.getByPlaceholderText(/Rechercher/i));
  await waitFor(() => expect(screen.getByText("Casque intégral")).toBeTruthy());
};

beforeEach(() => { try { localStorage.clear(); } catch { /* vide */ } });

describe("Vente en images", () => {
  it("sans aucune photo, rien ne change : pas de bouton, pas de case vide", async () => {
    const { user } = poser();
    await ouvrirListe(user);
    expect(screen.queryByText(/Voir les images/i)).toBeNull();
    expect(document.querySelectorAll("img").length).toBe(0);
  });

  it("dès qu'il y a des photos, chaque ligne porte sa vignette", async () => {
    const { user } = poser({ vignettes: IMG });
    await ouvrirListe(user);
    const srcs = [...document.querySelectorAll("img")].map(i => i.src);
    expect(srcs.some(s => s.includes("CASQUE"))).toBe(true);
    expect(srcs.some(s => s.includes("PNEU"))).toBe(true);
  });

  it("le bouton bascule en grille, et la grille reste cliquable", async () => {
    const { user, onSelect } = poser({ vignettes: IMG });
    await ouvrirListe(user);
    await user.click(screen.getByText(/Voir les images/i));
    await waitFor(() => expect(screen.getByText(/Voir la liste/i)).toBeTruthy());
    await user.click(screen.getByText("Casque intégral"));
    await waitFor(() => expect(onSelect).toHaveBeenCalled());
    expect(onSelect.mock.calls[0][0].nom).toBe("Casque intégral");
  });

  it("le choix du mode est gardé d'une vente à l'autre", async () => {
    const { user } = poser({ vignettes: IMG });
    await ouvrirListe(user);
    await user.click(screen.getByText(/Voir les images/i));
    await waitFor(() => expect(localStorage.getItem("gangue_vente_images")).toBe("1"));
  });

  it("en images, un article en rupture le dit encore", async () => {
    const { user } = poser({ vignettes: { ...IMG, 3: "data:image/jpeg;base64,HUILE" } });
    await ouvrirListe(user);
    await user.click(screen.getByText(/Voir les images/i));
    await waitFor(() => expect(screen.getByText("rupture")).toBeTruthy());
  });

  it("un article sans photo reste atteignable en mode images", async () => {
    const { user, onSelect } = poser({ vignettes: IMG });
    await ouvrirListe(user);
    await user.click(screen.getByText(/Voir les images/i));
    await user.click(screen.getByText("Bidon huile 1L"));
    await waitFor(() => expect(onSelect).toHaveBeenCalled());
  });

  it("la recherche écrite continue de fonctionner en mode images", async () => {
    const { user } = poser({ vignettes: IMG });
    const champ = screen.getByPlaceholderText(/Rechercher/i);
    await user.click(champ);
    await user.click(await screen.findByText(/Voir les images/i));
    await user.type(champ, "pneu");
    await waitFor(() => expect(screen.queryByText("Casque intégral")).toBeNull());
    expect(screen.getByText("Pneu avant 2.75")).toBeTruthy();
  });
});

describe("Écouter le nom de l'article", () => {
  const AVEC = new Set([1]);

  it("sans voix de synthèse, le haut-parleur n'est que sur les articles étiquetés", async () => {
    const { user } = poser({ vignettes: IMG, avecVoix: AVEC, chargerVoix: vi.fn() });
    await ouvrirListe(user);
    await user.click(screen.getByText(/Voir les images/i));
    expect(screen.getByLabelText(/Écouter le nom de Casque intégral/i)).toBeTruthy();
    expect(screen.queryByLabelText(/Écouter le nom de Pneu/i)).toBeNull();
  });

  it("le son n'est chargé qu'au moment où on le touche, jamais avant", async () => {
    const chargerVoix = vi.fn(async () => "data:audio/wav;base64,AAA");
    const { user } = poser({ vignettes: IMG, avecVoix: AVEC, chargerVoix });
    await ouvrirListe(user);
    await user.click(screen.getByText(/Voir les images/i));
    expect(chargerVoix).not.toHaveBeenCalled();
    await user.click(screen.getByLabelText(/Écouter le nom de Casque/i));
    await waitFor(() => expect(chargerVoix).toHaveBeenCalledWith(1));
  });

  it("écouter ne choisit pas l'article : on peut écouter avant de se décider", async () => {
    const chargerVoix = vi.fn(async () => "data:audio/wav;base64,AAA");
    const { user, onSelect } = poser({ vignettes: IMG, avecVoix: AVEC, chargerVoix });
    await ouvrirListe(user);
    await user.click(screen.getByText(/Voir les images/i));
    await user.click(screen.getByLabelText(/Écouter le nom de Casque/i));
    await waitFor(() => expect(chargerVoix).toHaveBeenCalled());
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("une étiquette déjà écoutée n'est pas retéléchargée", async () => {
    const chargerVoix = vi.fn(async () => "data:audio/wav;base64,AAA");
    const { user } = poser({ vignettes: IMG, avecVoix: AVEC, chargerVoix });
    await ouvrirListe(user);
    await user.click(screen.getByText(/Voir les images/i));
    await user.click(screen.getByLabelText(/Écouter le nom de Casque/i));
    await waitFor(() => expect(chargerVoix).toHaveBeenCalledTimes(1));
    await user.click(screen.getByLabelText(/Écouter le nom de Casque/i));
    await waitFor(() => expect(chargerVoix).toHaveBeenCalledTimes(1));
  });

  it("sans migration 61 ni synthèse, aucun haut-parleur et aucun appel", async () => {
    const chargerVoix = vi.fn();
    const { user } = poser({ vignettes: IMG, avecVoix: new Set(), chargerVoix });
    await ouvrirListe(user);
    await user.click(screen.getByText(/Voir les images/i));
    expect(screen.queryByLabelText(/Écouter le nom/i)).toBeNull();
    expect(chargerVoix).not.toHaveBeenCalled();
  });
});

/* LE MODE IMAGES EXISTE POUR CEUX QUI LISENT MAL. ENCORE FAUT-IL VOIR.

   Mesuré à l'écran le 18 décembre 2026 : la fenêtre était bloquée à 240 px
   alors que son contenu en faisait 648. Sur six articles, le commerçant en
   voyait DEUX, et devait faire défiler une petite boîte pendant que les
   trois quarts de l'écran en dessous restaient vides. Pour quelqu'un qui
   cherche par l'image justement parce qu'il déchiffre mal un nom, c'était
   l'inverse du but.

   Et le PRIX ne figurait nulle part dans le choix d'un article — c'est
   pourtant ce qu'il faut voir au moment de vendre. */
describe("le mode images montre assez d'articles, et leur prix", () => {
  const src = () => readFileSync("src/components/ProduitSelect.jsx", "utf8");

  it("la fenêtre s'agrandit en mode images, et PAS en mode liste", () => {
    /* La liste garde 240 px : on y tape pour filtrer, on ne la parcourt
       pas. L'agrandir pousserait le reste de l'écran de vente trop bas. */
    expect(src()).toMatch(/maxHeight: enImages \? 420 : 240/);
  });

  it("trois articles par rangée au lieu de deux", () => {
    expect(src()).toMatch(/gridTemplateColumns: "1fr 1fr 1fr"/);
  });

  it("LE PRIX EST AFFICHÉ sur chaque article", () => {
    expect(src()).toMatch(/fmt\(g\.prix_vente \|\| 0\)/);
  });

  it("et le nom tient sur deux lignes au lieu d'être coupé", () => {
    /* Coupé sur une ligne, « Chaîne de transmission » et « Chaîne de
       distribution » s'affichaient pareil. */
    const s = src();
    expect(s).toMatch(/WebkitLineClamp: 2/);
    expect(s).not.toMatch(/textOverflow: "ellipsis", whiteSpace: "nowrap" \}\}>\{g\.nom\}/);
  });

  it("le stock en rupture reste signalé en rouge", () => {
    // Le garde du changement : on n'a pas perdu l'alerte en ajoutant le prix.
    expect(src()).toMatch(/rupture \? C\.red : C\.muted/);
    expect(src()).toMatch(/\{rupture \? "rupture" : `stock \$\{g\.stockTotal\}`\}/);
  });
});
