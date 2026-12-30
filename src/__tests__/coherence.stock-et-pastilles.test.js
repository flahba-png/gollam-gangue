/* REVUE DE COHÉRENCE — 30 décembre 2026.

   « Je veux que toute l'application soit au même niveau. »
   « Corrige les quatre. »

   Deux acquis gardés ici : la pastille des transferts pose la même
   question que son écran, et les mouvements de stock passent tous par
   le chemin verrouillé. */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "fs";
import {
  receptionsEnAttente, compterReceptionsEnAttente, EN_ATTENTE,
} from "../transferts";

const t = (dest, statut = EN_ATTENTE) => ({ id: dest + statut, dest_id: dest, statut });

describe("CE QUI ATTEND D'ÊTRE RÉCEPTIONNÉ", () => {
  const lot = [t("b1"), t("b2"), t("b3"), t("b1", "recu"), t("b2", "annule")];

  it("sur une boutique : ce qui m'attend, moi", () => {
    expect(compterReceptionsEnAttente(lot, { boutiqueId: "b1" })).toBe(1);
  });

  it("EN VUE GLOBALE : TOUT CE QUI ATTEND, OÙ QUE CE SOIT", () => {
    /* Le défaut corrigé. La pastille comptait toujours la boutique active,
       même en vue globale où l'écran liste tout : elle pouvait afficher 1
       pendant que trois transferts dormaient ailleurs. De la marchandise
       sortie d'un stock et pas encore entrée dans l'autre, sans alerte. */
    expect(compterReceptionsEnAttente(lot, { boutiqueId: "b1", vueGlobale: true })).toBe(3);
  });

  it("seul « en attente » compte — ni reçu, ni annulé", () => {
    /* Un transfert reçu n'attend plus rien, et la cloche doit retomber. */
    expect(receptionsEnAttente(lot, { vueGlobale: true }).every(x => x.statut === EN_ATTENTE)).toBe(true);
  });

  it("sans boutique et hors vue globale, on n'invente rien", () => {
    /* Au chargement, `boutiqueActive` est encore nul. Annoncer un chiffre
       à cet instant serait annoncer celui d'une boutique inconnue. */
    expect(compterReceptionsEnAttente(lot, {})).toBe(0);
    expect(compterReceptionsEnAttente(lot, { boutiqueId: null })).toBe(0);
  });

  it("une liste vide ne casse pas le compte", () => {
    expect(compterReceptionsEnAttente()).toBe(0);
    expect(compterReceptionsEnAttente(null, { vueGlobale: true })).toBe(0);
  });

  it("LA PASTILLE ET L'ÉCRAN LISENT LA MÊME DÉFINITION", () => {
    /* Le cœur de la correction : deux calculs pour une question, c'est
       comme ça que la pastille des crédits a menti pendant des jours. */
    const app = readFileSync("src/App.jsx", "utf8");
    const ecran = readFileSync("src/components/Transferts.jsx", "utf8");
    expect(app).toMatch(/compterReceptionsEnAttente\(transferts,/);
    expect(app).toMatch(/vueGlobale/);
    expect(ecran).toMatch(/receptionsEnAttente\(transferts,/);
    // Plus personne ne refait le filtre dans son coin.
    expect(app).not.toMatch(/transferts\.filter\(t => t\.dest_id/);
    expect(ecran).not.toMatch(/transferts\.filter\(t => t\.statut === "en_attente"\)/);
  });
});

/* ─────────────────────────────────────────────────────────────
   DEUX TÉLÉPHONES SUR LE MÊME ARTICLE

   Dans ses trois boutiques vivantes il y a deux à trois employés.
   Une écriture de stock calculée à partir de la valeur lue à
   l'affichage écrase le geste de l'autre : le vendeur vend 2, le
   patron transfère 3, et le stock ne retient qu'une des deux
   opérations. Sans un mot.

   `retirerDuStock` et `rendreAuStock` relisent le stock et n'écrivent
   que si la ligne n'a pas bougé (`.eq("stock", actuel)`), avec cinq
   tentatives. C'est le chemin que la vente emprunte depuis toujours ;
   il est maintenant le seul chemin pour tous les mouvements.
   ───────────────────────────────────────────────────────────── */
describe("TOUS LES MOUVEMENTS DE STOCK PASSENT PAR LE CHEMIN VERROUILLÉ", () => {
  /* Les seules écritures directes encore admises, et pourquoi.
     Toute AUTRE écriture directe fera tomber ce test — c'est le but. */
  const TOLERES = {
    "operations.js": "c'est lui qui porte le verrou",
    // L'inventaire POSE la vérité comptée : écraser est tout l'objet du
    // geste. Relire et refuser contredirait le commerçant qui vient de
    // compter ses articles à la main.
    "Inventaire.jsx": "le comptage physique fait autorité",
    /* Les annulations bornent à zéro (`Math.max(0, …)`) au lieu d'échouer :
       annuler une vente dont le stock est déjà reparti doit RESTER
       possible. Passer par le chemin verrouillé les ferait refuser, et le
       patron ne pourrait plus corriger une erreur. C'est un choix, pas un
       oubli — et il est borné à ces deux fichiers. */
    "App.jsx": "annulations bornées à zéro",
    "annulerEntree.js": "annulation bornée à zéro",
  };

  const fichiers = [
    ...readdirSync("src").filter(f => f.endsWith(".js")).map(f => `src/${f}`),
    ...readdirSync("src/components").filter(f => f.endsWith(".jsx")).map(f => `src/components/${f}`),
  ];

  it("aucun écran n'écrit le stock à partir de la valeur affichée", () => {
    const coupables = fichiers.filter((f) => {
      const nom = f.split("/").pop();
      if (TOLERES[nom]) return false;
      const src = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
      return /\.update\(\{\s*stock:/.test(src);
    });
    expect(coupables, `écriture de stock non protégée dans : ${coupables.join(", ")}`)
      .toEqual([]);
  });

  it("les écrans de mouvement appellent bien les fonctions verrouillées", () => {
    const attendus = {
      "src/components/Transferts.jsx": /retirerDuStock|rendreAuStock/,
      "src/components/MouvementsStock.jsx": /retirerDuStock/,
      "src/components/Fournisseurs.jsx": /rendreAuStock/,
      "src/components/BonsCommande.jsx": /rendreAuStock/,
    };
    for (const [f, motif] of Object.entries(attendus)) {
      expect(readFileSync(f, "utf8"), f).toMatch(motif);
    }
  });

  it("LE VERROU EST BIEN UN VERROU, PAS UNE RELECTURE", () => {
    /* Relire sans verrouiller ne sert à rien : entre la lecture et
       l'écriture, l'autre téléphone a le temps d'écrire. C'est la clause
       `.eq("stock", actuel)` qui refuse l'écriture si la ligne a bougé,
       et la boucle qui recommence alors. */
    const ops = readFileSync("src/operations.js", "utf8");
    for (const fn of ["retirerDuStock", "rendreAuStock"]) {
      const i = ops.indexOf(`export const ${fn}`);
      expect(i, fn).toBeGreaterThan(-1);
      const corps = ops.slice(i, i + 900);
      expect(corps, fn).toMatch(/\.eq\("stock", actuel\)/);
      expect(corps, fn).toMatch(/for \(let i = 0; i < essais/);
    }
    // Et le retrait refuse plutôt que de descendre sous zéro.
    const i = ops.indexOf("export const retirerDuStock");
    expect(ops.slice(i, i + 900)).toMatch(/actuel < qte/);
  });

  it("le transfert annulé REND sa quantité au lieu de réécrire un total", () => {
    /* Si une vente est passée entre le départ et l'échec, réécrire la
       valeur d'avant ressusciterait les unités vendues. On défait son
       propre geste, pas celui des autres. */
    const src = readFileSync("src/components/Transferts.jsx", "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    expect(src).toMatch(/rendreAuStock\(produitSel\.id, qte\)/);
    expect(src).not.toMatch(/stock: produitSel\.stock\b/);
  });
});

describe("EFFACER TOUT L'HISTORIQUE DIT CE QU'IL FAIT", () => {
  const SRC = readFileSync("src/components/Historique.jsx", "utf8");

  it("il annonce COMBIEN d'opérations partent", () => {
    /* « Tout l'historique » ne veut rien dire ; « 1 840 opérations »
       arrête la main. */
    expect(SRC).toMatch(/\{historique\.length\} opération/);
    expect(SRC).toMatch(/Effacer les \{historique\.length\} opérations/);
  });

  it("IL PRÉVIENT QUE LE STOCK NE SERA PAS CORRIGÉ", () => {
    /* Le piège vicieux : après coup, le stock montre des articles
       qu'aucune opération n'explique, et les livres ne retombent plus
       jamais juste. */
    expect(SRC).toMatch(/stock ne sera pas corrigé/i);
  });

  it("il dit que c'est définitif et qu'il n'y a pas de sauvegarde", () => {
    expect(SRC).toMatch(/définitif/i);
    expect(SRC).toMatch(/aucune sauvegarde automatique/i);
  });

  it("il avertit que le filtre affiché ne protège rien", () => {
    /* Avec un filtre de date posé, on croirait n'effacer que ce qu'on
       voit. Tout part. */
    expect(SRC).toMatch(/ne protège rien/);
  });

  it("et le bouton qui garde les données est aussi visible que celui qui efface", () => {
    expect(SRC).toMatch(/>\s*Garder\s*</);
  });
});
