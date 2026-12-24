/* LE PRIX PLANCHER SUR LE BON DE VENTE ET LE BON DE COMMANDE.

   LE TROU QUE CE FICHIER FERME. Le contrôle n'avait été branché que sur
   l'écran de vente. Le bon de vente fixe pourtant les mêmes prix, sur les
   mêmes articles — et n'avait AUCUN contrôle. Le patron a fait son essai
   par là le 23 déc. 2026, et tout est passé.

   Une protection qui ne couvre qu'un chemin sur deux est pire qu'une
   absence de protection : on se croit couvert. C'est pour ça que ce
   garde est structurel autant que fonctionnel — il vérifie que le
   câblage EXISTE, pas seulement qu'il marche dans un cas. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/* SANS LES COMMENTAIRES — 24 décembre 2026.

   Ce garde découpe 1 200 caractères après le contrôle du prix plancher
   pour vérifier que le `return` précède la première écriture. Le
   commentaire du nouveau garde de stock s'est glissé entre les deux et
   a poussé `setEnCours(true)` hors de la fenêtre : le test est tombé
   alors que l'ordre du code était intact.

   Un test qui punit le fait d'expliquer son code finit par faire
   supprimer les explications. */
const DOC = readFileSync("src/components/Documents.jsx", "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
const SAISIE = readFileSync("src/components/SaisieForm.jsx", "utf8");
const APP = readFileSync("src/App.jsx", "utf8");

describe("Le bon de vente connaît le prix plancher", () => {
  it("IL IMPORTE LE CONTRÔLE", () => {
    expect(DOC).toMatch(/from "\.\.\/prixPlancher"/);
  });

  it("ET IL REFUSE D'ENREGISTRER UNE LIGNE AU COÛT OU EN DESSOUS", () => {
    expect(DOC).toMatch(/const lignesBloquees = lignes\.filter/);
    /* On vérifie que le garde SORT de la fonction avant d'écrire quoi que
       ce soit : le `return` doit venir avant le premier appel à la base. */
    const i = DOC.indexOf("if (lignesBloquees.length > 0)");
    expect(i).toBeGreaterThan(-1);
    const apres = DOC.slice(i, i + 1200);
    const retour = apres.indexOf("return;");
    const ecriture = apres.indexOf("setEnCours(true)");
    expect(retour).toBeGreaterThan(-1);
    expect(retour).toBeLessThan(ecriture);
  });

  it("l'alerte s'affiche sous la ligne qu'elle concerne", () => {
    /* Un message en bas de l'écran arriverait après que le commerçant
       est passé à l'article suivant. */
    expect(DOC).toMatch(/\{alertePrix\(l\) && \(/);
  });

  it("LA PERMISSION LUI EST PASSÉE depuis l'application", () => {
    /* Sans ce fil, `voirPrixAchat` reste faux et le patron reçoit le
       message réservé au vendeur : juste, mais inutilement aveugle. */
    expect(APP).toMatch(/<Documents[\s\S]{0,2000}?voirPrixAchat=\{perms\.prix_achat_voir\}/);
  });
});

describe("La règle est la même des deux côtés", () => {
  it("AUCUN DES DEUX N'ACCORDE D'EXCEPTION AU PATRON", () => {
    /* La mutation à craindre : quelqu'un repasse `voirPrixAchat` à
       `estBloque` « pour laisser le patron écouler un stock mort », et
       on revient exactement à ce que le patron a refusé. */
    expect(DOC).toMatch(/estBloque\(verdictPrix\(l\.pu, p\)\)/);
    expect(SAISIE).toMatch(/estBloque\(verdictPrix\(l\.pu, p\)\)/);
    expect(DOC).not.toMatch(/estBloque\([^)]*\), voirPrixAchat\)/);
    expect(SAISIE).not.toMatch(/estBloque\([^)]*\), voirPrixAchat\)/);
  });

  it("ET AUCUN NE DEMANDE « ENREGISTRER QUAND MÊME ? »", () => {
    /* Une confirmation laisse passer ; le patron a demandé un blocage
       net. Si ce window.confirm réapparaît, c'est que la décision a été
       défaite sans le dire. */
    const bloc = (src) => src.slice(src.indexOf("lignesBloquees"), src.indexOf("lignesBloquees") + 2000);
    expect(bloc(DOC)).not.toMatch(/confirm\(/);
    expect(bloc(SAISIE)).not.toMatch(/confirm\(/);
  });

  it("le message garde le montant pour le patron seul", () => {
    expect(DOC).toMatch(/messagePrix\(verdictPrix\(l\.pu, p\), voirPrixAchat\)/);
    expect(SAISIE).toMatch(/messagePrix\(verdictPrix\(l\.pu, p\), voirPrixAchat\)/);
  });
});
