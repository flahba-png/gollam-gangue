/* L'EMAIL ADMIN DANS UNE BOUTIQUE : TOUT OU RIEN, LE PATRON CHOISIT.
   1er janvier 2027. Base simulée en mémoire + RPC gollam_emails_admin_parmi. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TOUTES_PERMS } from "../permissions";

const ADMIN = "amadou@gollam.ci";
let table = [];

vi.mock("../supabase", () => ({
  supabase: {
    rpc: (nom, args) => {
      if (nom === "gollam_emails_admin_parmi") {
        const out = (args.p_emails || []).filter((e) => e === ADMIN);
        return Promise.resolve({ data: out, error: null });
      }
      return Promise.resolve({ data: [], error: null });
    },
    from: () => {
      let op = "select", valeur = null; const filtres = [];
      const exec = () => {
        if (op === "insert") {
          const rows = (Array.isArray(valeur) ? valeur : [valeur]).map((r, i) => ({ actif: true, user_id: null, ...r, id: `n${table.length + i}` }));
          table.push(...rows); return { data: rows, error: null };
        }
        const vus = table.filter((l) => filtres.every((f) => f(l)));
        if (op === "select") return { data: vus.map((l) => ({ ...l })), error: null };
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
        then: (ok, ko) => Promise.resolve().then(exec).then(ok, ko),
      };
      return b;
    },
  },
}));

import Equipe from "../components/Equipe";

const BOUTIQUE = { id: "b1", nom: "Q", type: "boutique", proprietaire_id: "u1" };
const ligne = (id) => table.find((l) => l.id === id);
const pause = () => new Promise((r) => setTimeout(r, 40));
const aTout = (l) => l && l.role === "gerant" && TOUTES_PERMS.every((k) => l.permissions?.[k] === true);

const afficher = () => {
  const onStatut = vi.fn();
  render(<Equipe boutiqueActive={BOUTIQUE} proprietaireId="u1" historique={[]} onStatut={onStatut} />);
  return { user: userEvent.setup(), dit: () => onStatut.mock.calls.map((c) => c[0]).join(" | ") };
};
const remplirAjout = async (user, nom, mail) => {
  await user.type(screen.getByPlaceholderText("Nom de l'employé"), nom);
  await user.type(screen.getByPlaceholderText("Email de l'employé"), mail);
};

beforeEach(() => { table = []; });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("ajouter l'email admin", () => {
  it("accepté → entre avec TOUS les accès", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const { user, dit } = afficher();
    await remplirAjout(user, "Amadou", ADMIN);
    await user.click(screen.getByText("Ajouter l'employé"));
    await waitFor(() => expect(table.some((l) => l.email === ADMIN)).toBe(true));
    expect(aTout(table.find((l) => l.email === ADMIN))).toBe(true);
    expect(dit()).toMatch(/accès complet/);
  });

  it("refusé → rien ne passe", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    const { user, dit } = afficher();
    await remplirAjout(user, "Amadou", ADMIN);
    await user.click(screen.getByText("Ajouter l'employé"));
    await waitFor(() => expect(dit()).toMatch(/annulé/i));
    expect(table.some((l) => l.email === ADMIN)).toBe(false);
  });

  it("un email ordinaire garde son rôle, sans dialogue", async () => {
    const c = vi.spyOn(window, "confirm").mockReturnValue(true);
    const { user } = afficher();
    await remplirAjout(user, "Koffi", "koffi@x.ci");
    await user.click(screen.getByText("Ajouter l'employé"));
    await waitFor(() => expect(table.some((l) => l.email === "koffi@x.ci")).toBe(true));
    expect(ligne("n0").role).toBe("vendeur");
    expect(c).not.toHaveBeenCalled();
  });
});

describe("fiche admin déjà en place", () => {
  it("une bannière propose de revoir : tout, ou retirer", async () => {
    table = [{ id: "m1", boutique_id: "b1", email: ADMIN, nom: "Amadou", role: "vendeur", user_id: "u9", actif: true }];
    afficher();
    await waitFor(() => expect(screen.getByText(/administrateur de Gollam/i)).toBeTruthy());
    expect(screen.getByText("Autoriser l'accès")).toBeTruthy();
  });

  it("« Donner tous les accès » élève la fiche", async () => {
    table = [{ id: "m1", boutique_id: "b1", email: ADMIN, nom: "Amadou", role: "vendeur", user_id: "u9", actif: true }];
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const { user } = afficher();
    await user.click(await screen.findByText("Autoriser l'accès"));
    await waitFor(() => expect(aTout(ligne("m1"))).toBe(true));
  });

  it("pas de bannière si la fiche admin a déjà tout", async () => {
    const plein = Object.fromEntries(TOUTES_PERMS.map((k) => [k, true]));
    table = [{ id: "m1", boutique_id: "b1", email: ADMIN, nom: "Amadou", role: "gerant", permissions: plein, user_id: "u9", actif: true }];
    afficher();
    await pause();
    expect(screen.queryByText("Autoriser l'accès")).toBeNull();
  });
});

describe("modifier une fiche admin", () => {
  it("le rôle est verrouillé, pas de boutons Vendeur/Gérant", async () => {
    table = [{ id: "m1", boutique_id: "b1", email: ADMIN, nom: "Amadou", role: "gerant",
      permissions: Object.fromEntries(TOUTES_PERMS.map((k) => [k, true])), user_id: "u9", actif: true }];
    const { user } = afficher();
    await user.click(await screen.findByLabelText(/Modifier la fiche de Amadou/));
    expect(screen.getByText(/Il a un accès complet à cette boutique/i)).toBeTruthy();
    expect(screen.queryByLabelText("Rôle de l'employé")).toBeNull();
  });
});
