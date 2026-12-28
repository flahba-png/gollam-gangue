/* DEUX BOUTIQUES DU MÊME NOM — 28 décembre 2026.

   Défaut vécu : quatre boutiques nommées « SUTURA GROUP », la ville en
   gris 11 px. Le patron ouvrait la mauvaise et croyait ses ventes
   disparues. Ces tests protègent la règle : quand un nom se répète,
   c'est la ville qui identifie la boutique. */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { nomsEnDoublon, villeEnAvant } from "../boutiquesNoms";

vi.mock("../supabase", () => {
  const vide = { data: [], error: null, count: 0 };
  const builder = new Proxy({}, {
    get(_, prop) {
      if (prop === "then") return (resoudre) => Promise.resolve(vide).then(resoudre);
      return () => builder;
    },
  });
  return { supabase: { from: () => builder } };
});

import BoutiqueSwitcher from "../components/BoutiqueSwitcher";

const B = [
  { id: "a", nom: "SUTURA GROUP", ville: "SUTURA MOTO PARTS DUEKOUE", proprietaire_id: "p" },
  { id: "b", nom: "SUTURA GROUP", ville: "SUTURA MOTO PARTS ISSIA", proprietaire_id: "p" },
];

describe("repérer les noms portés par plusieurs boutiques", () => {
  it("signale un nom qui revient deux fois", () => {
    expect(nomsEnDoublon(B).has("sutura group")).toBe(true);
  });

  it("ne signale rien quand chaque nom est unique", () => {
    const d = nomsEnDoublon([{ nom: "Chez Awa" }, { nom: "Chez Moussa" }]);
    expect(d.size).toBe(0);
  });

  it("ignore la casse et les espaces en trop, comme l'œil humain", () => {
    // « ISSIA » et « Issia  » se lisent pareil : c'est un doublon.
    const d = nomsEnDoublon([{ nom: "ISSIA" }, { nom: "Issia  " }]);
    expect(d.has("issia")).toBe(true);
  });

  it("ne compte pas les boutiques sans nom", () => {
    expect(nomsEnDoublon([{ nom: "" }, { nom: null }, {}]).size).toBe(0);
  });

  it("ne plante pas sur une liste absente", () => {
    expect(nomsEnDoublon(undefined).size).toBe(0);
    expect(nomsEnDoublon(null).size).toBe(0);
  });
});

describe("décider si la ville passe devant", () => {
  const d = nomsEnDoublon(B);

  it("oui pour une boutique dont le nom est partagé", () => {
    expect(villeEnAvant(B[0], d)).toBe(true);
  });

  it("non quand le nom est unique", () => {
    expect(villeEnAvant({ nom: "Chez Awa", ville: "Daloa" }, d)).toBe(false);
  });

  it("non sans ville : on n'affiche pas une ligne vide", () => {
    const sansVille = [{ nom: "SUTURA GROUP" }, { nom: "SUTURA GROUP" }];
    expect(villeEnAvant(sansVille[0], nomsEnDoublon(sansVille))).toBe(false);
  });

  it("ne plante pas sans boutique ni ensemble", () => {
    expect(villeEnAvant(null, d)).toBe(false);
    expect(villeEnAvant(B[0], null)).toBe(false);
  });
});

describe("le sélecteur de boutique à l'écran", () => {
  const rendre = (boutiques, active) => render(
    <BoutiqueSwitcher boutiques={boutiques} active={active} proprietaireId="p"
      estPatron={true} peutVoirToutes={true} vueGlobale={false}
      onSelect={() => {}} onGlobale={() => {}} onCreated={() => {}}
      onSupprimee={() => {}} onStatut={() => {}} />
  );

  it("met la ville en titre quand deux boutiques portent le même nom", () => {
    rendre(B, B[0]);
    // Le titre doit nommer l'établissement, pas l'entreprise.
    expect(screen.getByText(/SUTURA MOTO PARTS DUEKOUE/)).toBeTruthy();
  });

  it("n'affiche pas deux fois la même chose dans l'en-tête", () => {
    const { container } = rendre(B, B[0]);
    const textes = [...container.querySelectorAll("div")]
      .map(n => n.textContent.trim())
      .filter(t => t === "SUTURA MOTO PARTS DUEKOUE");
    // Le sous-titre doit porter le nom de l'entreprise, pas répéter la ville.
    expect(textes.length).toBeLessThan(2);
  });

  it("garde le nom en titre quand il est unique", () => {
    const seule = [{ id: "a", nom: "Chez Awa", ville: "Daloa", proprietaire_id: "p" }];
    rendre(seule, seule[0]);
    expect(screen.getByText(/Chez Awa/)).toBeTruthy();
  });
});
