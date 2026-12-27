/* La photo du client : elle s'ajoute, elle ne coûte rien au reste.

   Le vrai danger de ce changement n'est pas la photo, c'est ce qu'elle
   pourrait entraîner avec elle. Les écritures de la fiche client avalent
   déjà les erreurs « colonne absente » sans rien dire. Si la photo partait
   dans le même paquet que le nom et le numéro, une base sans la migration
   62 ferait échouer tout le paquet en silence : le patron corrigerait un
   numéro, l'application dirait « Client mis à jour », et rien ne serait
   enregistré. C'est cette régression-là que ce fichier garde. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

let envois = [];          // { table, charge }
let colonneAbsente = null; // ex. "photo_min" : la base ne la connaît pas
let clientsEnBase = [];
let selectsClients = [];   // colonnes demandées à la table `clients`

vi.mock("../supabase", () => {
  const faire = (table) => {
    const etat = {};
    const resultat = () => {
      if (table === "clients" && String(etat.cols || "").includes("photo_min") && colonneAbsente) {
        return { data: null, error: { message: `column clients.${colonneAbsente} does not exist` } };
      }
      return { data: table === "clients" ? clientsEnBase : [], error: null };
    };
    const b = {
      select(cols) { etat.cols = cols; if (table === "clients") selectsClients.push(String(cols)); return b; },
      eq() { return b; }, ilike() { return b; }, in() { return b; },
      order() { return b; }, not() { return b; },
      single() { return Promise.resolve({ data: null, error: null }); },
      update(charge) {
        envois.push({ table, charge });
        // Fidèle à PostgREST : l'erreur persiste tant que la colonne absente
        // est encore dans l'envoi. Elle ne disparaît qu'une fois retirée.
        const e = colonneAbsente && colonneAbsente in charge
          ? { message: `column ${table}.${colonneAbsente} does not exist` } : null;
        // Le vrai client enchaîne .eq().ilike() : le simulacre doit pouvoir
        // en faire autant, sinon il casse pour une raison qui n'a rien à
        // voir avec ce qu'on teste.
        const fin = { error: e, data: null };
        const chaine = { eq: () => chaine, ilike: () => chaine, then: (r) => Promise.resolve(fin).then(r) };
        return chaine;
      },
      insert(charge) {
        envois.push({ table, charge });
        const e = colonneAbsente && colonneAbsente in charge
          ? { message: `column ${table}.${colonneAbsente} does not exist` } : null;
        return Promise.resolve({ data: null, error: e });
      },
      delete() { return { eq: () => Promise.resolve({ error: null }) }; },
      then(res) { return Promise.resolve(resultat()).then(res); },
    };
    return b;
  };
  return { supabase: { from: faire } };
});

const compresser = vi.fn(async (f, max) => (max ? "data:image/jpeg;base64,MINI" : "data:image/jpeg;base64,PLEINE"));
vi.mock("../affiche", () => ({ compresserPhoto: (...a) => compresser(...a) }));

import SuiviClient from "../components/SuiviClient";

const CREDIT = {
  id: "c1", client: "Amadou", client_phone: "2250700000001", article: "1x Batterie",
  total: 25000, avance: 0, reste_a_payer: 25000, date: "08/12/2026", created_at: "2026-12-08T10:00:00Z",
};

const poser = () => {
  const onStatut = vi.fn();
  render(<SuiviClient credits={[CREDIT]} historique={[]} boutiqueId="b1"
    boutique={{ nom: "Boutique Test" }} boutiqueActive={{ id: "b1" }}
    monNom="Patron" onStatut={onStatut} onRefresh={() => {}}
    /* Depuis le 23 déc. 2026, modifier un client demande la permission
       `clients_modifier` — renommer un client réécrit son nom dans tout
       le carnet de crédits. Ces tests-ci portent sur la PHOTO, pas sur
       le droit d'y toucher : on monte donc l'écran avec la permission,
       comme le patron l'a. Le droit lui-même est éprouvé dans
       permissions.cablage.test.js. */
    peutModifierClient={true} />);
  return { onStatut, user: userEvent.setup() };
};

const ouvrirFiche = async (user) => {
  await waitFor(() => expect(screen.getByText("Amadou")).toBeTruthy());
  await user.click(screen.getByText("Amadou"));
  await user.click(await screen.findByTitle(/Modifier le nom/i));
};
/* On passe par la GALERIE, et c'est désormais le seul champ de fichier.

   Le champ « appareil photo » a disparu le 27 décembre 2026 : il portait
   `capture="environment"`, qui lance l'application appareil photo
   d'Android. Gollam passait à l'arrière-plan, Android le tuait pour
   récupérer la mémoire, et la photo n'avait nulle part où revenir. La
   caméra vit maintenant DANS l'application (PhotoCamera), et les deux
   chemins se rejoignent dans `traiterPhoto` — c'est lui que ces tests
   vérifient. */
const photographier = async (user) => {
  const f = new File(["x"], "client.jpg", { type: "image/jpeg" });
  await user.upload(screen.getByLabelText(/Choisir la photo du client dans la galerie/i), f);
};
const enregistrer = async (user) => user.click(screen.getByText("Enregistrer"));
const versClients = () => envois.filter(e => e.table === "clients");

beforeEach(() => {
  envois = []; colonneAbsente = null; selectsClients = [];
  clientsEnBase = [{ id: 7, boutique_id: "b1", nom: "Amadou", phone: "2250700000001", photo_min: "" }];
  compresser.mockClear();
  try { localStorage.clear(); } catch { /* vide */ }
});

describe("Photo du client : ajoutée, jamais au prix du reste", () => {
  it("produit les deux tailles d'un seul décodage", async () => {
    const { user } = poser();
    await ouvrirFiche(user);
    await photographier(user);
    await waitFor(() => expect(compresser).toHaveBeenCalledTimes(2));
    // une pleine (sans largeur imposée) et une vignette (200 px)
    const largeurs = compresser.mock.calls.map(c => c[1]);
    expect(largeurs).toContain(undefined);
    expect(largeurs).toContain(200);
  });

  it("envoie la photo ET la vignette à la fiche client", async () => {
    const { user } = poser();
    await ouvrirFiche(user);
    await photographier(user);
    await enregistrer(user);
    await waitFor(() => expect(versClients().length).toBeGreaterThan(0));
    const charge = versClients()[0].charge;
    expect(charge.photo).toBe("data:image/jpeg;base64,PLEINE");
    expect(charge.photo_min).toBe("data:image/jpeg;base64,MINI");
  });

  it("RÉGRESSION : sans la migration 62, le nom et le numéro passent quand même", async () => {
    colonneAbsente = "photo_min";
    const { user } = poser();
    await ouvrirFiche(user);
    await photographier(user);
    await enregistrer(user);
    // Un second envoi doit partir, sans la photo mais avec le reste.
    await waitFor(() => expect(versClients().length).toBeGreaterThanOrEqual(2));
    const dernier = versClients()[versClients().length - 1].charge;
    expect("photo_min" in dernier).toBe(false);
    expect("photo" in dernier).toBe(false);
    expect(dernier.nom).toBe("Amadou");
    expect(dernier.phone).toBe("2250700000001");
  });

  it("ne dit pas « mis à jour » en mentant : le reste est bien parti", async () => {
    colonneAbsente = "photo_min";
    const { user, onStatut } = poser();
    await ouvrirFiche(user);
    await photographier(user);
    await enregistrer(user);
    await waitFor(() => expect(onStatut).toHaveBeenCalled());
    const dits = onStatut.mock.calls.map(c => String(c[0])).join(" | ");
    expect(dits).toMatch(/mis à jour/i);
  });

  it("ne charge jamais la photo pleine dans la liste des clients", async () => {
    poser();
    await waitFor(() => expect(selectsClients.length).toBeGreaterThan(0));
    const colonnes = selectsClients[0].split(",").map(x => x.trim());
    expect(colonnes).toContain("photo_min");
    expect(colonnes).not.toContain("photo");
  });

  it("va chercher la photo pleine seulement quand on ouvre la fiche", async () => {
    const { user } = poser();
    await waitFor(() => expect(selectsClients.length).toBeGreaterThan(0));
    expect(selectsClients.some(c => c.trim() === "photo")).toBe(false);
    await ouvrirFiche(user);
    await waitFor(() => expect(selectsClients.some(c => c.trim() === "photo")).toBe(true));
  });

  it("retirer la photo l'efface vraiment au lieu de la garder", async () => {
    clientsEnBase = [{ id: 7, boutique_id: "b1", nom: "Amadou", phone: "2250700000001", photo_min: "data:image/jpeg;base64,ANCIENNE" }];
    const { user } = poser();
    await ouvrirFiche(user);
    await user.click(await screen.findByText("Retirer"));
    await enregistrer(user);
    await waitFor(() => expect(versClients().length).toBeGreaterThan(0));
    expect(versClients()[0].charge.photo_min).toBeNull();
  });
});
