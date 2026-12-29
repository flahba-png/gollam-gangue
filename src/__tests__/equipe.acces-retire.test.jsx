/* RETIRER L'ACCÈS SANS EFFACER LE TRAVAIL.
   Migrations 73 et 74 — 28 et 29 décembre 2026.

   Retirer un employé voulait dire SUPPRIMER sa fiche. Or l'historique
   ne garde que `vendeur_nom`, en texte : un vendeur qui part emportait
   la preuve de ce qu'il avait vendu, et plus personne ne pouvait
   vérifier une caisse d'il y a trois mois.

   Trois choses doivent tenir ensemble, et ces tests gardent les trois :

   · l'écran propose de retirer l'ACCÈS, et la suppression prévient de
     ce qu'elle coûte ;
   · la personne désactivée est VISIBLE comme telle, en rouge — un écran
     vide sans explication a déjà coûté trois jours à Duékoué ;
   · la serrure n'est pas dans l'application. Elle est dans
     `gollam_mes_appartenances()`, et un test le vérifie dans le SQL :
     sans cette ligne, le bouton n'est qu'un rideau et l'accès direct à
     l'API reste grand ouvert. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import fs from "node:fs";

let dernierUpdate = null;
let liste = [];

vi.mock("../supabase", () => ({
  supabase: {
    from: () => {
      const b = {
        select: () => b, eq: () => b, order: () => b, limit: () => b, ilike: () => b,
        in: () => b, neq: () => b, insert: () => b, delete: () => b,
        update: (champs) => { dernierUpdate = champs; return b; },
        maybeSingle: async () => ({ data: null, error: null }),
        then: (r) => Promise.resolve({ data: liste, error: null }).then(r),
      };
      return b;
    },
  },
}));

import Equipe from "../components/Equipe";

const ACTIF = { id: "m1", nom: "KOFFI Jean", email: "k@ex.ci", role: "vendeur", user_id: "u-1", actif: true };
const COUPE = { id: "m2", nom: "SORO Paul", email: "s@ex.ci", role: "vendeur", user_id: "u-2", actif: false };

const afficher = () => {
  const onStatut = vi.fn();
  render(<Equipe boutiqueActive={{ id: "b1", nom: "Q" }} proprietaireId="u1"
    historique={[]} onStatut={onStatut} />);
  return { user: userEvent.setup(), onStatut };
};

beforeEach(() => { dernierUpdate = null; vi.restoreAllMocks(); });

describe("l'état se voit sur la ligne", () => {
  it("un accès retiré est annoncé, pas deviné", async () => {
    /* La leçon de Duékoué : l'écran vide ne dit jamais pourquoi il est
       vide. Le patron doit pouvoir lire la cause dans sa liste. */
    liste = [COUPE];
    afficher();
    await waitFor(() => expect(screen.getByText(/accès retiré/i)).toBeTruthy());
  });

  it("et quelqu'un d'actif n'est pas marqué", async () => {
    liste = [ACTIF];
    afficher();
    await waitFor(() => expect(screen.getByText(/· actif/i)).toBeTruthy());
    expect(screen.queryByText(/accès retiré/i)).toBeNull();
  });
});

describe("le cadenas", () => {
  it("retire l'accès sans toucher au reste de la fiche", async () => {
    liste = [ACTIF];
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const { user } = afficher();
    await waitFor(() => expect(screen.getByLabelText(/Retirer l'accès de KOFFI Jean/i)).toBeTruthy());
    await user.click(screen.getByLabelText(/Retirer l'accès de KOFFI Jean/i));
    await waitFor(() => expect(dernierUpdate).toEqual({ actif: false }));
  });

  it("prévient que la fiche et les ventes restent", async () => {
    // Sinon le patron croit qu'il efface, et n'ose pas s'en servir.
    liste = [ACTIF];
    const demande = vi.spyOn(window, "confirm").mockReturnValue(false);
    const { user } = afficher();
    await waitFor(() => expect(screen.getByLabelText(/Retirer l'accès/i)).toBeTruthy());
    await user.click(screen.getByLabelText(/Retirer l'accès/i));
    expect(demande.mock.calls[0][0]).toMatch(/fiche et ses ventes restent/i);
    expect(dernierUpdate).toBeNull();
  });

  it("rend l'accès à qui l'avait perdu", async () => {
    liste = [COUPE];
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const { user } = afficher();
    await waitFor(() => expect(screen.getByLabelText(/Rendre l'accès à SORO Paul/i)).toBeTruthy());
    await user.click(screen.getByLabelText(/Rendre l'accès à SORO Paul/i));
    await waitFor(() => expect(dernierUpdate).toEqual({ actif: true }));
  });
});

describe("la suppression dit ce qu'elle coûte", () => {
  it("elle prévient que les ventes perdent leur lien, et propose le cadenas", async () => {
    liste = [ACTIF];
    const demande = vi.spyOn(window, "confirm").mockReturnValue(false);
    const { user } = afficher();
    await waitFor(() => expect(screen.getByLabelText(/Supprimer définitivement/i)).toBeTruthy());
    await user.click(screen.getByLabelText(/Supprimer définitivement/i));
    const texte = demande.mock.calls[0][0];
    expect(texte).toMatch(/DÉFINITIVEMENT/);
    expect(texte).toMatch(/perdront leur lien/i);
    expect(texte).toMatch(/cadenas/i);
  });
});

describe("LA SERRURE N'EST PAS DANS L'APPLICATION", () => {
  it("gollam_mes_appartenances refuse un membre désactivé", () => {
    /* Le test le plus important du fichier. Un filtre posé dans l'écran
       ne refuse rien : il suffit d'appeler l'API directement. Ce qui
       ferme la porte, c'est la fonction que les politiques de sécurité
       interrogent. Si cette ligne disparaît d'une migration future, le
       cadenas redevient un rideau — sans que rien ne le signale. */
    const sql = fs.readFileSync("SUPABASE_MIGRATION_74.sql", "utf8");
    expect(sql).toMatch(/create or replace function gollam_mes_appartenances/);
    expect(sql).toMatch(/and actif/);
  });

  it("et l'écran rend ce refus lisible au lieu d'un écran vide", () => {
    const app = fs.readFileSync("src/App.jsx", "utf8");
    expect(app).toMatch(/\.neq\("actif", false\)/);
  });

  it("le déclencheur empêche l'employé de se réactiver lui-même", () => {
    // Migration 73 : sans `new.actif := old.actif`, un employé renvoyé
    // se remet actif depuis la console de son navigateur.
    const sql = fs.readFileSync("SUPABASE_MIGRATION_73.sql", "utf8");
    expect(sql).toMatch(/new\.actif\s*:=\s*old\.actif/);
  });
});
