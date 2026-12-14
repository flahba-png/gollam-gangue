import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

// On enregistre tout ce qui part vers la base, table par table.
const ecrits = { credits: [], historique: [] };
let refuser = null;   // nom de table à faire échouer
vi.mock("../supabase", () => ({
  supabase: {
    from: (table) => ({
      insert: async (row) => {
        if (refuser === table) return { error: { message: "refusé", code: "23514" } };
        ecrits[table]?.push(row);
        return { error: null };
      },
    }),
  },
}));

import DetteAvant from "../components/DetteAvant";

const CREDITS = [
  { id: 1, client: "Awa Traoré", article: "Tôles", total: 100000, avance: 20000, reste_a_payer: 80000 },
];

const monter = (extra = {}) => {
  const onStatut = vi.fn(), onFait = vi.fn(), onClose = vi.fn();
  render(<DetteAvant boutiqueId={7} credits={CREDITS} clientsConnus={[{ nom: "Awa Traoré", phone: "0700000002" }]}
    monNom="Patron" onFait={onFait} onStatut={onStatut} onClose={onClose} {...extra} />);
  return { user: userEvent.setup(), onStatut, onFait, onClose };
};

const remplir = async (user, { nom = "Moussa Kone", total = "150000", avance = "" } = {}) => {
  await user.type(screen.getByLabelText("Client"), nom);
  if (total) await user.type(screen.getByLabelText("Montant total"), total);
  if (avance) await user.type(screen.getByLabelText("Déjà versé"), avance);
};

const valider = (user) => user.click(screen.getByRole("button", { name: /Enregistrer la dette/i }));

beforeEach(() => { ecrits.credits.length = 0; ecrits.historique.length = 0; refuser = null; });

describe("Dette d'avant Gollam", () => {
  it("écrit la fiche de crédit avec le reste à récupérer", async () => {
    const { user } = monter();
    await remplir(user, { total: "150000", avance: "50000" });
    await valider(user);
    await waitFor(() => expect(ecrits.credits).toHaveLength(1));
    const f = ecrits.credits[0];
    expect(f.client).toBe("Moussa Kone");
    expect(f.total).toBe(150000);
    expect(f.avance).toBe(50000);
    expect(f.reste_a_payer).toBe(100000);
    expect(f.boutique_id).toBe(7);
  });

  it("ne touche NI au stock NI au bénéfice : rien d'autre que la fiche et la trace", async () => {
    // C'est tout l'intérêt de l'écran. Une vente d'il y a trois mois
    // rejouée aujourd'hui viderait le stock et gonflerait le bénéfice.
    const { user } = monter();
    await remplir(user);
    await valider(user);
    await waitFor(() => expect(ecrits.credits).toHaveLength(1));
    expect(ecrits.historique).toHaveLength(1);
    expect(ecrits.historique[0].montant).toBe(0);
    expect(ecrits.historique[0].benefice_etabli).toBe(0);
    expect(ecrits.historique[0].type).toBe("dette_avant");
  });

  it("signe la trace au nom de celui qui saisit", async () => {
    const { user } = monter({ monNom: "Ibrahim" });
    await remplir(user);
    await valider(user);
    await waitFor(() => expect(ecrits.historique).toHaveLength(1));
    expect(ecrits.historique[0].vendeur_nom).toBe("Ibrahim");
  });

  it("refuse un montant total vide et n'écrit rien", async () => {
    const { user } = monter();
    await remplir(user, { total: "" });
    await valider(user);
    expect(await screen.findByText(/montant total de la dette/i)).toBeTruthy();
    expect(ecrits.credits).toHaveLength(0);
  });

  it("refuse un nom vide et n'écrit rien", async () => {
    const { user } = monter();
    await user.type(screen.getByLabelText("Montant total"), "50000");
    await valider(user);
    expect(await screen.findByText(/nom du client/i)).toBeTruthy();
    expect(ecrits.credits).toHaveLength(0);
  });

  it("refuse un versement supérieur au total", async () => {
    const { user } = monter();
    await remplir(user, { total: "50000", avance: "80000" });
    await valider(user);
    expect(await screen.findByText(/dépasse le total/i)).toBeTruthy();
    expect(ecrits.credits).toHaveLength(0);
  });

  it("refuse une dette déjà soldée : il n'y a rien à récupérer", async () => {
    const { user } = monter();
    await remplir(user, { total: "50000", avance: "50000" });
    await valider(user);
    expect(await screen.findByText(/déjà soldée/i)).toBeTruthy();
    expect(ecrits.credits).toHaveLength(0);
  });

  it("refuse une date dans le futur", async () => {
    const { user } = monter();
    await remplir(user);
    const d = screen.getByLabelText("Date de la dette");
    await user.clear(d);
    await user.type(d, "2099-01-01");
    await valider(user);
    expect(await screen.findByText(/dans le futur/i)).toBeTruthy();
    expect(ecrits.credits).toHaveLength(0);
  });

  it("refuse un numéro trop court", async () => {
    const { user } = monter();
    await remplir(user);
    await user.type(screen.getByLabelText("Téléphone"), "0700");
    await valider(user);
    expect(await screen.findByText(/trop court/i)).toBeTruthy();
    expect(ecrits.credits).toHaveLength(0);
  });

  it("prévient quand le client a déjà une dette, et exige un deuxième appui", async () => {
    // L'erreur la plus probable ici : on reprend un carnet, on
    // s'interrompt, on recommence, et la même créance est comptée deux fois.
    const { user } = monter();
    await remplir(user, { nom: "Awa Traoré", total: "30000" });
    await screen.findByText(/a déjà une dette en cours/i);
    await valider(user);
    expect(ecrits.credits).toHaveLength(0);
    expect(await screen.findByText(/Appuie encore/i)).toBeTruthy();
    await valider(user);
    await waitFor(() => expect(ecrits.credits).toHaveLength(1));
  });

  it("garde la dette même si la trace au journal est refusée, et le dit", async () => {
    // Base où la migration 59 n'est pas encore appliquée : le type
    // « dette_avant » est rejeté. La créance ne doit pas être perdue.
    refuser = "historique";
    const { user, onStatut, onFait } = monter();
    await remplir(user);
    await valider(user);
    await waitFor(() => expect(ecrits.credits).toHaveLength(1));
    expect(onFait).toHaveBeenCalled();
    expect(onStatut.mock.calls[0][0]).toMatch(/bien enregistrée/i);
    expect(onStatut.mock.calls[0][0]).toMatch(/migration 59/i);
  });

  it("n'écrit aucune trace si la fiche elle-même a échoué", async () => {
    refuser = "credits";
    const { user, onClose } = monter();
    await remplir(user);
    await valider(user);
    await waitFor(() => expect(screen.getByText(/refusé|L'enregistrement/i)).toBeTruthy());
    expect(ecrits.historique).toHaveLength(0);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("reprend le numéro du client choisi dans la liste", async () => {
    const { user } = monter();
    await user.click(screen.getByLabelText("Client"));
    await user.click(await screen.findByText("Awa Traoré"));
    expect(screen.getByLabelText("Téléphone").value).toBe("0700000002");
  });
});
