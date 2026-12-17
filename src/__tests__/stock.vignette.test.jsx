/* La vignette (photo_min) : l'image légère qui rend une grille de vente
   transportable sur un téléphone en réseau faible.

   Ce qui est vérifié ici n'est pas qu'elle existe, mais qu'elle ne se perd
   pas — un commerçant qui sauvegarde son produit ne doit jamais y perdre
   l'image qu'il avait, ni se retrouver bloqué si la base n'a pas encore
   reçu la migration 60. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

let envoye = null;            // dernière charge utile reçue par update()
let erreurUpdate = null;      // erreur simulée au premier appel
let appelsUpdate = 0;
let lignesChargees = [];      // ce que renvoie le select des photos
let erreurSelect = null;

vi.mock("../supabase", () => {
  const resultatSelect = () => erreurSelect && appelsSelect === 0
    ? { data: null, error: erreurSelect }
    : { data: lignesChargees, error: null };
  let appelsSelect = 0;
  const faire = (table) => {
    const etat = { mode: null };
    const b = {
      select(cols) { etat.mode = "select"; etat.cols = cols; return b; },
      eq() { return b; }, in() { return b; }, order() { return b; },
      single() { return Promise.resolve({ data: null, error: null }); },
      not() { return b; },
      update(charge) {
        etat.mode = "update"; appelsUpdate += 1; envoye = charge;
        /* Fidèle à PostgREST : l'erreur ne disparaît que lorsque la colonne
           absente a réellement quitté l'envoi. Un simulacre qui n'échoue
           qu'au premier appel laisserait passer un repli incomplet. */
        let e = null;
        if (erreurUpdate) {
          const m = /column produits\.(\w+)/.exec(erreurUpdate.message || "");
          const manquante = m && m[1];
          if (!manquante || manquante in charge) e = erreurUpdate;
        }
        return { eq: () => Promise.resolve({ data: null, error: e }) };
      },
      insert() { return { select: () => ({ single: () => Promise.resolve({ data: { id: 9 }, error: null }) }) }; },
      delete() { return { eq: () => Promise.resolve({ error: null }) }; },
      then(res) {
        const r = etat.cols && String(etat.cols).includes("photo_min") && erreurSelect
          ? { data: null, error: erreurSelect }
          : { data: lignesChargees, error: null };
        appelsSelect += 1;
        return Promise.resolve(r).then(res);
      },
    };
    void table; void resultatSelect;
    return b;
  };
  return { supabase: { from: faire } };
});

const compresser = vi.fn(async (f, max) => max ? "data:image/jpeg;base64,MINI" : "data:image/jpeg;base64,PHOTO");
const depuisUrl = vi.fn(async () => "data:image/jpeg;base64,RATTRAPEE");
vi.mock("../affiche", () => ({
  compresserPhoto: (f, max) => compresser(f, max),
  vignetteDepuisDataUrl: (d) => depuisUrl(d),
  partagerPubArticle: vi.fn(),
}));

import Stock from "../components/Stock";

const PRODUIT = { id: 1, nom: "Casque SONLINK", marque: "SONLINK", stock: 10, prix_vente: 5000, prix_achat: 3000, seuil_alerte: 2 };
const FICHIER = new File(["xx"], "moto.jpg", { type: "image/jpeg" });

const ouvrir = async (produit = PRODUIT) => {
  const onStatut = vi.fn();
  render(<Stock produits={[produit]} boutiqueId={1} boutique={{ id: 1, nom: "GANGUE.SERVICES" }}
    onRefresh={vi.fn()} fournisseurs={[]} onTransfer={null} voirPrixAchat peutModifier
    onAudit={vi.fn()} onStatut={onStatut} />);
  const user = userEvent.setup();
  await user.click(screen.getByLabelText("Modifier"));
  return { user, onStatut };
};
const sauvegarder = async (user) => {
  await user.click(screen.getByText("Sauvegarder"));
  await waitFor(() => expect(envoye).not.toBeNull());
};

beforeEach(() => {
  envoye = null; erreurUpdate = null; appelsUpdate = 0;
  lignesChargees = []; erreurSelect = null;
  compresser.mockClear(); depuisUrl.mockClear();
});

describe("La vignette ne se perd pas", () => {
  it("une photo qu'on vient de prendre part en base AVEC sa vignette", async () => {
    const { user } = await ouvrir();
    const champs = document.querySelectorAll('input[type="file"][accept="image/*"]');
    await user.upload(champs[0], FICHIER);
    await waitFor(() => expect(compresser).toHaveBeenCalledTimes(2));
    await sauvegarder(user);
    expect(envoye.photo).toContain("PHOTO");
    expect(envoye.photo_min).toContain("MINI");
  });

  it("un article photographié AVANT les vignettes en reçoit une en sauvegardant", async () => {
    lignesChargees = [{ id: 1, photo: "data:image/jpeg;base64,ANCIENNE" }];
    const { user } = await ouvrir();
    await waitFor(() => expect(screen.getByText("Sauvegarder")).toBeTruthy());
    await sauvegarder(user);
    expect(depuisUrl).toHaveBeenCalled();
    expect(envoye.photo_min).toContain("RATTRAPEE");
  });

  it("un article sans photo n'envoie pas de vignette orpheline", async () => {
    const { user } = await ouvrir();
    await sauvegarder(user);
    expect(envoye.photo).toBeNull();
    expect(envoye.photo_min).toBeNull();
  });

  it("si la vignette est illisible, le produit s'enregistre quand même", async () => {
    lignesChargees = [{ id: 1, photo: "data:image/jpeg;base64,ANCIENNE" }];
    depuisUrl.mockImplementation(async () => { throw new Error("canvas"); });
    const { user } = await ouvrir();
    await waitFor(() => expect(screen.getByText("Sauvegarder")).toBeTruthy());
    await sauvegarder(user);
    expect(envoye.photo).toContain("ANCIENNE");
    expect(envoye.photo_min).toBeNull();
  });

  it("base sans la migration 60 : LA PHOTO PART QUAND MÊME", async () => {
    /* Le piège que cette fonction a failli créer : déployer le code avant le
       SQL aurait fait perdre la photo elle-même, parce que l'ancien repli
       retirait tout d'un bloc. Ici on exige que seule la vignette tombe. */
    erreurUpdate = { message: "column produits.photo_min does not exist", code: "42703" };
    const { user } = await ouvrir();
    const champs = document.querySelectorAll('input[type="file"][accept="image/*"]');
    await user.upload(champs[0], FICHIER);
    await waitFor(() => expect(compresser).toHaveBeenCalledTimes(2));
    await user.click(screen.getByText("Sauvegarder"));
    await waitFor(() => expect(appelsUpdate).toBe(2));
    expect(envoye.photo_min).toBeUndefined();
    expect(envoye.photo).toContain("PHOTO");
    expect(envoye.nom).toBe("Casque SONLINK");
  });

  it("base sans la migration 60 : l'écran Stock montre quand même ses photos", async () => {
    /* Le select demande photo_min ; si la colonne n'existe pas, PostgREST
       rejette la requête entière. Sans second essai, un commerçant verrait
       toutes ses photos disparaître le jour du déploiement. */
    erreurSelect = { message: "column produits.photo_min does not exist", code: "42703" };
    lignesChargees = [{ id: 1, photo: "data:image/jpeg;base64,ANCIENNE" }];
    await ouvrir();
    await waitFor(() => {
      const img = [...document.querySelectorAll("img")].find(i => i.src.includes("ANCIENNE"));
      expect(img).toBeTruthy();
    });
  });

  it("base vraiment ancienne : on retombe sur le repli complet, sans blocage", async () => {
    erreurUpdate = { message: "column produits.photo does not exist", code: "42703" };
    const { user, onStatut } = await ouvrir();
    const champs = document.querySelectorAll('input[type="file"][accept="image/*"]');
    await user.upload(champs[0], FICHIER);
    await waitFor(() => expect(compresser).toHaveBeenCalledTimes(2));
    await user.click(screen.getByText("Sauvegarder"));
    await waitFor(() => expect(appelsUpdate).toBe(3));
    expect(envoye.photo).toBeUndefined();
    expect(envoye.photo_min).toBeUndefined();
    expect(envoye.nom).toBe("Casque SONLINK");
    await waitFor(() => expect(onStatut).toHaveBeenCalled());
  });
});
