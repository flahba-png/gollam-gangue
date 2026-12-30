import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

// Quelle table refuse l'écriture, pour ce test-ci.
let tableQuiEchoue = null;

const ARTICLE = { id: "pd", stock: 3, nom: "PATIN CD110", prix_achat: 500, prix_vente: 1000 };

vi.mock("../supabase", () => ({
  supabase: {
    from: (table) => {
      const rate = () => tableQuiEchoue === table;
      const b = {
        select: () => b, eq: () => b, ilike: () => b, order: () => b,
        // `.limit()` : la recherche d'article passe par src/articleParNom.js
        // depuis le 28 déc. 2026, et demande deux lignes au lieu d'une.
        limit: () => b,
        insert: () => b, update: () => b, delete: () => b,
        maybeSingle: async () => ({ data: ARTICLE, error: null }),
        then: (r) => Promise.resolve(rate()
          ? { data: null, error: { message: "réseau coupé" } }
          : { data: table === "produits" ? [ARTICLE] : [{ id: "x" }], error: null }).then(r),
      };
      return b;
    },
  },
}));

import Transferts from "../components/Transferts";

const BOUTIQUES = [
  { id: "b1", nom: "Boutique Test", type: "boutique" },
  { id: "b2", nom: "Entrepôt Test", type: "entrepot" },
];
const PRODUITS = [{ id: "p1", nom: "PATIN CD110", stock: 10, prix_achat: 500, prix_vente: 1000 }];

const rendre = (transferts = []) => {
  const onStatut = vi.fn();
  render(<Transferts produits={PRODUITS} boutiques={BOUTIQUES} active={BOUTIQUES[0]}
    proprietaireId="u1" transferts={transferts} onRefresh={() => {}} onStatut={onStatut} />);
  return { onStatut };
};

const dire = (onStatut) => onStatut.mock.calls.map(c => c[0]).join(" | ");

/* CHOISIR L'ARTICLE — 30 décembre 2026.

   Ces tests pilotaient le <select> de l'écran. Il a été remplacé par le
   sélecteur de recherche commun à la vente et au stock : « c'est
   l'ancienne manière qui sort, la liste déroulante, or on a passé de
   là ».

   Ce qu'ils vérifient — qu'un transfert raté soit annoncé, et que la
   marchandise ne disparaisse jamais en silence — n'a pas changé d'un
   mot. Seul le geste pour désigner l'article a changé, et c'est tout
   ce qu'on adapte ici. */
const choisirLArticle = async (nom) => {
  const champ = document.querySelector('input[type="text"], input:not([type])');
  await userEvent.click(champ);
  await userEvent.type(champ, nom.slice(0, 5));
  const option = await waitFor(() => {
    const b = [...document.querySelectorAll("div, button, li")]
      .filter(x => x.textContent && x.textContent.includes(nom))
      .pop();
    if (!b) throw new Error(`« ${nom} » introuvable dans le sélecteur`);
    return b;
  });
  await userEvent.click(option);
};

beforeEach(() => { tableQuiEchoue = null; });

describe("Transferts : la marchandise ne doit jamais disparaître en silence", () => {
  it("prévient quand le transfert ne peut pas être créé après la sortie du stock", async () => {
    tableQuiEchoue = "transferts";
    const { onStatut } = rendre();
    await choisirLArticle("PATIN CD110");
    const [dest] = document.querySelectorAll("select");
    await userEvent.selectOptions(dest, "b2");
    await userEvent.click([...document.querySelectorAll("button")].find(b => /Envoyer le transfert/.test(b.textContent)));
    await waitFor(() => expect(onStatut).toHaveBeenCalled());
    // Avant correction : « ✅ Transfert envoyé » alors que le stock était
    // sorti de la boutique sans aucun transfert pour l'expliquer.
    expect(dire(onStatut)).toMatch(/n'a pas pu être créé/);
    expect(dire(onStatut)).not.toMatch(/✅/);
  });

  it("avertit de ne pas valider deux fois si le transfert reste « en attente »", async () => {
    const T = { id: "t1", dest_id: "b1", source_id: "b2", statut: "en_attente",
      produit_nom: "PATIN CD110", quantite: 3, prix_achat: 500, prix_vente: 1000, date_envoi: "09/12/2026" };
    tableQuiEchoue = "transferts";
    const { onStatut } = rendre([T]);
    await userEvent.click([...document.querySelectorAll("button")].find(b => /J'ai bien reçu/.test(b.textContent)));
    await waitFor(() => expect(onStatut).toHaveBeenCalled());
    // Le stock est entré : si le statut ne change pas, valider une 2e fois
    // doublerait le stock. Il faut le dire au patron.
    expect(dire(onStatut)).toMatch(/deuxième fois/);
  });

  it("annonce la réussite quand tout s'écrit", async () => {
    const { onStatut } = rendre();
    await choisirLArticle("PATIN CD110");
    const [dest] = document.querySelectorAll("select");
    await userEvent.selectOptions(dest, "b2");
    await userEvent.click([...document.querySelectorAll("button")].find(b => /Envoyer le transfert/.test(b.textContent)));
    await waitFor(() => expect(onStatut).toHaveBeenCalled());
    expect(dire(onStatut)).toMatch(/✅ Transfert envoyé/);
  });
});
