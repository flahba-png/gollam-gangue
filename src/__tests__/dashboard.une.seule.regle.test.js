/* UNE SEULE RÈGLE POUR « QU'EST-CE QUE JE DOIS RACHETER ».

   Le patron a demandé le 23 déc. 2026 si la liste « Alertes stock » de
   l'accueil était encore nécessaire, « parce qu'on a À RACHETER et un
   tableau par pourcentage ». Elle ne l'était plus — et elle mentait.

   CE QU'ELLE FAISAIT : `produits.filter(p => (p.stock || 0) <= 2)`,
   l'ancienne règle, écrite en dur, jamais remise à jour quand
   reassort.js est né. Elle ignorait donc le `seuil_alerte` réglé par le
   commerçant, et comptait les articles DORMANTS — exactement ce que
   reassort.js exclut depuis que la pastille eut annoncé 611 choses à
   faire chez un commerçant réel.

   POURQUOI UN TEST PLUTÔT QU'UNE SIMPLE SUPPRESSION. Le commentaire
   d'en-tête de reassort.js dit déjà, à propos du même bug corrigé une
   première fois : « Deux copies finissent toujours par diverger ». Elles
   avaient divergé une deuxième fois. Ce fichier existe pour qu'il n'y
   ait pas de troisième. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const DASH = readFileSync("src/components/Dashboard.jsx", "utf8");

/* On teste le CODE, pas les commentaires. Le commentaire qui explique
   pourquoi la liste a été retirée cite forcément l'ancien filtre : un
   garde qui s'en offusque interdirait d'expliquer ce qu'on a corrigé. */
const CODE = DASH
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/^\s*\/\/.*$/gm, "");

describe("L'accueil ne réinvente pas la règle du réassort", () => {
  it("LA LISTE « ALERTES STOCK » N'EST PLUS LÀ", () => {
    expect(CODE).not.toMatch(/alertesStock/);
    expect(DASH).not.toMatch(/t\("alertes_stock"\)/);
  });

  it("ET AUCUN SEUIL DE STOCK N'EST ÉCRIT EN DUR", () => {
    /* C'est la forme exacte du défaut : un nombre tapé à la main qui
       double une règle existante. Qu'il revienne sous une autre
       variable ne changerait rien au problème. */
    expect(CODE).not.toMatch(/\(p\.stock \|\| 0\) <= \d/);
    expect(CODE).not.toMatch(/stock \|\| 0\) ?<= ?\d/);
  });

  it("SI L'ACCUEIL NOMME DES ARTICLES UN JOUR, CE SERA VIA reassort.js", () => {
    /* Garde d'intention : tant qu'il n'importe rien de reassort.js, il
       ne doit nommer aucun article à racheter. S'il se met à en nommer,
       il devra passer par `aReassortir`. */
    const nomme = /aReassortir|compterReassort/.test(CODE);
    const bricole = /filter\([^)]*stock[^)]*<=/.test(CODE);
    expect(nomme || !bricole).toBe(true);
  });

  it("l'état du stock en proportion, lui, reste : il dit COMBIEN", () => {
    /* La barre n'est pas un doublon de « À racheter » : l'une donne
       l'ampleur, l'autre la liste. 187 ruptures sur 2 724 articles n'est
       pas la même nouvelle que 187 sur 300. */
    expect(DASH).toMatch(/ÉTAT DU STOCK/);
    expect(DASH).toMatch(/etatStock/);
  });
});
