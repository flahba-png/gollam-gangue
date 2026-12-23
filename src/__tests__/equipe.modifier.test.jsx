import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

/* L'écran Équipe ne savait qu'ajouter et retirer. Un numéro qui change ou un
   nom mal écrit obligeait à supprimer l'employé puis à le recréer — donc à
   lui faire perdre son accès, son rôle et ses permissions.
   Signalé par le patron le 9 déc. 2026.

   Le point délicat est l'email : c'est par lui qu'un employé qui ne s'est pas
   encore connecté est rattaché à sa fiche. Une faute de frappe l'empêche
   d'entrer, il faut donc pouvoir la corriger. Une fois connecté, le lien ne
   tient plus à l'email : le changer n'ouvre aucun accès et sème le doute. */

const MEMBRES = [
  { id: "m1", nom: "KOFFI Jean", email: "kofi@exemple.ci", telephone: "0707070707", role: "vendeur", user_id: null },
  { id: "m2", nom: "AMINATA Diallo", email: "amin@exemple.ci", telephone: "0505050505", role: "gerant", user_id: "u-42" },
];

let echoue = false;
let dernierUpdate = null;

vi.mock("../supabase", () => ({
  supabase: {
    from: () => {
      const b = {
        select: () => b, eq: () => b, order: () => b, limit: () => b, ilike: () => b, in: () => b,
        insert: () => b, delete: () => b,
        update: (champs) => { dernierUpdate = champs; return b; },
        maybeSingle: async () => ({ data: null, error: null }),
        then: (r) => Promise.resolve(
          echoue && dernierUpdate ? { data: null, error: { message: "réseau coupé" } }
                                  : { data: MEMBRES, error: null }
        ).then(r),
      };
      return b;
    },
  },
}));

import Equipe from "../components/Equipe";

const afficher = (onStatut = () => {}) => render(
  <Equipe boutiqueActive={{ id: "b1", nom: "Q" }} proprietaireId="u1" historique={[]} onStatut={onStatut} />
);

/* Le 23 déc. 2026, cette fiche a cessé de ne porter que les
   coordonnées : le rôle et les accès s'y modifient aussi. Le bouton a
   donc été renommé, et ces gardes visaient son LIBELLÉ exact plutôt que
   ce qu'il fait — ils ont sauté sans qu'aucun comportement change. Ils
   visent maintenant « Modifier la fiche de X ». */
describe("modifier la fiche d'un employé", () => {
  beforeEach(() => { echoue = false; dernierUpdate = null; });

  it("un bouton nommé permet d'ouvrir la fiche", async () => {
    afficher();
    expect(await screen.findByLabelText(/Modifier la fiche de KOFFI Jean/)).toBeTruthy();
  });

  it("le nom et le téléphone sont modifiables", async () => {
    const onStatut = vi.fn();
    afficher(onStatut);
    await userEvent.click(await screen.findByLabelText(/Modifier la fiche de KOFFI Jean/));

    const champNom = screen.getByLabelText("Nom de l'employé");
    await userEvent.clear(champNom);
    await userEvent.type(champNom, "KOUFFI Jean");
    await userEvent.click(screen.getByText("Enregistrer"));

    await waitFor(() => expect(dernierUpdate).toBeTruthy());
    expect(dernierUpdate.nom).toBe("KOUFFI Jean");
    expect(onStatut.mock.calls.map(c => c[0]).join(" ")).toMatch(/✅/);
  });

  it("l'email reste corrigeable tant que l'employé ne s'est pas connecté", async () => {
    afficher();
    await userEvent.click(await screen.findByLabelText(/Modifier la fiche de KOFFI Jean/));

    const champMail = screen.getByLabelText("Email de l'employé");
    expect(champMail.disabled, "il n'a jamais pu entrer : il faut pouvoir corriger sa faute de frappe").toBe(false);
    await userEvent.clear(champMail);
    await userEvent.type(champMail, "koffi@exemple.ci");
    await userEvent.click(screen.getByText("Enregistrer"));

    await waitFor(() => expect(dernierUpdate).toBeTruthy());
    expect(dernierUpdate.email).toBe("koffi@exemple.ci");
  });

  it("l'email d'un employé déjà connecté n'est plus modifiable", async () => {
    afficher();
    await userEvent.click(await screen.findByLabelText(/Modifier la fiche de AMINATA Diallo/));

    expect(screen.getByLabelText(/Email de l'employé \(non modifiable\)/).disabled).toBe(true);
    expect(screen.getByText(/n'est plus rattaché par l'email/)).toBeTruthy();
  });

  it("refuse un email qui n'en est pas un, sans rien écrire en base", async () => {
    const onStatut = vi.fn();
    afficher(onStatut);
    await userEvent.click(await screen.findByLabelText(/Modifier la fiche de KOFFI Jean/));

    const champMail = screen.getByLabelText("Email de l'employé");
    await userEvent.clear(champMail);
    await userEvent.type(champMail, "koffi-arobase-rien");
    await userEvent.click(screen.getByText("Enregistrer"));

    await waitFor(() => expect(onStatut).toHaveBeenCalled());
    expect(onStatut.mock.calls.map(c => c[0]).join(" ")).toMatch(/ne semble pas valide/);
    expect(dernierUpdate, "rien ne doit partir en base").toBeNull();
  });

  it("refuse un nom vide", async () => {
    const onStatut = vi.fn();
    afficher(onStatut);
    await userEvent.click(await screen.findByLabelText(/Modifier la fiche de KOFFI Jean/));
    await userEvent.clear(screen.getByLabelText("Nom de l'employé"));
    await userEvent.click(screen.getByText("Enregistrer"));

    await waitFor(() => expect(onStatut).toHaveBeenCalled());
    expect(onStatut.mock.calls.map(c => c[0]).join(" ")).toMatch(/ne peut pas être vide/);
    expect(dernierUpdate).toBeNull();
  });

  it("si l'écriture échoue, il ne prétend pas avoir modifié", async () => {
    const onStatut = vi.fn();
    echoue = true;
    afficher(onStatut);
    await userEvent.click(await screen.findByLabelText(/Modifier la fiche de KOFFI Jean/));
    await userEvent.type(screen.getByLabelText("Téléphone de l'employé"), "11");
    await userEvent.click(screen.getByText("Enregistrer"));

    await waitFor(() => {
      const dit = onStatut.mock.calls.map(c => c[0]).join(" | ");
      /* Ce qui compte : il DIT que rien n'a changé, et il ne met pas
         de ✅. La formulation exacte, elle, peut bouger — c'est en
         visant « n'ont PAS été modifiées » au mot près que ce garde a
         sauté quand la fiche a cessé de ne porter que les coordonnées. */
      expect(dit).toMatch(/PAS été modifiée/);
      expect(dit).toMatch(/Rien n'a changé/);
      expect(dit).not.toMatch(/✅/);
    });
  });
});

describe("la ligne d'un employé reste lisible", () => {
  const fs2 = require("node:fs");
  const src = fs2.readFileSync("src/components/Equipe.jsx", "utf8");

  it("le nom peut rétrécir au lieu de pousser les boutons hors de l'écran", () => {
    expect(src, "sans minWidth: 0, le bloc garde la largeur de son texte")
      .toMatch(/gap: 10, flex: 1, minWidth: 0/);
    expect(src).toContain('textOverflow: "ellipsis"');
  });

  it("les actions sont sur leur propre ligne", () => {
    // Avec le nom et quatre boutons côte à côte, « AMINATA Diallo » tombait
    // à « AMINATA Di… » et le téléphone à « 05… ». Mesuré en 375 px.
    expect(src, "la rangée de boutons doit passer sous le nom")
      .toMatch(/justifyContent: "flex-end", marginTop: 8/);
  });
});
