import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

let tableQuiEchoue = null;

vi.mock("../supabase", () => ({
  supabase: {
    from: (table) => {
      const rate = () => tableQuiEchoue === table;
      const b = {
        select: () => b, eq: () => b, in: () => b, ilike: () => b, order: () => b, limit: () => b,
        insert: () => b, update: () => b, delete: () => b,
        maybeSingle: async () => ({ data: null, error: null }),
        then: (r) => Promise.resolve(rate()
          ? { data: null, error: { message: "réseau coupé" } }
          : { data: [], error: null }).then(r),
      };
      return b;
    },
  },
}));

import Cloture from "../components/Cloture";
import Inventaire from "../components/Inventaire";

const BOUTIQUE = { id: "b1", nom: "Boutique Test" };
const dire = (onStatut) => onStatut.mock.calls.map(c => c[0]).join(" | ");

beforeEach(() => { tableQuiEchoue = null; });

describe("Clôture de caisse : ne pas dire « clôturée » si rien n'est enregistré", () => {
  const rendre = () => {
    const onStatut = vi.fn();
    render(<Cloture historique={[]} boutiqueActive={BOUTIQUE} monNom="Patron" estPatron onStatut={onStatut} />);
    return { onStatut };
  };

  const cloturer = async () => {
    /* PAR SON NOM, pas par son rang. Ce test visait `champs[1]` ; le
       22 déc. 2026 l'ouverture de caisse a ajouté un champ numérique plus
       haut et le rang 1 est devenu le fond au lieu du comptage. */
    const champ = document.querySelector('input[aria-label="Montant compté en caisse"]');
    await userEvent.type(champ, "50000");   // montant compté
    await userEvent.click([...document.querySelectorAll("button")].find(b => /clôtur/i.test(b.textContent)));
  };

  it("prévient quand la clôture n'est pas enregistrée", async () => {
    tableQuiEchoue = "clotures";
    const { onStatut } = rendre();
    await cloturer();
    await waitFor(() => expect(onStatut).toHaveBeenCalled());
    // Avant correction : « ✅ Caisse clôturée » alors que l'écart du jour
    // n'existait nulle part. Le patron croyait sa caisse arrêtée.
    expect(dire(onStatut)).toMatch(/n'a pas été enregistrée/);
    expect(dire(onStatut)).not.toMatch(/✅/);
  });

  it("confirme normalement quand l'écriture passe", async () => {
    const { onStatut } = rendre();
    await cloturer();
    await waitFor(() => expect(onStatut).toHaveBeenCalled());
    expect(dire(onStatut)).toMatch(/clôturée/);
  });
});

describe("Inventaire : signaler les lignes qui n'ont pas été enregistrées", () => {
  const PRODUITS = [{ id: "p1", nom: "PATIN CD110", stock: 10, prix_achat: 500, prix_vente: 1000 }];

  const rendre = () => {
    const onStatut = vi.fn();
    render(<Inventaire produits={PRODUITS} boutiqueActive={BOUTIQUE} monNom="Patron"
      onRefresh={() => {}} onStatut={onStatut} />);
    return { onStatut };
  };

  const compter = async (valeur) => {
    /* ON VISE LE CHAMP PAR SON NOM, pas « le premier champ numérique ».

       Le 22 déc. 2026, l'ouverture de caisse a ajouté un champ numérique
       plus haut dans l'écran : ce test tapait dedans et croyait compter la
       caisse. Un test qui dépend de l'ORDRE des champs casse au premier
       ajout, et pour une mauvaise raison. */
    const champ = document.querySelector('input[aria-label="Montant compté en caisse"]')
      || document.querySelector('input[type="number"]');
    await userEvent.type(champ, valeur);
    await userEvent.click([...document.querySelectorAll("button")].find(b => /valider|enregistrer/i.test(b.textContent)));
  };

  it("ne dit pas « validé » quand le stock n'a pas pu être corrigé", async () => {
    tableQuiEchoue = "produits";
    const { onStatut } = rendre();
    await compter("7");
    await waitFor(() => expect(onStatut).toHaveBeenCalled());
    expect(dire(onStatut)).toMatch(/PATIN CD110/);
    expect(dire(onStatut)).not.toMatch(/✅ Inventaire validé/);
  });

  it("signale un stock corrigé mais absent du journal", async () => {
    tableQuiEchoue = "historique";
    const { onStatut } = rendre();
    await compter("7");
    await waitFor(() => expect(onStatut).toHaveBeenCalled());
    // Le stock change vraiment : sans trace au journal, personne ne saura
    // plus tard pourquoi il a bougé.
    expect(dire(onStatut)).toMatch(/journal/);
  });

  it("confirme normalement quand tout s'écrit", async () => {
    const { onStatut } = rendre();
    await compter("7");
    await waitFor(() => expect(onStatut).toHaveBeenCalled());
    expect(dire(onStatut)).toMatch(/✅ Inventaire validé/);
  });
});
