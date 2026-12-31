/* CE QU'ON FAIT À UN EMPLOYÉ VAUT AUSSI POUR SES ENTREPÔTS.
   31 décembre 2026. La maquette garde une vraie table en mémoire : ce
   qu'on vérifie est l'état final des accès, pas la forme des appels. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

let table = [];
let panne = null; // (op, lignes) => "erreur" | "silence" | null
let lectures = 0;

vi.mock("../supabase", () => ({
  supabase: {
    from: () => {
      let op = "select", valeur = null;
      const filtres = [];
      const executer = () => {
        if (op === "insert") {
          const rows = (Array.isArray(valeur) ? valeur : [valeur])
            .map((r, i) => ({ actif: true, user_id: null, ...r, id: `n${table.length + i}` }));
          table.push(...rows);
          return { data: rows, error: null };
        }
        const vus = table.filter((l) => filtres.every((f) => f(l)));
        if (op === "select") { lectures++; return { data: vus.map((l) => ({ ...l })), error: null }; }
        const p = panne?.(op, vus);
        if (p === "erreur") return { data: null, error: { message: "réseau coupé" } };
        if (p === "silence") return { data: [], error: null };
        if (op === "update") vus.forEach((l) => Object.assign(l, valeur));
        if (op === "delete") table = table.filter((l) => !vus.includes(l));
        return { data: vus, error: null };
      };
      const b = {
        select: () => b, order: () => b,
        eq: (c, v) => { filtres.push((l) => l[c] === v); return b; },
        in: (c, vs) => { filtres.push((l) => vs.includes(l[c])); return b; },
        insert: (v) => { op = "insert"; valeur = v; return b; },
        update: (v) => { op = "update"; valeur = v; return b; },
        delete: () => { op = "delete"; return b; },
        then: (ok, ko) => Promise.resolve().then(executer).then(ok, ko),
      };
      return b;
    },
  },
}));

import Equipe from "../components/Equipe";

const BOUTIQUES = [
  { id: "b1", nom: "Q", type: "boutique", proprietaire_id: "u1" },
  { id: "e1", nom: "Dépôt", type: "entrepot", parent_id: "b1", proprietaire_id: "u1" },
  { id: "e9", nom: "Autre dépôt", type: "entrepot", parent_id: "b2", proprietaire_id: "u1" },
];
const fiche = (id, boutique_id, plus = {}) => ({
  id, boutique_id, nom: "KOFFI", email: "k@ex.ci", role: "vendeur", user_id: "u-1", actif: true, ...plus,
});
const ligne = (id) => table.find((l) => l.id === id);
const surDepot = () => table.filter((l) => l.boutique_id === "e1");

const afficher = (props = {}) => {
  const onStatut = vi.fn();
  render(<Equipe boutiqueActive={BOUTIQUES[0]} boutiques={BOUTIQUES} proprietaireId="u1"
    historique={[]} onStatut={onStatut} {...props} />);
  return { user: userEvent.setup(), dit: () => onStatut.mock.calls.map((c) => c[0]).join(" | ") };
};
const cliquer = async (user, label) => user.click(await screen.findByLabelText(label));
const pause = () => new Promise((r) => setTimeout(r, 60));

beforeEach(() => {
  panne = null; lectures = 0;
  table = [fiche("m1", "b1"), fiche("d1", "e1"), fiche("x1", "e9"),
    fiche("d2", "e1", { nom: "AWA", email: "awa@ex.ci" })];
  vi.spyOn(window, "confirm").mockReturnValue(true);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("le cadenas", () => {
  it("ferme la boutique et son entrepôt, et rien d'autre", async () => {
    const { user, dit } = afficher();
    await cliquer(user, /Retirer l'accès de KOFFI/i);
    await waitFor(() => expect(dit()).toMatch(/n'a plus accès/));
    expect(ligne("m1").actif).toBe(false);
    expect(ligne("d1").actif).toBe(false);
    expect(ligne("x1").actif).toBe(true);
    expect(ligne("d2").actif).toBe(true);
  });

  it("ne crée pas d'accès à l'entrepôt en coupant quelqu'un", async () => {
    table = [fiche("m1", "b1", { actif: false })];
    afficher();
    await screen.findByLabelText(/Rendre l'accès/i);
    await pause();
    expect(surDepot()).toEqual([]);
  });

  it("rouvre les deux ensemble", async () => {
    ligne("m1").actif = false; ligne("d1").actif = false;
    const { user } = afficher();
    await cliquer(user, /Rendre l'accès à KOFFI/i);
    await waitFor(() => expect(ligne("d1").actif).toBe(true));
    expect(ligne("m1").actif).toBe(true);
  });

  it.each(["erreur", "silence"])("entrepôt non fermé (%s) : il le dit, et on peut recommencer", async (type) => {
    panne = (op, l) => (l.some((x) => x.boutique_id === "e1") ? type : null);
    const { user, dit } = afficher();
    await cliquer(user, /Retirer l'accès de KOFFI/i);
    await waitFor(() => expect(dit()).toMatch(/entrepôt n'a pas pu être fermé/));
    expect(dit()).not.toMatch(/n'a plus accès/);
    expect(ligne("m1").actif).toBe(true);
    panne = null;
    await cliquer(user, /Retirer l'accès de KOFFI/i);
    await waitFor(() => expect(ligne("d1").actif).toBe(false));
  });
});

describe("la suppression", () => {
  it("emporte aussi l'accès à l'entrepôt", async () => {
    const { user } = afficher();
    await cliquer(user, /Supprimer définitivement/i);
    await waitFor(() => expect(ligne("m1")).toBeUndefined());
    expect(surDepot().map((l) => l.id)).toEqual(["d2"]);
    expect(ligne("x1")).toBeTruthy();
  });

  it("entrepôt en panne : la fiche reste, pour pouvoir recommencer", async () => {
    panne = () => "erreur";
    const { user, dit } = afficher();
    await cliquer(user, /Supprimer définitivement/i);
    await waitFor(() => expect(dit()).toMatch(/n'a PAS été retiré/));
    expect(ligne("m1")).toBeTruthy();
  });
});

describe("la fiche modifiée", () => {
  it("le nouveau rôle suit à l'entrepôt", async () => {
    const { user } = afficher();
    await cliquer(user, /Modifier la fiche de KOFFI/);
    const roles = screen.getByLabelText("Rôle de l'employé");
    await user.click([...roles.querySelectorAll("button")].find((b) => /Gérant/.test(b.textContent)));
    await user.click(screen.getByText("Enregistrer"));
    await waitFor(() => expect(ligne("d1").role).toBe("gerant"));
    expect(ligne("d1").permissions).toEqual(ligne("m1").permissions);
    expect(ligne("d2").role).toBe("vendeur");
  });

  it("un email corrigé suit aussi, sans laisser l'ancien ouvert", async () => {
    ligne("m1").user_id = null; ligne("d1").user_id = null;
    const { user } = afficher();
    await cliquer(user, /Modifier la fiche de KOFFI/);
    const champ = screen.getByLabelText("Email de l'employé");
    await user.clear(champ);
    await user.type(champ, "koffi@ex.ci");
    await user.click(screen.getByText("Enregistrer"));
    await waitFor(() => expect(ligne("d1").email).toBe("koffi@ex.ci"));
    await pause();
    expect(surDepot()).toHaveLength(2);
  });

  it("entrepôt en panne : il dit que les anciens droits restent", async () => {
    panne = (op, l) => (l.some((x) => x.boutique_id === "e1") ? "erreur" : null);
    const { user, dit } = afficher();
    await cliquer(user, /Modifier la fiche de KOFFI/);
    await user.click(screen.getByText("Enregistrer"));
    await waitFor(() => expect(dit()).toMatch(/anciens droits/));
    expect(dit()).not.toMatch(/✅/);
  });
});

describe("la synchronisation à l'ouverture", () => {
  it("pose l'accès manquant une seule fois", async () => {
    table = [fiche("m1", "b1")];
    afficher();
    await waitFor(() => expect(surDepot()).toHaveLength(1));
    await pause();
    expect(surDepot()).toHaveLength(1);
  });

  it("un gérant non propriétaire n'écrit rien", async () => {
    table = [fiche("m1", "b1")];
    afficher({ proprietaireId: "u-gerant" });
    await screen.findByLabelText(/Retirer l'accès/i);
    await pause();
    expect(surDepot()).toEqual([]);
  });

  it("sans la prop boutiques, l'équipe ne se recharge pas en boucle", async () => {
    afficher({ boutiques: undefined });
    await screen.findByLabelText(/Retirer l'accès/i);
    await pause();
    expect(lectures).toBe(1);
  });
});
