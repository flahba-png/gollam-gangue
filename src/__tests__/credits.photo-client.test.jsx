/* Le visage du débiteur sur l'écran des crédits.

   C'est l'écran où l'argent fuit : trente à cinquante personnes qui doivent,
   et un commerçant qui lit mal ne peut pas retrouver seul laquelle. Un
   visage se reconnaît sans savoir lire.

   Ce fichier vérifie surtout l'inverse de ce qu'on espère : que l'écran
   reste entier quand il n'y a pas de photo, quand la colonne n'existe pas
   encore, et quand le réseau est coupé. Les dettes passent avant les
   images — c'est pour les dettes qu'on ouvre cet écran. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

// Ce que la table `clients` répond, pour ce test-ci.
let reponseClients = { data: [], error: null };
let selectsDemandes = [];

vi.mock("../supabase", () => ({
  supabase: {
    from: (table) => {
      const b = {
        select: (cols) => { if (table === "clients") selectsDemandes.push(cols); return b; },
        eq: () => b, ilike: () => b, order: () => b,
        insert: () => b, update: () => b, delete: () => b,
        then: (r) => Promise.resolve(
          table === "clients" ? reponseClients : { data: [{ id: "c1" }], error: null }
        ).then(r),
      };
      return b;
    },
  },
}));

import Credits from "../components/Credits";

const PHOTO = "data:image/jpeg;base64,VISAGE";
// Un numéro par personne : c'est lui qui fait foi pour regrouper, donc un
// numéro partagé ferait d'Amadou et de Fatou un seul contact.
const TELS = { Amadou: "2250700000001", Fatou: "2250700000002" };
const fiche = (id, client, reste) => ({
  id, client, client_phone: TELS[client] || "2250700000009", article: "1x Batterie",
  total: reste, avance: 0, reste_a_payer: reste, date: "08/12/2026",
});
const CREDITS = [fiche("c1", "Amadou", 25000), fiche("c2", "Fatou", 12000)];

const rendre = () => render(
  <Credits credits={CREDITS} kpi={{ dettes: 37000 }} boutiqueId="b1"
    onStatut={vi.fn()} onRefresh={() => {}} boutique={{ nom: "Boutique Test" }} />
);

/* Remonte depuis le nom jusqu'à l'ancêtre qui porte le visage.

   Les crédits sont regroupés par personne : le nom et l'avatar ne sont plus
   dans la même rangée, le nom vit dans un bloc avec « N crédit(s) ». On
   grimpe donc de quelques niveaux au lieu de supposer un parent direct —
   sinon ce test casse au premier remaniement d'affichage sans qu'aucune
   photo ait cessé de s'afficher. */
const imageDe = (nom) => {
  let n = [...document.querySelectorAll("div")].find(d => d.textContent?.trim() === nom);
  for (let i = 0; n && i < 4; i++) {
    const img = n.querySelector("img");
    if (img) return img;
    n = n.parentElement;
  }
  return null;
};

beforeEach(() => { reponseClients = { data: [], error: null }; selectsDemandes = []; });

describe("Crédits : reconnaître le débiteur à son visage", () => {
  it("affiche la photo du client quand elle existe", async () => {
    reponseClients = { data: [{ nom: "Amadou", photo_min: PHOTO }], error: null };
    rendre();
    await waitFor(() => expect(imageDe("Amadou")?.getAttribute("src")).toBe(PHOTO));
  });

  it("garde l'initiale pour celui qui n'a pas de photo", async () => {
    reponseClients = { data: [{ nom: "Amadou", photo_min: PHOTO }], error: null };
    rendre();
    await waitFor(() => expect(imageDe("Amadou")).toBeTruthy());
    expect(imageDe("Fatou")).toBeNull();
    expect(screen.getByText("F")).toBeTruthy();
  });

  it("retrouve le client même si la casse du nom diffère", async () => {
    reponseClients = { data: [{ nom: "  AMADOU ", photo_min: PHOTO }], error: null };
    rendre();
    await waitFor(() => expect(imageDe("Amadou")?.getAttribute("src")).toBe(PHOTO));
  });

  it("ne demande JAMAIS la photo pleine : seulement la vignette", async () => {
    reponseClients = { data: [{ nom: "Amadou", photo_min: PHOTO }], error: null };
    rendre();
    await waitFor(() => expect(selectsDemandes.length).toBeGreaterThan(0));
    selectsDemandes.forEach(cols => {
      expect(cols).toContain("photo_min");
      expect(cols.split(",").map(x => x.trim())).not.toContain("photo");
    });
  });

  it("affiche quand même les dettes si la colonne n'existe pas encore", async () => {
    reponseClients = { data: null, error: { message: 'column clients.photo_min does not exist' } };
    rendre();
    expect(screen.getByText("Amadou")).toBeTruthy();
    expect(screen.getByText("Fatou")).toBeTruthy();
    await waitFor(() => expect(imageDe("Amadou")).toBeNull());
  });

  it("affiche quand même les dettes hors ligne", async () => {
    reponseClients = { data: null, error: { message: "Failed to fetch" } };
    rendre();
    expect(screen.getByText("Amadou")).toBeTruthy();
    expect(imageDe("Amadou")).toBeNull();
  });
});
