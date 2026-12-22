/* LE BON D'INVENTAIRE IMPRIMABLE.

   Ce que ces tests protègent, dans l'ordre d'importance :

   1. LE COMPTAGE À L'AVEUGLE. Si le stock théorique s'imprime par
      inadvertance, celui qui compte confirme au lieu de compter, et
      l'inventaire ne mesure plus rien. C'est le garde central.
   2. LES ARTICLES À ZÉRO RESTENT SUR LA FEUILLE. Ce sont justement ceux
      qu'il faut aller voir : en trouver trois en rayon révèle une sortie
      saisie en trop.
   3. L'ÉCHAPPEMENT. Un nom d'article contenant du code s'exécuterait dans
      la fenêtre d'impression, au même domaine que l'application. */
import { describe, it, expect } from "vitest";
import {
  grouperParCategorie, corpsBonInventaire, SANS_CATEGORIE,
} from "../bonInventaire";

const PRODUITS = [
  { id: "1", nom: "Patin CD110", categorie: "Freinage", stock: 50, reference: "PC110" },
  { id: "2", nom: "Batterie 12V", categorie: "Électricité", stock: 0 },
  { id: "3", nom: "Ampoule", categorie: "Électricité", stock: 7 },
  { id: "4", nom: "Divers", stock: 3 },
];

const BOUTIQUE = { nom: "Boutique Issia" };
const corps = (o = {}) => corpsBonInventaire({ produits: PRODUITS, boutique: BOUTIQUE, ...o });

describe("Le comptage à l'aveugle", () => {
  it("LE STOCK THÉORIQUE N'EST PAS IMPRIMÉ PAR DÉFAUT", () => {
    /* LE garde central. Sans lui, la feuille porte la réponse et celui
       qui compte se contente de la recopier. */
    const html = corps();
    expect(html).not.toMatch(/Théorique/);
    expect(html).not.toMatch(/>50</);
  });

  it("mais la feuille EXPLIQUE pourquoi le chiffre manque", () => {
    /* Sans un mot d'explication, le commerçant croit à un bug et
       réimprime avec le théorique — ou renonce à la feuille. */
    const html = corps();
    expect(html).toMatch(/aveugle/i);
    expect(html).toMatch(/Comptez ce que vous voyez/i);
  });

  it("le théorique s'imprime SI ON LE DEMANDE, avec son avertissement", () => {
    const html = corps({ avecTheorique: true });
    expect(html).toMatch(/Théorique/);
    expect(html).toMatch(/>50</);
    expect(html).toMatch(/tendance à le recopier/i);
  });

  it("la case « Compté » est toujours vide, même avec le théorique", () => {
    /* Une case pré-remplie serait pire que tout. */
    expect(corps()).toMatch(/<td class="compte"><\/td>/);
    expect(corps({ avecTheorique: true })).toMatch(/<td class="compte"><\/td>/);
  });
});

describe("Ce qui figure sur la feuille", () => {
  it("LES ARTICLES À ZÉRO RESTENT", () => {
    /* Les retirer, c'est décider à l'avance qu'ils ont raison d'être à
       zéro. En trouver trois en rayon est une information qui vaut de
       l'argent. */
    expect(corps()).toMatch(/Batterie 12V/);
  });

  it("une colonne « Remarque » pour « carton ouvert », « abîmé »", () => {
    expect(corps()).toMatch(/Remarque/);
    expect(corps()).toMatch(/<td class="note"><\/td>/);
  });

  it("de quoi signer : qui a compté, qui a vérifié, quand", () => {
    /* Un inventaire sans nom dessus ne vaut rien le jour où il y a un
       écart à expliquer. */
    const html = corps();
    expect(html).toMatch(/Compté par/);
    expect(html).toMatch(/Vérifié par/);
  });

  it("la boutique et la date sont dessus", () => {
    const html = corps({ date: new Date("2026-12-22T10:00:00") });
    expect(html).toMatch(/Boutique Issia/);
    expect(html).toMatch(/22 décembre 2026/);
  });

  it("un catalogue vide ne produit pas une feuille trompeuse", () => {
    const html = corpsBonInventaire({ produits: [], boutique: BOUTIQUE });
    expect(html).toMatch(/Aucun article à compter/);
  });
});

describe("Le rangement par rayon", () => {
  it("groupe par catégorie et trie les noms", () => {
    const g = grouperParCategorie(PRODUITS);
    const elec = g.find(x => x.categorie === "Électricité");
    expect(elec.articles.map(a => a.nom)).toEqual(["Ampoule", "Batterie 12V"]);
  });

  it("« Sans catégorie » FINIT LA FEUILLE", () => {
    /* C'est le fourre-tout, pas un rayon : il n'envoie personne nulle part.
       Le mettre en tête ferait commencer l'inventaire par le désordre. */
    const g = grouperParCategorie(PRODUITS);
    expect(g[g.length - 1].categorie).toBe(SANS_CATEGORIE);
  });

  it("AUCUN ARTICLE N'EST PERDU NI COMPTÉ DEUX FOIS", () => {
    const total = grouperParCategorie(PRODUITS)
      .reduce((s, g) => s + g.articles.length, 0);
    expect(total).toBe(PRODUITS.length);
  });

  it("une catégorie par page, pour que deux personnes comptent ensemble", () => {
    const html = corps();
    expect((html.match(/class="bloc"/g) || []).length).toBe(3);
  });

  it("chaque rayon annonce son nombre d'articles", () => {
    expect(corps()).toMatch(/Électricité.*2 article\(s\)/s);
  });
});

describe("L'échappement", () => {
  it("UN NOM D'ARTICLE NE PEUT PAS EXÉCUTER DE CODE", () => {
    /* La fenêtre d'impression tourne au même domaine que l'application,
       donc avec la session du patron. */
    const html = corpsBonInventaire({
      produits: [{ id: "x", nom: '<img src=x onerror="alert(1)">', categorie: "A" }],
      boutique: BOUTIQUE,
    });
    expect(html).not.toMatch(/<img src=x/);
    expect(html).toMatch(/&lt;img/);
  });

  it("et un nom de catégorie non plus", () => {
    const html = corpsBonInventaire({
      produits: [{ id: "x", nom: "A", categorie: "<script>x</script>" }],
      boutique: BOUTIQUE,
    });
    expect(html).not.toMatch(/<script>x/);
  });

  it("ni le nom de la boutique", () => {
    const html = corpsBonInventaire({
      produits: PRODUITS, boutique: { nom: "<script>vol()</script>" },
    });
    expect(html).not.toMatch(/<script>vol/);
  });
});
