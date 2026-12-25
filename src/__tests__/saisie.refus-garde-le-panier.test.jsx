/* UNE VENTE REFUSÉE NE DOIT PAS EFFACER LA SAISIE.

   Dans les mots du patron, le 25 décembre 2026 : « quand on effectue une
   vente ou crédit, si un article est en rupture, après avoir cliqué sur
   enregistrer, ça ne diminue pas le stock mais on perd de vue sur
   l'opération. »

   Le refus lui-même était juste : `retirerDuStock` renvoie « stock
   insuffisant (2 dispo) » et rien n'est écrit. Le message s'affichait
   aussi. Ce qui était faux, c'est que `resetTout()` suivait `onSubmit(...)`
   sans attendre la réponse : le panier était déjà vide quand le refus
   arrivait. Six articles tapés, un seul à zéro, et tout à retaper.

   Et ça ne touchait pas que la rupture : le plafond de crédit dépassé, la
   mémoire du téléphone pleine, chaque refus coûtait une ressaisie
   complète. C'est le genre de défaut qui fait qu'un vendeur repose le
   téléphone et reprend le cahier.

   CE QUI DOIT RESTER VRAI DANS L'AUTRE SENS : une vente qui passe doit
   vider le panier. Sinon le vendeur le voit encore plein, croit que ça
   n'a pas marché, et enregistre la même vente une deuxième fois. */
import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import SaisieForm from "../components/SaisieForm";

const produits = [{ id: 1, nom: "Casque SONLINK", stock: 10, prix_vente: 5000, prix_achat: 3000 }];

const choisirDansCatalogue = async (user, nom) => {
  await user.click(screen.getByRole("button", { name: /choisir un article/i }));
  const champ = await screen.findByLabelText(/rechercher un article/i);
  await user.type(champ, nom.slice(0, 6));
  await user.click(await screen.findByLabelText(`Ajouter ${nom}`));
  await user.click(screen.getByRole("button", { name: /^valider$/i }));
  await waitFor(() => expect(screen.queryByLabelText(/rechercher un article/i)).toBeNull());
};

const rendre = (onSubmit) => {
  render(
    <SaisieForm produits={produits} onSubmit={onSubmit} chargement={false}
      estEntrepot={false} fournisseurs={[]} clientsConnus={[]}
      promos={{}} beneficiairesConnus={[]} />
  );
};

const enregistrer = async (user) =>
  user.click(screen.getByRole("button", { name: /enregistrer/i }));

/* ON COMPTE LES LIGNES DU PANIER, PAS LES MENTIONS DU NOM.

   Premier essai : chercher « Casque SONLINK » à l'écran. Il y est deux
   fois — la ligne du panier, et le petit message « Casque SONLINK ajouté »
   qui reste affiché quelques secondes. Le test voyait donc un panier plein
   alors qu'il était vide. Chaque ligne a un champ Quantité : les compter
   dit exactement ce qu'on veut savoir. */
const lignesDuPanier = () => screen.queryAllByTitle("Quantité").length;

describe("une opération refusée laisse la saisie à l'écran", () => {
  it("LE PANIER SURVIT À UN REFUS POUR RUPTURE", async () => {
    /* Le cœur du défaut signalé. */
    const user = userEvent.setup();
    const onSubmit = vi.fn(async () => ({ ok: false }));
    rendre(onSubmit);

    await choisirDansCatalogue(user, "Casque SONLINK");
    expect(lignesDuPanier()).toBe(1);

    await enregistrer(user);
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));

    /* L'article est toujours là : le vendeur corrige la quantité au lieu
       de tout retaper. */
    expect(lignesDuPanier()).toBe(1);
  });

  it("MAIS UNE VENTE QUI PASSE VIDE BIEN LE PANIER", async () => {
    /* Sans ça, le vendeur croirait que rien n'est parti et enregistrerait
       deux fois la même vente. */
    const user = userEvent.setup();
    const onSubmit = vi.fn(async () => ({ ok: true }));
    rendre(onSubmit);

    await choisirDansCatalogue(user, "Casque SONLINK");
    await enregistrer(user);
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));

    await waitFor(() => expect(lignesDuPanier()).toBe(0));
  });

  it("un onSubmit qui ne répond rien vide le panier, comme avant", async () => {
    /* Ce composant est monté ailleurs et dans des tests dont le onSubmit
       ne renvoie rien. Si le silence valait refus, leur panier ne se
       viderait plus jamais — et on aurait remplacé une ressaisie par un
       double enregistrement, qui est bien pire. */
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    rendre(onSubmit);

    await choisirDansCatalogue(user, "Casque SONLINK");
    await enregistrer(user);
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));

    await waitFor(() => expect(lignesDuPanier()).toBe(0));
  });
});

describe("le code garde la promesse", () => {
  const saisie = () => readFileSync("src/components/SaisieForm.jsx", "utf8");
  const app = () => readFileSync("src/App.jsx", "utf8");

  it("aucun resetTout() de l'enregistrement n'est appelé sans condition", () => {
    /* Celui du changement d'onglet (vente → crédit) reste inconditionnel :
       là, vider est précisément ce qu'on veut. */
    const s = saisie().replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    const i = s.indexOf("const submit = async");
    const j = s.indexOf("const types =", i);
    expect(i).toBeGreaterThan(-1);
    expect(j).toBeGreaterThan(i);
    const corps = s.slice(i, j);
    /* Dans submit, chaque resetTout est précédé d'un test sur la réponse. */
    for (const m of corps.matchAll(/resetTout\(\)/g)) {
      const avant = corps.slice(Math.max(0, m.index - 60), m.index);
      expect(avant).toMatch(/\?\.ok !== false\) /);
    }
  });

  it("enregistrerForm répond à chacune de ses sorties", () => {
    /* Une sortie muette renvoie undefined. Avec `!== false` ça vaut
       départ : le panier se viderait après un refus, et on serait revenu
       au point de départ sans que rien n'échoue. */
    const s = app().replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    const i = s.indexOf("const enregistrerForm = async");
    const j = s.indexOf("\n  };", i);
    const corps = s.slice(i, j);
    expect(corps).not.toMatch(/\breturn;/);
    expect(corps).toMatch(/return \{ ok: false \}/);
    expect(corps).toMatch(/return \{ ok: true \}/);
    expect(corps).toMatch(/return \{ ok: !!ok \|\| enFileReseau \}/);
  });
});
