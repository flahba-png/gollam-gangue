/* ========================================================================
   LES ANCIENNES PHOTOS REDEVIENNENT VISIBLES EN VENTE

   Un article porte deux images : la photo pleine et une miniature légère.
   L'écran de vente ne charge QUE la miniature, pour ne pas écrouler un
   téléphone en données mobiles. Donc un article photographié AVANT
   l'arrivée des miniatures sort sans image en vente, alors qu'il a bien sa
   photo — et il s'affiche quand même dans Stock, ce qui rend le défaut
   invisible à qui ne regarde que cet écran. Signalé par le patron le
   19 déc. 2026 : « les anciennes photos là ne sont pas là par hasard ».

   Réparer à la main ne valait que pour lui : chacun des commerçants a ses
   propres anciens articles et personne ne peut aller les corriger chez eux.
   Stock a déjà la photo pleine en mémoire, il fabrique donc la miniature
   sur place et l'enregistre. Ces tests tiennent les trois promesses :
   ça répare, ça ne touche à rien d'autre, et ça ne boucle pas.
   ======================================================================== */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

/* Base pilotée : on note chaque écriture pour pouvoir l'inspecter. */
const lignes = [];
const ecritures = [];
vi.mock("../supabase", () => {
  const faireBuilder = (table) => {
    const etat = { table, maj: null, filtres: [] };
    const builder = new Proxy({}, {
      get(_, prop) {
        if (prop === "then") {
          return (resoudre) => {
            if (etat.maj) ecritures.push({ table: etat.table, maj: etat.maj, filtres: etat.filtres });
            const data = etat.maj ? [] : lignes;
            return Promise.resolve({ data, error: null }).then(resoudre);
          };
        }
        return (...args) => {
          if (prop === "update") etat.maj = args[0];
          else etat.filtres.push([prop, ...args]);
          return builder;
        };
      },
    });
    return builder;
  };
  return { supabase: { from: (table) => faireBuilder(table) } };
});

const vignetter = vi.fn(async () => "data:image/jpeg;base64,MINIFAITE");
vi.mock("../affiche", () => ({
  compresserPhoto: vi.fn(async () => "data:image/jpeg;base64,PHOTO"),
  vignetteDepuisDataUrl: (d, max, q) => vignetter(d, max, q),
  partagerPubArticle: vi.fn(),
}));

import Stock from "../components/Stock";

const produits = [
  { id: 1, nom: "Casque SONLINK", marque: "SONLINK", stock: 10, prix_vente: 5000, prix_achat: 3000, seuil_alerte: 2 },
  { id: 2, nom: "Batterie 12V", marque: "YUXING", stock: 4, prix_vente: 18000, prix_achat: 14000, seuil_alerte: 2 },
];

const poser = () => render(
  <Stock produits={produits} boutiqueId={1} boutique={{ id: 1, nom: "GANGUE.SERVICES" }}
    onRefresh={vi.fn()} fournisseurs={[]} onTransfer={null} voirPrixAchat peutModifier
    onAudit={vi.fn()} onStatut={vi.fn()} />);

beforeEach(() => {
  lignes.length = 0; ecritures.length = 0;
  vignetter.mockClear();
  vignetter.mockImplementation(async () => "data:image/jpeg;base64,MINIFAITE");
});

const majVignettes = () => ecritures.filter(e => e.maj && "photo_min" in e.maj);

describe("Réparation automatique des miniatures manquantes", () => {
  it("fabrique et enregistre la miniature d'un article qui n'en a pas", async () => {
    lignes.push({ id: 1, photo: "data:image/jpeg;base64,ANCIENNE", photo_min: null });
    poser();
    await waitFor(() => expect(majVignettes().length).toBe(1));
    expect(vignetter).toHaveBeenCalledWith("data:image/jpeg;base64,ANCIENNE", expect.any(Number), expect.any(Number));
    expect(majVignettes()[0].maj).toEqual({ photo_min: "data:image/jpeg;base64,MINIFAITE" });
  });

  it("n'écrit RIEN d'autre que la miniature — la photo d'origine est intouchable", async () => {
    lignes.push({ id: 1, photo: "data:image/jpeg;base64,ANCIENNE", photo_min: null });
    poser();
    await waitFor(() => expect(majVignettes().length).toBe(1));
    /* Une seule colonne dans l'écriture. Si quelqu'un ajoute `photo` ici un
       jour, il réécrirait la photo pleine de 13 commerçants depuis une
       copie passée par le navigateur. */
    expect(Object.keys(majVignettes()[0].maj)).toEqual(["photo_min"]);
  });

  it("ne touche pas aux articles qui ont déjà leur miniature", async () => {
    lignes.push({ id: 1, photo: "data:image/jpeg;base64,ANCIENNE", photo_min: "data:image/jpeg;base64,DEJALA" });
    poser();
    await screen.findByText(/Casque SONLINK/);
    await new Promise(r => setTimeout(r, 250));
    expect(majVignettes().length).toBe(0);
    expect(vignetter).not.toHaveBeenCalled();
  });

  it("ne touche pas aux articles sans photo du tout", async () => {
    lignes.push({ id: 2, photo: null, photo_min: null });
    poser();
    await screen.findByText(/Batterie 12V/);
    await new Promise(r => setTimeout(r, 250));
    expect(majVignettes().length).toBe(0);
  });

  it("protège l'écriture par une condition : la colonne doit encore être vide", async () => {
    /* Deux téléphones peuvent ouvrir Stock en même temps. Sans ce `is`, le
       second écraserait la miniature que le premier vient d'écrire. */
    lignes.push({ id: 1, photo: "data:image/jpeg;base64,ANCIENNE", photo_min: null });
    poser();
    await waitFor(() => expect(majVignettes().length).toBe(1));
    const noms = majVignettes()[0].filtres.map(f => f[0]);
    expect(noms).toContain("is");
    expect(majVignettes()[0].filtres).toContainEqual(["is", "photo_min", null]);
  });

  it("ne reprend pas sans fin le même article", async () => {
    /* Le défaut qui guette : l'effet repasse à chaque changement, et un
       article dont l'écriture a échoué serait retenté en boucle, chauffant
       le téléphone pendant que le commerçant travaille. */
    lignes.push({ id: 1, photo: "data:image/jpeg;base64,ANCIENNE", photo_min: null });
    const { rerender } = render(
      <Stock produits={produits} boutiqueId={1} boutique={{ id: 1, nom: "GANGUE.SERVICES" }}
        onRefresh={vi.fn()} fournisseurs={[]} onTransfer={null} voirPrixAchat peutModifier
        onAudit={vi.fn()} onStatut={vi.fn()} />);
    await waitFor(() => expect(majVignettes().length).toBe(1));
    rerender(
      <Stock produits={[...produits, { id: 3, nom: "Bougie", stock: 1, prix_vente: 500, prix_achat: 300 }]}
        boutiqueId={1} boutique={{ id: 1, nom: "GANGUE.SERVICES" }}
        onRefresh={vi.fn()} fournisseurs={[]} onTransfer={null} voirPrixAchat peutModifier
        onAudit={vi.fn()} onStatut={vi.fn()} />);
    await new Promise(r => setTimeout(r, 300));
    expect(majVignettes().length).toBe(1);
  });

  it("une photo illisible n'arrête pas les suivantes", async () => {
    lignes.push({ id: 1, photo: "data:image/jpeg;base64,CASSEE", photo_min: null });
    lignes.push({ id: 2, photo: "data:image/jpeg;base64,BONNE", photo_min: null });
    vignetter.mockImplementation(async (d) => {
      if (d.includes("CASSEE")) throw new Error("canvas vide");
      return "data:image/jpeg;base64,MINIFAITE";
    });
    poser();
    await waitFor(() => expect(majVignettes().length).toBe(1));
    expect(majVignettes()[0].filtres).toContainEqual(["eq", "id", 2]);
  });
});
