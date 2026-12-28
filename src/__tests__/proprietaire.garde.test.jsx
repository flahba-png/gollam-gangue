/* QUI PEUT CRÉER UNE BOUTIQUE, ET QUI VOIT LES TRANSFERTS.
   28 décembre 2026.

   Deux défauts de la même famille : une propriété attribuée au mauvais
   compte, et une donnée rendue invisible à celui à qui elle appartient. */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import fs from "node:fs";
import path from "node:path";

vi.mock("../supabase", () => {
  const vide = { data: [], error: null, count: 0 };
  const builder = new Proxy({}, {
    get(_, prop) {
      if (prop === "then") return (f) => Promise.resolve(vide).then(f);
      return () => builder;
    },
  });
  return { supabase: { from: () => builder } };
});

import BoutiqueSwitcher from "../components/BoutiqueSwitcher";

const B = [{ id: "a", nom: "SUTURA GROUP", ville: "DUEKOUE", proprietaire_id: "patron" }];

const lire = (p) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
// On retire les commentaires : ils RACONTENT le défaut, et une recherche
// naïve les prendrait pour le défaut lui-même.
const sansCommentaires = (src) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("créer une boutique : le propriétaire seul", () => {
  const ouvrir = async (props) => {
    render(<BoutiqueSwitcher boutiques={B} active={B[0]} proprietaireId="patron"
      vueGlobale={false} onSelect={() => {}} onGlobale={() => {}} onCreated={() => {}}
      onSupprimee={() => {}} onStatut={() => {}} {...props} />);
    await userEvent.click(screen.getByRole("button", { name: /SUTURA|DUEKOUE/i }));
  };

  it("un gérant ne voit pas « Nouvelle boutique »", async () => {
    // estPatron vaut « propriétaire OU GÉRANT » : il ne doit plus ouvrir
    // la création, sinon le gérant devient propriétaire de ce qu'il crée.
    await ouvrir({ estPatron: true, peutCreer: false });
    expect(screen.queryByText(/Nouvelle boutique/i)).toBeNull();
  });

  it("le propriétaire la voit", async () => {
    await ouvrir({ estPatron: true, peutCreer: true });
    expect(screen.getByText(/Nouvelle boutique/i)).toBeTruthy();
  });

  it("la porte est fermée par défaut, pas ouverte", async () => {
    // Un appelant qui oublie la clé ne doit pas ouvrir la création.
    await ouvrir({ estPatron: true });
    expect(screen.queryByText(/Nouvelle boutique/i)).toBeNull();
  });
});

describe("App ne donne la création qu'au propriétaire", () => {
  it("passe peutCreerBoutique sur le rôle, pas sur estPatron", () => {
    const src = sansCommentaires(lire("src/App.jsx"));
    expect(src).toMatch(/peutCreerBoutique=\{monRole === "proprietaire"\}/);
  });
});

describe("les transferts se lisent par boutique", () => {
  it("App ne filtre plus les transferts sur le compte connecté", () => {
    const src = sansCommentaires(lire("src/App.jsx"));
    // Le défaut exact : le patron ne voyait que ce qu'il avait saisi.
    expect(src).not.toMatch(/from\("transferts"\)[\s\S]{0,200}?eq\("proprietaire_id", session\.user\.id\)/);
  });

  it("App lit les transferts par source ou destination", () => {
    const src = sansCommentaires(lire("src/App.jsx"));
    expect(src).toMatch(/source_id\.in\./);
    expect(src).toMatch(/dest_id\.in\./);
  });

  it("une fiche de transfert porte le propriétaire de la boutique", () => {
    const src = sansCommentaires(lire("src/components/Transferts.jsx"));
    expect(src).toMatch(/proprietaire_id: active\?\.proprietaire_id \|\| proprietaireId/);
  });

  it("la migration 72 fait passer la règle de la base par boutiques", () => {
    const sql = lire("SUPABASE_MIGRATION_72.sql");
    expect(sql).toMatch(/drop policy if exists "transferts_own" on transferts/);
    expect(sql).toMatch(/source_id in \(select id from boutiques where proprietaire_id = auth\.uid\(\)\)/);
    expect(sql).toMatch(/dest_id in \(select boutique_id from membres where user_id = auth\.uid\(\)\)/);
  });
});

describe("plus aucune recherche d'article ne jette son erreur", () => {
  const fichiers = [
    "src/App.jsx", "src/operations.js", "src/components/Transferts.jsx",
    "src/components/Fournisseurs.jsx", "src/components/BonsCommande.jsx",
  ];
  it.each(fichiers)("%s passe par articleParNom", (f) => {
    const src = sansCommentaires(lire(f));
    expect(src).not.toMatch(/ilike\("nom"[^)]*\)\s*\.maybeSingle\(\)/);
  });
});
