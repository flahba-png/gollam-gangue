/* LE MENU STOCK : DÉPLIÉ SUR ORDINATEUR, REPLIÉ SUR TÉLÉPHONE.

   Relevé le 22 déc. 2026 sur les captures d'un logiciel concurrent : sa
   barre latérale nomme chaque opération — entrée, sortie, transfert,
   ajustement, impression. Gollam avait les quatre, mais derrière une
   seule entrée « Mouvements de stock » : on ne devinait pas qu'elles
   existaient.

   POURQUOI PAS PARTOUT. Sur un ordinateur la barre latérale a de la
   place. Sur un téléphone tenu d'une main dans une boutique, quatre
   lignes de plus sont quatre lignes à faire défiler avec un client qui
   attend. Les deux écrans n'ont pas le même problème, donc pas la même
   réponse.

   Ce garde est structurel : il lit le code. Un garde d'écran demanderait
   de simuler une largeur de fenêtre, ce qui testerait surtout jsdom. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";

const APP = readFileSync("src/App.jsx", "utf8");

describe("Le dépliage du menu Stock", () => {
  it("LE GROUPE N'EXISTE QUE HORS ORDINATEUR", () => {
    /* La mutation à craindre : quelqu'un remet le groupe inconditionnel
       « pour simplifier », et l'ordinateur reperd ses quatre lignes. */
    expect(APP).toMatch(/\.\.\.\(estBureau \? \[\] : \[\s*\{ title: "Mouvements de stock"/);
  });

  it("LES QUATRE OPÉRATIONS SONT NOMMÉES DANS LA SECTION STOCK", () => {
    const section = APP.match(/\{ titre: "Stock", ids: \[([^\]]+)\]/);
    expect(section).toBeTruthy();
    ["stock", "entrees", "sorties", "transferts", "inventaire", "tranches"]
      .forEach(id => expect(section[1]).toContain(`"${id}"`));
  });

  it("et les quatre écrans existent bien derrière", () => {
    ["entrees", "sorties", "transferts", "inventaire"]
      .forEach(id => expect(APP).toMatch(new RegExp(`\\{ id: "${id}", title:`)));
  });

  it("LES RAPPORTS RESTENT GROUPÉS, ET C'EST ASSUMÉ PAR ÉCRIT", () => {
    /* Sans la raison écrite, le prochain lecteur croit à un oubli et
       « corrige » par symétrie. Une sortie de stock se fait plusieurs
       fois par jour ; un rapport s'ouvre une fois par semaine. */
    expect(APP).toMatch(/\{ title: "Rapports", icone: "stats", membres:/);
    expect(APP).toMatch(/une fois par semaine/);
  });

  it("le filet « Autres » existe toujours : aucun écran ne disparaît", () => {
    /* Si un identifiant de section était mal écrit, l'écran tomberait
       dans « Autres » au lieu de s'évaporer. */
    expect(APP).toMatch(/titre: "Autres"/);
  });
});
