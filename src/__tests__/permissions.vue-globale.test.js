/* QUI PEUT RASSEMBLER TOUTES LES BOUTIQUES — 24 décembre 2026.

   Le patron a posé la question lui-même : « est-ce que tout le monde
   doit avoir l'accès de vue globale ? » Réponse, après avoir vu ce
   que le code faisait vraiment : seulement ceux qu'il désigne.

   CE QU'IL Y AVAIT AVANT, et que personne n'avait vu :

     const perms = permsDe({ estOwner: estOwner || vueGlobale, ... });

   Quiconque regardait toutes les boutiques était traité comme LE
   PROPRIÉTAIRE, et `permsDe` répond alors « il a tout ». Un gérant à
   qui le patron avait décoché le prix d'achat ou le bénéfice les
   récupérait tous les deux d'un clic sur « Toutes les boutiques ».

   Ce n'était pas une fuite entre comptes — on ne voit que ses propres
   boutiques. C'était une porte de service sur ses propres réglages. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { permsDe, PERMS_GERANT, PERMS_VENDEUR, TOUTES_PERMS } from "../permissions";

const APP = readFileSync("src/App.jsx", "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

describe("La clé existe et elle est fermée", () => {
  it("ELLE FAIT PARTIE DES PERMISSIONS RÉGLABLES", () => {
    /* Sinon elle n'apparaîtrait dans aucun formulaire, et le patron
       ne pourrait la donner à personne. */
    expect(TOUTES_PERMS).toContain("boutiques_toutes_voir");
  });

  it("UN GÉRANT NE L'A PAS D'OFFICE", () => {
    /* Même règle que le journal : c'est une décision du patron, pas
       une conséquence du rôle. */
    expect(PERMS_GERANT.boutiques_toutes_voir).toBe(false);
  });

  it("UN VENDEUR NON PLUS", () => {
    expect(PERMS_VENDEUR.boutiques_toutes_voir).toBe(false);
  });

  it("ET ELLE SE DONNE PERSONNE PAR PERSONNE", () => {
    const g = permsDe({ estOwner: false, role: "gerant", permissions: { boutiques_toutes_voir: true } });
    expect(g.boutiques_toutes_voir).toBe(true);
    const v = permsDe({ estOwner: false, role: "vendeur", permissions: { boutiques_toutes_voir: true } });
    expect(v.boutiques_toutes_voir).toBe(true);
  });
});

describe("La porte de service est fermée", () => {
  it("REGARDER TOUT NE REND PLUS PROPRIÉTAIRE", () => {
    /* LE GARDE LE PLUS IMPORTANT DE CE FICHIER. Si cette ligne
       revient, toutes les restrictions personnalisées sautent dès
       qu'on rassemble les boutiques. */
    expect(APP).not.toMatch(/estOwner: estOwner \|\| vueGlobale/);
    expect(APP).toMatch(/permsDe\(\{ estOwner, role: monRole, permissions: monMembre\?\.permissions \}\)/);
  });

  it("ON EST CHEZ SOI SEULEMENT SI TOUT EST À SOI", () => {
    /* Une seule boutique affichée qui n'est pas la mienne, et ce sont
       MES permissions d'employé qui s'appliquent. */
    expect(APP).toMatch(/boutiques\.every\(b => b\.proprietaire_id === session\.user\.id\)/);
  });

  it("ET UNE LISTE VIDE NE DONNE RIEN", () => {
    /* `[].every(...)` répond VRAI. Sans ce comptage, quelqu'un sans
       aucune boutique recevrait les droits du propriétaire. */
    expect(APP).toMatch(/boutiques\.length > 0 && boutiques\.every/);
  });
});

describe("Les trois entrées obéissent à la même clé", () => {
  it("LE PROPRIÉTAIRE L'A TOUJOURS, SANS PASSER PAR LA CASE", () => {
    /* Comme pour le journal : une case décochée par mégarde ne doit
       pas pouvoir lui fermer sa propre vue d'ensemble. */
    expect(APP).toMatch(/const peutVoirToutes = monRole === "proprietaire" \|\| perms\.boutiques_toutes_voir/);
  });

  it("LE PANNEAU « OÙ TRAVAILLES-TU ? »", () => {
    expect(APP).toMatch(/\{peutVoirToutes && boutiques\.length > 1 && \(/);
  });

  it("LE MENU DE L'ÉCRAN DOCUMENTS", () => {
    /* Oublier celui-ci laisserait la vue globale accessible depuis
       l'écran des documents — la porte refermée d'un côté, ouverte de
       l'autre. */
    expect(APP).toMatch(/boutiquesDuCompte=\{peutVoirToutes \? boutiques : \[\]\}/);
  });

  it("ET LE SÉLECTEUR DE BOUTIQUE", () => {
    const SW = readFileSync("src/components/BoutiqueSwitcher.jsx", "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    expect(SW).toMatch(/peutVoirToutes && boutiques\.length > 1 && \(/);
    /* PAR DÉFAUT À FAUX : un appelant qui oublie la clé ferme la
       porte au lieu de l'ouvrir. `estPatron` fait l'inverse, et c'est
       justement ce qui a laissé passer le défaut. */
    expect(SW).toMatch(/peutVoirToutes = false/);
  });
});
