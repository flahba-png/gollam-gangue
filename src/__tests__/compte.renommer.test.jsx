import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

/* Le nom de l'entreprise n'était modifiable nulle part. Une faute de frappe à
   la création restait sur tous les reçus et toutes les factures, et le patron
   devait vivre avec. Signalé le 9 déc. 2026.

   Deux choses comptent ici au-delà de l'écriture elle-même :
   - le nom doit se propager à l'en-tête et aux documents, ce que fait
     onBoutiqueUpdated ; sans lui, on renomme « en base seulement » ;
   - il ne doit PAS se propager quand l'écriture a échoué, sinon l'app
     affiche un nom que la base ne connaît pas. */

let echoue = false;
let dernierPatch = null;

vi.mock("../supabase", () => ({
  supabase: {
    from: () => {
      const b = {
        select: () => b, eq: () => b, order: () => b, limit: () => b, in: () => b,
        insert: () => b, delete: () => b,
        update: (p) => { dernierPatch = p; return b; },
        maybeSingle: async () => ({ data: null, error: null }),
        then: (r) => Promise.resolve(
          echoue && dernierPatch ? { data: null, error: { message: "réseau coupé" } }
                                 : { data: [], error: null }
        ).then(r),
      };
      return b;
    },
    auth: { getUser: async () => ({ data: { user: null } }), signOut: async () => ({}) },
    storage: { from: () => ({ upload: async () => ({}), getPublicUrl: () => ({ data: {} }) }) },
  },
}));

import Compte from "../components/Compte";

const BOUTIQUE = { id: "b1", nom: "Quincallerie du Plateau", ville: "Abidjan", type: "boutique" };

const afficher = (props = {}) => {
  const onStatut = vi.fn();
  const onBoutiqueUpdated = vi.fn();
  render(
    <Compte email="p@x.ci" onClose={() => {}} onLogout={() => {}} onStatut={onStatut}
      boutiques={[BOUTIQUE]} boutiqueActive={BOUTIQUE} proprietaireId="u1" estPatron
      onBoutiqueUpdated={onBoutiqueUpdated} {...props} />
  );
  return { onStatut, onBoutiqueUpdated };
};

// La carte « Identité sur tes documents » est repliée par défaut.
const ouvrirIdentite = async () => {
  await userEvent.click(await screen.findByText(/Identité sur tes documents/));
  return screen.getByLabelText("Nom de l'entreprise");
};

describe("renommer l'entreprise", () => {
  beforeEach(() => { echoue = false; dernierPatch = null; });

  it("le nom et la ville sont modifiables", async () => {
    const { onStatut, onBoutiqueUpdated } = afficher();
    const champ = await ouvrirIdentite();
    expect(champ.value).toBe("Quincallerie du Plateau");

    await userEvent.clear(champ);
    await userEvent.type(champ, "Quincaillerie du Plateau");
    await userEvent.click(screen.getByText("Enregistrer le nom"));

    await waitFor(() => expect(dernierPatch).toBeTruthy());
    expect(dernierPatch.nom).toBe("Quincaillerie du Plateau");
    expect(onStatut.mock.calls.map(c => c[0]).join(" ")).toMatch(/✅/);

    // Sans ça, l'en-tête et les reçus garderaient l'ancien nom.
    expect(onBoutiqueUpdated).toHaveBeenCalled();
    expect(onBoutiqueUpdated.mock.calls[0][0].nom).toBe("Quincaillerie du Plateau");
  });

  it("refuse un nom vide, sans rien écrire", async () => {
    const { onStatut } = afficher();
    const champ = await ouvrirIdentite();
    await userEvent.clear(champ);
    await userEvent.click(screen.getByText("Enregistrer le nom"));

    await waitFor(() => expect(onStatut).toHaveBeenCalled());
    expect(onStatut.mock.calls.map(c => c[0]).join(" ")).toMatch(/ne peut pas être vide/);
    expect(dernierPatch).toBeNull();
  });

  it("si l'écriture échoue, l'app n'affiche pas le nouveau nom", async () => {
    echoue = true;
    const { onStatut, onBoutiqueUpdated } = afficher();
    const champ = await ouvrirIdentite();
    await userEvent.type(champ, " SARL");
    await userEvent.click(screen.getByText("Enregistrer le nom"));

    await waitFor(() => {
      const dit = onStatut.mock.calls.map(c => c[0]).join(" | ");
      expect(dit).toMatch(/n'a PAS été modifié/);
      expect(dit).not.toMatch(/✅/);
    });
    expect(onBoutiqueUpdated, "sinon l'écran montre un nom que la base ne connaît pas")
      .not.toHaveBeenCalled();
  });

  it("changer de boutique recharge le champ", async () => {
    // Sinon on renomme la boutique précédente sans s'en apercevoir.
    const AUTRE = { id: "b2", nom: "Entrepôt Adjamé", ville: "Adjamé", type: "entrepot" };
    const { rerender } = render(
      <Compte email="p@x.ci" onClose={() => {}} onLogout={() => {}} onStatut={() => {}}
        boutiques={[BOUTIQUE, AUTRE]} boutiqueActive={BOUTIQUE} proprietaireId="u1" estPatron
        onBoutiqueUpdated={() => {}} />
    );
    await userEvent.click(await screen.findByText(/Identité sur tes documents/));
    expect(screen.getByLabelText("Nom de l'entreprise").value).toBe("Quincallerie du Plateau");

    rerender(
      <Compte email="p@x.ci" onClose={() => {}} onLogout={() => {}} onStatut={() => {}}
        boutiques={[BOUTIQUE, AUTRE]} boutiqueActive={AUTRE} proprietaireId="u1" estPatron
        onBoutiqueUpdated={() => {}} />
    );
    await waitFor(() =>
      expect(screen.getByLabelText("Nom de l'entreprise").value).toBe("Entrepôt Adjamé"));
  });

  it("un renommage raté ne bloque pas les mentions légales, et l'inverse", () => {
    // Les mentions s'appuient sur des colonnes ajoutées tardivement. Si le nom
    // partait dans le même envoi, une base pas à jour rendrait tout renommage
    // impossible — alors que « nom » existe depuis toujours.
    const fs2 = require("node:fs");
    const src = fs2.readFileSync("src/components/Compte.jsx", "utf8");
    const envoiMentions = src.slice(src.indexOf("const sauverMentions"), src.indexOf("const sauverMentions") + 600);
    expect(envoiMentions, "le nom ne doit pas voyager avec les mentions légales")
      .not.toMatch(/\bnom:/);
  });
});
