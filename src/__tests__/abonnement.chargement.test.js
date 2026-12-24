/* LE MUR D'ABONNEMENT NE DOIT PAS TOMBER SUR UN CLIENT QUI PAIE
   24 décembre 2026.

   Vu à l'écran pendant un rechargement : « Ma boutique » et le mur
   « Les documents — plan Pro, 5 000 F par mois » à la place des
   documents du patron. Puis ça disparaît.

   LA CAUSE EST UNE CONFUSION DE VALEURS. `abonnement` vaut `null` au
   démarrage, et `planEffectif(null)` répond « gratuit » : pour le
   code, « ce client n'a pas d'abonnement » et « je n'ai pas encore
   lu son abonnement » étaient la même chose.

   DEUX CONSÉQUENCES, dont la seconde est bien pire :

   1. En ligne sur réseau lent, le mur clignote quelques secondes.
   2. HORS LIGNE, IL RESTE. Le repli restaurait les boutiques depuis
      le cache et oubliait l'abonnement. Un client du plan Pro qui
      ouvre Gollam sans réseau à Issia perdait l'accès à ses propres
      documents, à sa clôture et à son réassort — alors que ses
      données étaient là, dans le cache.

   Un doute sur les droits de quelqu'un ne se tranche jamais contre
   lui par défaut. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { planEffectif } from "../plans";

const APP = readFileSync("src/App.jsx", "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

describe("Ce que le code croyait", () => {
  it("UN ABONNEMENT INCONNU RESSEMBLE À UN CLIENT GRATUIT", () => {
    /* On NE corrige pas `planEffectif` : « pas de plan = gratuit »
       est juste, et c'est le bon réglage pour un vrai client sans
       abonnement. Ce qui était faux, c'est de l'INTERROGER avant
       d'avoir lu quoi que ce soit. */
    expect(planEffectif(null)).toBe("gratuit");
    expect(planEffectif({ plan: "pro" })).toBe("pro");
  });
});

describe("On ne verrouille pas avant d'avoir lu", () => {
  it("LE VERROU ATTEND LA FIN DU CHARGEMENT", () => {
    expect(APP).toMatch(/const fonctionVerrouillee = boutiquesChargees && VERROU_ONGLET\[onglet\]/);
  });

  it("ET IL N'OUVRE PAS TOUT POUR AUTANT", () => {
    /* L'inverse serait pire : offrir les fonctions payantes pendant
       le chargement apprendrait à tout le monde qu'il suffit
       d'ouvrir vite. On attend, on n'affirme rien. */
    expect(APP).not.toMatch(/fonctionVerrouillee = .*\|\| !boutiquesChargees/);
  });
});

describe("L'abonnement survit au réseau coupé", () => {
  it("IL EST GARDÉ DANS L'INSTANTANÉ", () => {
    expect(APP).toMatch(/sauverCache\(`meta_\$\{session\.user\.id\}`, \{ \.\.\.instantane, abonnement: abo \}\)/);
  });

  it("ET RESTAURÉ AU DÉMARRAGE HORS LIGNE", () => {
    /* La ligne qui manquait. Sans elle, le cache contenait les
       boutiques du client mais pas son droit de les exploiter. */
    expect(APP).toMatch(/if \(c\?\.abonnement\) setAbonnement\(c\.abonnement\)/);
  });

  it("ON NE GARDE PAS UN ABONNEMENT VIDE", () => {
    /* Écrire `abonnement: null` dans le cache effacerait le dernier
       connu à chaque démarrage raté — et on retomberait exactement
       dans le défaut qu'on corrige. */
    expect(APP).toMatch(/if \(abo\) sauverCache/);
  });

  it("ET LES BOUTIQUES SONT SAUVÉES MÊME SI L'ABONNEMENT ÉCHOUE", () => {
    /* Deux écritures, volontairement : la première sans l'abonnement.
       Si la lecture suivante tombe, l'instantané existe quand même —
       mieux vaut incomplet que pas d'instantané du tout. */
    const avant = APP.slice(0, APP.indexOf("const proprio = (possedees || []).length > 0"));
    expect(avant).toMatch(/sauverCache\(`meta_\$\{session\.user\.id\}`, instantane\)/);
  });
});
