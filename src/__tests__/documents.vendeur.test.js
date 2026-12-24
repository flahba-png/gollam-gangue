/* QUI A FAIT CE DOCUMENT — 24 décembre 2026.

   « Je ne vois pas le vendeur ici. »

   Je lui avais répondu que la table `documents` n'avait pas ce champ,
   et je m'étais arrêté là. Constater qu'une colonne manque n'est pas
   une réponse : c'est le début du travail. D'où la migration 68.

   POURQUOI ÇA COMPTE : quand un bon pose question — une remise
   étrange, un prix inhabituel, un client mécontent — la première chose
   qu'on cherche, c'est QUI l'a établi. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const S = readFileSync("src/components/Documents.jsx", "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
const SQL = readFileSync("SUPABASE_MIGRATION_68.sql", "utf8");

describe("Le vendeur est enregistré", () => {
  it("UNE VENTE GARDE LE NOM DE QUI L'A FAITE", () => {
    expect(S).toMatch(/avecVendeur && monNom \? \{ vendeur: monNom \} : \{\}/);
  });

  it("ON ÉCRIT LE NOM, PAS L'IDENTIFIANT", () => {
    /* Un bon peut être réimprimé des mois plus tard. Si l'employé a
       quitté la boutique, un `user_id` ne dira plus rien à personne ;
       le nom reste lisible pour toujours. Même choix que les
       mouvements de stock, qui enregistrent déjà `monNom`. */
    expect(S).not.toMatch(/vendeur_id|vendeur: session/);
    expect(SQL).toMatch(/ADD COLUMN IF NOT EXISTS vendeur text/);
  });

  it("LE VENDEUR SUIT LE PAPIER QUAND ON LE CONVERTIT", () => {
    /* Convertir un devis en bon de vente ne change pas qui a fait
       l'affaire. On ne met son propre nom que si la source n'en avait
       pas — un document d'avant la migration 68. */
    expect(S).toMatch(/doc\.vendeur \|\| monNom \? \{ vendeur: doc\.vendeur \|\| monNom \} : \{\}/);
  });
});

describe("Et la vente passe même sans la colonne", () => {
  it("SI LA COLONNE MANQUE, ON RÉÉCRIT SANS ELLE", () => {
    /* La migration s'applique à la main dans Supabase. Entre le
       déploiement du code et ce clic, perdre le NOM du vendeur est
       regrettable ; PERDRE LA VENTE serait grave. */
    expect(S).toMatch(/if \(error && estIndisponible\(error\)\) \{/);
    expect(S).toMatch(/await ecrire\(num, false\)/);
  });

  it("ET ON LE DIT AU COMMERÇANT", () => {
    /* Une vente qui s'enregistre à moitié sans rien dire est pire
       qu'une erreur : on ne cherche jamais ce qu'on ignore. */
    expect(S).toMatch(/le nom du vendeur n'a pas pu être gardé/);
  });

  it("le repli ne masque pas les vraies pannes", () => {
    /* `estIndisponible` ne reconnaît que « colonne/table absente ».
       Un refus de droits ou une panne réseau doit rester une erreur. */
    expect(S).toMatch(/import \{ estIndisponible \} from "\.\.\/fallback"/);
  });
});

describe("La migration elle-même", () => {
  it("RIEN N'EST OBLIGATOIRE : les anciens documents restent valides", () => {
    /* On n'invente pas un vendeur sur les 14 documents déjà en base. */
    /* On vise la DÉFINITION DE LA COLONNE : le « IS NOT NULL » de
       l'index partiel est légitime, et mon premier garde l'attrapait. */
    expect(SQL).toMatch(/ADD COLUMN IF NOT EXISTS vendeur text;/);
    expect(SQL).not.toMatch(/vendeur text NOT NULL/);
    expect(SQL).not.toMatch(/UPDATE documents/);
  });

  it("un nom, pas un roman", () => {
    expect(SQL).toMatch(/length\(vendeur\) BETWEEN 1 AND 120/);
  });

  it("et « tous les bons de FATIM » reste rapide", () => {
    expect(SQL).toMatch(/CREATE INDEX IF NOT EXISTS documents_vendeur_idx/);
    expect(SQL).toMatch(/WHERE vendeur IS NOT NULL/);
  });
});
