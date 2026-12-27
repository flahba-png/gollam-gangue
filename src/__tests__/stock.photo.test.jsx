import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("../supabase", () => {
  const vide = { data: [], error: null };
  const builder = new Proxy({}, {
    get(_, prop) {
      if (prop === "then") return (resoudre) => Promise.resolve(vide).then(resoudre);
      return () => builder;
    },
  });
  return { supabase: { from: () => builder } };
});

// La compression d'image touche au canvas, absent de l'environnement de
// test : on la remplace par une fonction pilotable.
const compresser = vi.fn(async () => "data:image/jpeg;base64,PHOTO");
const vignetter = vi.fn(async () => "data:image/jpeg;base64,MINI");
vi.mock("../affiche", () => ({
  compresserPhoto: (f, max) => compresser(f, max),
  vignetteDepuisDataUrl: (d) => vignetter(d),
  partagerPubArticle: vi.fn(),
}));

import Stock from "../components/Stock";

const produits = [
  { id: 1, nom: "Casque SONLINK", marque: "SONLINK", stock: 10, prix_vente: 5000, prix_achat: 3000, seuil_alerte: 2 },
];

const ouvrirEdition = async (extra = {}) => {
  const onStatut = vi.fn();
  render(<Stock produits={produits} boutiqueId={1} boutique={{ id: 1, nom: "GANGUE.SERVICES" }}
    onRefresh={vi.fn()} fournisseurs={[]} onTransfer={null} voirPrixAchat peutModifier
    onAudit={vi.fn()} onStatut={onStatut} {...extra} />);
  const user = userEvent.setup();
  await user.click(screen.getByLabelText("Modifier"));
  return { user, onStatut };
};

const FICHIER = new File(["xx"], "moto.jpg", { type: "image/jpeg" });

beforeEach(() => {
  compresser.mockClear(); vignetter.mockClear();
  compresser.mockImplementation(async () => "data:image/jpeg;base64,PHOTO");
  vignetter.mockImplementation(async () => "data:image/jpeg;base64,MINI");
});

describe("Photo de l'article : atteindre l'appareil photo", () => {
  it("offre l'appareil photo ET la galerie, pas un seul bouton", async () => {
    await ouvrirEdition();
    expect(screen.getByRole("button", { name: /Appareil photo/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Galerie/i })).toBeInTheDocument();
  });

  it("la prise de vue ne passe plus par le téléphone", async () => {
    /* ON A CHANGÉ D'AVIS LE 27 DÉCEMBRE 2026, et ce test dit pourquoi.

       Le 14 décembre, `capture="environment"` avait réglé un vrai
       problème : sur plusieurs marques, le téléphone ouvrait la galerie
       sans jamais proposer la caméra.

       Mais `capture` ne prend pas de photo : il lance l'APPLICATION
       appareil photo d'Android. Gollam passe à l'arrière-plan, Android
       le tue pour récupérer la mémoire, et la PWA redémarre à vide.
       Signalé par un client : « ça rouvre l'application et puis ça
       prend pas. »

       Il ne reste donc qu'UN champ de fichier — celui de la galerie,
       qui n'a jamais posé de problème. La caméra, elle, vit dans
       l'application. */
    await ouvrirEdition();
    const champs = document.querySelectorAll('input[type="file"][accept="image/*"]');
    expect(champs.length).toBe(1);
    expect([...champs].some(c => c.hasAttribute("capture"))).toBe(false);
  });

  it("le bouton « Appareil photo » n'ouvre AUCUN champ de fichier", async () => {
    /* C'est tout l'enjeu : s'il rouvrait un champ de fichier, on
       repasserait la main au téléphone et le bug reviendrait. */
    const clics = [];
    const vrai = HTMLInputElement.prototype.click;
    HTMLInputElement.prototype.click = function () { clics.push(this); };
    try {
      const { user } = await ouvrirEdition();
      await user.click(screen.getByRole("button", { name: /Appareil photo/i }));
      expect(clics).toHaveLength(0);
    } finally { HTMLInputElement.prototype.click = vrai; }
  });

  it("le bouton « Galerie » ouvre le champ sans caméra", async () => {
    const clics = [];
    const vrai = HTMLInputElement.prototype.click;
    HTMLInputElement.prototype.click = function () { clics.push(this); };
    try {
      const { user } = await ouvrirEdition();
      await user.click(screen.getByRole("button", { name: /Galerie/i }));
      expect(clics).toHaveLength(1);
      expect(clics[0].hasAttribute("capture")).toBe(false);
    } finally { HTMLInputElement.prototype.click = vrai; }
  });

  it("une photo choisie est compressée puis affichée", async () => {
    const { user } = await ouvrirEdition();
    const champs = document.querySelectorAll('input[type="file"][accept="image/*"]');
    await user.upload(champs[0], FICHIER);
    await waitFor(() => expect(compresser).toHaveBeenCalledWith(FICHIER, undefined));
    await waitFor(() => {
      const img = [...document.querySelectorAll("img")].find(i => i.src.includes("base64,PHOTO"));
      expect(img).toBeTruthy();
    });
  });

  it("la galerie passe par le même traitement", async () => {
    const { user } = await ouvrirEdition();
    const champs = document.querySelectorAll('input[type="file"][accept="image/*"]');
    await user.upload(champs[0], FICHIER);
    await waitFor(() => expect(compresser).toHaveBeenCalledWith(FICHIER, undefined));
  });

  it("dit ce qu'il faut faire quand la photo est illisible, au lieu de rester muet", async () => {
    compresser.mockImplementation(async () => { throw new Error("canvas"); });
    const { user, onStatut } = await ouvrirEdition();
    const champs = document.querySelectorAll('input[type="file"][accept="image/*"]');
    await user.upload(champs[0], FICHIER);
    await waitFor(() => expect(onStatut).toHaveBeenCalled());
    expect(onStatut.mock.calls[0][0]).toMatch(/galerie/i);
  });

  it("vide le champ après coup, pour qu'on puisse reprendre la même photo", async () => {
    const { user } = await ouvrirEdition();
    const champs = document.querySelectorAll('input[type="file"][accept="image/*"]');
    await user.upload(champs[0], FICHIER);
    // Deux compressions pour une seule prise : la photo pleine et sa vignette.
    await waitFor(() => expect(compresser).toHaveBeenCalledTimes(2));
    expect(champs[0].value).toBe("");
  });

  it("fabrique AUSSI une vignette, beaucoup plus petite, depuis le même fichier", async () => {
    const { user } = await ouvrirEdition();
    const champs = document.querySelectorAll('input[type="file"][accept="image/*"]');
    await user.upload(champs[0], FICHIER);
    await waitFor(() => expect(compresser).toHaveBeenCalledTimes(2));
    const tailles = compresser.mock.calls.map(c => c[1]);
    // Une sans taille imposée (la photo pleine, 900px par défaut) et une
    // réduite : c'est la vignette qui rend la grille de vente transportable.
    expect(tailles).toContain(undefined);
    const mini = tailles.find(t => typeof t === "number");
    /* La borne dit « BIEN PLUS PETITE QUE LA PHOTO D'ORIGINE » (900 px), pas
       un chiffre précis. Elle valait 200 ; la vignette est passée à 320 le
       18 déc. 2026 pour rester nette quand on l'agrandit, puisqu'un écran
       ordinaire demande deux vrais pixels pour chaque pixel affiché.

       On garde une borne, parce que ce qu'elle protège tient toujours : un
       catalogue entier doit pouvoir se synchroniser sur un réseau faible.
       Si quelqu'un remonte la vignette vers la pleine taille, ce test doit
       encore sauter. */
    expect(mini).toBeLessThanOrEqual(400);
    expect(mini).toBeGreaterThan(0);
  });
});
