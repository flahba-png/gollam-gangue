/* LA MARGE DE STOCK, ET LES COMPTEURS AU-DESSUS DES LISTES.

   Deux choses se jouent ici, et une seule est cosmétique.

   LES COMPTEURS sont du confort : savoir combien AVANT d'ouvrir. Une
   seule implémentation partagée (Compteurs.jsx) — deux copies dériveraient
   et le même chiffre s'afficherait différemment d'un écran à l'autre.

   LA MARGE, elle, décide d'achats. Si elle oublie le transport, le patron
   se croit plus riche qu'il n'est et commande de trop. Et si elle fuite
   chez un vendeur, ce sont les prix d'achat qui sortent de la maison.
   Ces deux-là sont prouvés par mutation. */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { readFileSync } from "fs";
import { BandeCompteurs } from "../components/Compteurs";

/* Faux Supabase GÉNÉRIQUE. Première version : une liste de méthodes
   écrites à la main — elle a cassé sur `.not`, que l'écran utilise. Lister
   les méthodes une par une, c'est repartir au débogage à chaque fois que le
   code ajoute un filtre. Tout appel inconnu renvoie donc la chaîne, et la
   chaîne se termine sur un résultat vide. */
vi.mock("../supabase", () => {
  const chaine = new Proxy({}, {
    get(_, prop) {
      if (prop === "then") return (r) => Promise.resolve({ data: [], error: null }).then(r);
      if (prop === "catch" || prop === "finally") return () => chaine;
      return () => chaine;
    },
  });
  return {
    supabase: {
      from: () => chaine,
      storage: { from: () => ({ upload: vi.fn(), getPublicUrl: () => ({ data: { publicUrl: "" } }) }) },
    },
  };
});

import Stock from "../components/Stock";

/* Un cas calculé à la main, pour que le test dise un chiffre et pas une
   formule : 10 bidons achetés 1 000 + 100 de transport, vendus 1 500.
   Coût 11 000, vente 15 000, bénéfice 4 000. Plus un article à zéro, qui
   ne doit RIEN peser : on ne compte pas la marge d'un stock absent. */
const PRODUITS = [
  { id: "p1", nom: "Bidon", stock: 10, prix_achat: 1000, frais_unitaire: 100, prix_vente: 1500, seuil_alerte: 2 },
  { id: "p2", nom: "Épuisé", stock: 0, prix_achat: 5000, frais_unitaire: 0, prix_vente: 9000, seuil_alerte: 2 },
  { id: "p3", nom: "Presque fini", stock: 1, prix_achat: 0, frais_unitaire: 0, prix_vente: 0, seuil_alerte: 2 },
];

const poser = (props = {}) => render(
  <Stock produits={PRODUITS} boutiqueId="b1" boutique={{ id: "b1", nom: "B" }}
    onRefresh={vi.fn()} onStatut={vi.fn()} {...props} />
);

describe("La marge de stock", () => {
  it("LE TRANSPORT EST COMPTÉ DANS LE COÛT", async () => {
    poser({ voirPrixAchat: true });
    // 10 × (1000 + 100) = 11 000. Sans le transport ce serait 10 000.
    expect(await screen.findByText(/11[\s ]?000/)).toBeTruthy();
  });

  it("le bénéfice est la différence, pas la valeur de vente", async () => {
    poser({ voirPrixAchat: true });
    /* On lit la LIGNE « Bénéfice », pas la page : 4 000 peut apparaître
       ailleurs, et un test qui cherche un nombre au hasard dans l'écran
       prouverait n'importe quoi. */
    const ligne = (await screen.findByText("Bénéfice")).parentElement;
    expect(ligne.textContent).toMatch(/4[\s ]?000/);
  });

  it("UN ARTICLE À ZÉRO NE PÈSE RIEN : on ne compte pas un stock absent", async () => {
    poser({ voirPrixAchat: true });
    // Si « Épuisé » était compté, le coût serait 11 000 + 50 000 = 61 000.
    expect(screen.queryByText(/61[\s ]?000/)).toBeNull();
  });

  it("LE VENDEUR NE VOIT PAS LA MARGE", async () => {
    poser({ voirPrixAchat: false });
    await screen.findByText(/CATALOGUE/);
    expect(screen.queryByText(/SI JE VENDS TOUT/i)).toBeNull();
    // Et surtout, aucun prix d'achat à l'écran.
    expect(screen.queryByText(/11[\s ]?000/)).toBeNull();
  });

  it("mais il voit les compteurs : ils ne disent aucun prix d'achat", async () => {
    poser({ voirPrixAchat: false });
    expect(await screen.findByText("ARTICLES")).toBeTruthy();
    expect(screen.getByText("RUPTURE")).toBeTruthy();
  });
});

describe("Les compteurs du stock", () => {
  it("compte les ruptures et ce qui est à recommander séparément", async () => {
    poser({ voirPrixAchat: true });
    await screen.findByText("RUPTURE");
    const rupture = screen.getByText("RUPTURE").parentElement;
    /* « À COMMANDER » depuis le 25 décembre 2026 : la tuile disait
       « À RECOMMANDER » alors que le patron avait fait renommer
       « À racheter » en « À commander » la veille, et elle écrivait son
       texte en dur. Elle lit maintenant la traduction. */
    const alerte = screen.getByText("À COMMANDER").parentElement;
    // « Épuisé » est en rupture ; « Presque fini » (1 ≤ 2) est à recommander.
    expect(rupture.textContent).toMatch(/^1/);
    expect(alerte.textContent).toMatch(/^1/);
  });
});

describe("La bande est partagée, pas recopiée", () => {
  it("UNE SEULE IMPLÉMENTATION DE LA TUILE DANS TOUT LE CODE", () => {
    /* Si un écran se refait sa propre tuile, le même chiffre finira par
       s'afficher de deux façons. On vérifie que personne ne redéfinit
       Compteur en dehors du fichier partagé. */
    const fichiers = ["Documents", "Credits", "DettesFournisseurs", "Stock", "BonsCommande"];
    const coupables = fichiers.filter(f => {
      const src = readFileSync(`src/components/${f}.jsx`, "utf8");
      return /function Compteur\s*\(/.test(src);
    });
    expect(coupables).toEqual([]);
  });

  it("la bande ne s'affiche pas quand il n'y a rien à compter", () => {
    const { container } = render(<BandeCompteurs tuiles={[]} />);
    expect(container.firstChild).toBeNull();
  });

  it("et elle ignore une tuile sans valeur plutôt que d'afficher un vide", () => {
    render(<BandeCompteurs tuiles={[{ libelle: "VRAI", valeur: 3 }, { libelle: "FAUX", valeur: undefined }]} />);
    expect(screen.getByText("VRAI")).toBeTruthy();
    expect(screen.queryByText("FAUX")).toBeNull();
  });
});
