/* LE STOCK BAISSE À LA LIVRAISON, PAS À LA VENTE.

   Un commerçant a signalé le 18 déc. 2026 que son stock ne bougeait pas
   quand il faisait un bon de vente. C'était exact : l'écran Documents
   n'écrivait que dans la table des documents — ni stock, ni historique.
   Ce n'était pas une panne, ça n'avait jamais été branché.

   La règle, posée par le patron, suit la réalité physique de la boutique :

     · le DEVIS ne vend rien ;
     · le BON DE VENTE est un engagement — la marchandise est encore sur
       l'étagère, le client ne l'a pas emportée ;
     · le BON DE LIVRAISON constate son départ. C'est lui, et lui seul, qui
       fait baisser le stock.

   Deux dangers gardés ici. Sortir le stock DEUX FOIS pour une seule
   marchandise — en reconvertissant, en recliquant, ou en rejouant après
   une coupure. Et le sortir alors que le document n'existe pas. */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { readFileSync } from "node:fs";

const etat = { stocks: {}, inserts: [], majStock: [], refusDoublon: false, echecStock: false };

vi.mock("../supabase", () => ({
  supabase: {
    from: (table) => {
      const b = {};
      for (const m of ["select", "ilike", "order", "limit", "in", "is"]) b[m] = () => b;
      b.eq = (col, val) => { if (col === "id") b._id = val; return b; };
      b.maybeSingle = async () =>
        table === "produits" && b._id
          ? { data: { stock: etat.stocks[b._id] }, error: null }
          : { data: null, error: null };
      b.single = async () => ({ data: null, error: null });
      b.insert = (row) => {
        if (table === "historique" && etat.refusDoublon) {
          const e = { code: "23505", message: "doublon" };
          return { select: async () => ({ error: e }), then: (r) => Promise.resolve({ error: e }).then(r) };
        }
        etat.inserts.push({ table, row });
        return { select: async () => ({ data: [{ id: 1 }], error: null }),
                 then: (r) => Promise.resolve({ error: null }).then(r) };
      };
      b.update = (row) => {
        const u = { _id: null };
        for (const m of ["in", "is"]) u[m] = () => u;
        u.eq = (col, val) => { if (col === "id") u._id = val; return u; };
        const resoudre = () => {
          if (table !== "produits") return { data: [{ id: 1 }], error: null };
          etat.majStock.push(row);
          if (etat.echecStock) return { data: [], error: null };
          // L'écriture réussie déplace vraiment le stock : la relecture
          // suivante doit voir la nouvelle valeur, comme en base.
          if (u._id) etat.stocks[u._id] = row.stock;
          return { data: [{ id: 1 }], error: null };
        };
        u.select = async () => resoudre();
        u.then = (r) => Promise.resolve(resoudre()).then(r);
        return u;
      };
      return b;
    },
  },
}));

// retirerDuStock relit le stock par id : on le sert depuis l'état du test.
vi.mock("../theme", async (orig) => ({ ...(await orig()), heure: () => "10:00" }));

import { sortirStockDocument, rendreStockDocument, lignesSuivies } from "../operations";

const PRODUITS = [
  { id: "p1", nom: "Pneu", stock: 10, prix_achat: 5000 },
  { id: "p2", nom: "Batterie", stock: 4, prix_achat: 20000 },
];

const DOC = (type, lignes) => ({
  id: "d1", numero: `${type === "bon_livraison" ? "BL" : "BV"}-001`, type, date: "2026-12-18", lignes,
});

beforeEach(() => {
  etat.inserts = []; etat.majStock = []; etat.refusDoublon = false; etat.echecStock = false;
  etat.stocks = { p1: 10, p2: 4 };
});

describe("quelles lignes d'un document sont suivies en stock", () => {
  it("retrouve l'article par son nom", () => {
    const s = lignesSuivies(DOC("bon_livraison", [{ nom: "Pneu", qte: 2, pu: 8000 }]), PRODUITS);
    expect(s).toHaveLength(1);
    expect(s[0].produit.id).toBe("p1");
  });

  it("IGNORE les lignes libres : transport, main d'œuvre", () => {
    /* Elles ne correspondent à aucun article — c'est voulu, elles ne sont
       pas du stock. */
    const s = lignesSuivies(DOC("bon_livraison", [
      { nom: "Transport", qte: 1, pu: 2000 },
      { nom: "Pneu", qte: 1, pu: 8000 },
    ]), PRODUITS);
    expect(s.map(x => x.ligne.nom)).toEqual(["Pneu"]);
  });

  it("retrouve l'article malgré la casse et les accents", () => {
    // La base compare avec ilike : « pneu » et « Pneu » sont le même article.
    const s = lignesSuivies(DOC("bon_livraison", [{ nom: "  pneu ", qte: 1, pu: 8000 }]), PRODUITS);
    expect(s).toHaveLength(1);
  });

  it("ignore une ligne de quantité nulle", () => {
    const s = lignesSuivies(DOC("bon_livraison", [{ nom: "Pneu", qte: 0, pu: 8000 }]), PRODUITS);
    expect(s).toHaveLength(0);
  });
});

describe("un bon de livraison sort le stock", () => {
  it("retire la quantité de chaque article suivi", async () => {
    const r = await sortirStockDocument({
      doc: DOC("bon_livraison", [{ nom: "Pneu", qte: 2, pu: 8000 }]),
      produits: PRODUITS, boutiqueId: "b1", monNom: "Patron",
    });
    expect(r.ok).toBe(true);
    expect(etat.majStock.some(m => m.stock === 8)).toBe(true); // 10 − 2
  });

  it("écrit le mouvement au journal, avec le numéro du document", async () => {
    await sortirStockDocument({
      doc: DOC("bon_livraison", [{ nom: "Pneu", qte: 2, pu: 8000 }]),
      produits: PRODUITS, boutiqueId: "b1", monNom: "Patron",
    });
    const j = etat.inserts.find(i => i.table === "historique");
    expect(j).toBeTruthy();
    expect(j.row.texte).toMatch(/BL-001/);
    expect(j.row.op_id).toBe("doc_d1");
  });

  it("N'ENTRE PAS DANS LA RECETTE DU JOUR : c'est un mouvement de stock", async () => {
    /* Un bon de livraison ne dit rien de l'argent reçu. L'écrire comme un
       encaissement ferait entrer en caisse de l'argent qui n'est pas arrivé. */
    await sortirStockDocument({
      doc: DOC("bon_livraison", [{ nom: "Pneu", qte: 2, pu: 8000 }]),
      produits: PRODUITS, boutiqueId: "b1", monNom: "Patron",
    });
    const j = etat.inserts.find(i => i.table === "historique");
    expect(j.row.montant).toBe(0);
    expect(j.row.benefice_etabli).toBe(0);
  });

  it("un document sans article suivi ne touche à rien", async () => {
    const r = await sortirStockDocument({
      doc: DOC("bon_livraison", [{ nom: "Transport", qte: 1, pu: 2000 }]),
      produits: PRODUITS, boutiqueId: "b1", monNom: "Patron",
    });
    expect(r.rien).toBe(true);
    expect(etat.majStock).toHaveLength(0);
    expect(etat.inserts).toHaveLength(0);
  });
});

describe("le stock ne sort jamais deux fois pour un même document", () => {
  it("SI LA BASE REFUSE LE DOUBLON, le stock retiré est RENDU", async () => {
    /* L'index unique de la migration 51 refuse un deuxième mouvement avec le
       même numéro d'opération. Sans ce rattrapage, le stock aurait baissé
       une deuxième fois alors que le journal, lui, refusait la ligne. */
    etat.refusDoublon = true;
    const r = await sortirStockDocument({
      doc: DOC("bon_livraison", [{ nom: "Pneu", qte: 2, pu: 8000 }]),
      produits: PRODUITS, boutiqueId: "b1", monNom: "Patron",
    });
    expect(r.deja).toBe(true);
    // Retiré (10 → 8) PUIS rendu (8 → 10) : le solde final est intact.
    expect(etat.majStock.map(m => m.stock)).toEqual([8, 10]);
  });
});

describe("rien à moitié fait", () => {
  it("si un article échoue, ce qui a déjà été retiré est rendu", async () => {
    etat.echecStock = true;
    const r = await sortirStockDocument({
      doc: DOC("bon_livraison", [{ nom: "Pneu", qte: 2, pu: 8000 }]),
      produits: PRODUITS, boutiqueId: "b1", monNom: "Patron",
    });
    expect(r.ok).toBe(false);
    expect(r.err).toMatch(/Pneu/);
    // Aucun mouvement de journal : pas de sortie fantôme.
    expect(etat.inserts.filter(i => i.table === "historique")).toHaveLength(0);
  });
});

describe("supprimer un bon de livraison rend le stock", () => {
  it("remet la quantité de chaque article", async () => {
    const r = await rendreStockDocument({
      doc: DOC("bon_livraison", [{ nom: "Pneu", qte: 2, pu: 8000 }]),
      produits: PRODUITS,
    });
    expect(r.ok).toBe(true);
    expect(etat.majStock.some(m => m.stock === 12)).toBe(true); // 10 + 2
  });

  it("et nomme les articles dont le stock n'a pas pu revenir", async () => {
    etat.echecStock = true;
    const r = await rendreStockDocument({
      doc: DOC("bon_livraison", [{ nom: "Pneu", qte: 2, pu: 8000 }]),
      produits: PRODUITS,
    });
    expect(r.ok).toBe(false);
    expect(r.rates).toEqual(["Pneu"]);
  });
});

/* LA RÈGLE ELLE-MÊME, VERROUILLÉE SUR L'ÉCRAN.

   Le choix de QUEL document fait bouger le stock est une décision de métier,
   pas un détail technique : la marchandise reste sur l'étagère tant qu'elle
   n'est pas livrée. Si quelqu'un remet un jour le bon de vente dans la
   liste, le stock baisserait à la commande, puis une seconde fois à la
   livraison — deux fois pour une seule marchandise. */
describe("seule la livraison fait bouger le stock", () => {
  /* ON LIT LE CODE SANS SES COMMENTAIRES — 24 décembre 2026.

     Ce garde découpait une fenêtre de caractères à partir de
     `enregistrer` pour vérifier que le stock sort APRÈS l'écriture. Un
     commentaire ajouté dans cette fonction a poussé
     `sortirStockDocument` hors de la fenêtre, et le test est tombé
     alors que l'ordre du code n'avait pas changé d'une ligne.

     Quatrième fois ce mois-ci qu'un garde se fâche contre un
     commentaire. Un test qui punit le fait d'expliquer son code finit
     par faire supprimer les explications. */
  const src = () => readFileSync("src/components/Documents.jsx", "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

  it("le bon de livraison est le SEUL document qui sort le stock", () => {
    expect(src()).toMatch(/const SORT_LE_STOCK = \["bon_livraison"\];/);
  });

  it("une conversion sort le stock seulement en ARRIVANT à une livraison", () => {
    /* Devis → livraison et bon de vente → livraison doivent le sortir.
       Livraison → bon de vente ne doit pas : la marchandise est déjà partie. */
    expect(src()).toMatch(
      /SORT_LE_STOCK\.includes\(nouveauType\) && !SORT_LE_STOCK\.includes\(doc\.type\)/
    );
  });

  const corps = (depart) => {
    const s = src();
    const i = s.indexOf(depart);
    expect(i).toBeGreaterThan(-1);
    return s.slice(i, i + 6000);
  };

  it("le stock ne sort qu'APRÈS que le document existe", () => {
    // L'inverse laisserait du stock retiré pour un document inexistant.
    const b = corps("const enregistrer = async");
    const iEcrit = b.indexOf("await ecrire(num)");
    const iSort = b.indexOf("sortirStockDocument");
    expect(iEcrit).toBeGreaterThan(-1);
    expect(iSort).toBeGreaterThan(-1);
    expect(iEcrit).toBeLessThan(iSort);
  });

  it("et il ne revient qu'APRÈS que la suppression a réussi", () => {
    const b = corps("const supprimer = async");
    const iSuppr = b.indexOf('from("documents").delete()');
    const iRendre = b.indexOf("rendreStockDocument");
    expect(iSuppr).toBeGreaterThan(-1);
    expect(iRendre).toBeGreaterThan(-1);
    expect(iRendre).toBeGreaterThan(iSuppr);
  });
});

/* LE STOCK VISE LA BONNE FICHE, MÊME APRÈS UN RENOMMAGE.

   Les lignes d'un document ne gardaient que le nom de l'article, donc le
   stock se retrouvait par le nom. Fiable depuis qu'un article ne peut plus
   porter celui d'un autre — mais si le commerçant RENOMME l'article après sa
   livraison, le lien se perd et le stock ne revient pas quand il supprime le
   bon. On enregistre donc l'identifiant, en gardant le nom comme repli pour
   les documents déjà créés et pour les lignes libres. */
describe("l'article est retrouvé par son identifiant avant son nom", () => {
  it("suit l'identifiant même si le nom a changé depuis", () => {
    const doc = DOC("bon_livraison", [{ nom: "Pneu (ancien nom)", qte: 1, pu: 8000, produitId: "p1" }]);
    const s = lignesSuivies(doc, PRODUITS);
    expect(s).toHaveLength(1);
    expect(s[0].produit.id).toBe("p1");
  });

  it("retombe sur le nom pour les documents d'avant", () => {
    // Aucun produitId : c'est le cas de tous les documents déjà en base.
    const s = lignesSuivies(DOC("bon_livraison", [{ nom: "Pneu", qte: 1, pu: 8000 }]), PRODUITS);
    expect(s[0].produit.id).toBe("p1");
  });

  it("un identifiant qui ne correspond à rien retombe sur le nom", () => {
    const doc = DOC("bon_livraison", [{ nom: "Pneu", qte: 1, pu: 8000, produitId: "supprime" }]);
    expect(lignesSuivies(doc, PRODUITS)[0].produit.id).toBe("p1");
  });
});

describe("la conversion ne peut plus annoncer un succès sans bouger le stock", () => {
  /* ON LIT LE CODE SANS SES COMMENTAIRES — 24 décembre 2026.

     Ce garde découpait une fenêtre de caractères à partir de
     `enregistrer` pour vérifier que le stock sort APRÈS l'écriture. Un
     commentaire ajouté dans cette fonction a poussé
     `sortirStockDocument` hors de la fenêtre, et le test est tombé
     alors que l'ordre du code n'avait pas changé d'une ligne.

     Quatrième fois ce mois-ci qu'un garde se fâche contre un
     commentaire. Un test qui punit le fait d'expliquer son code finit
     par faire supprimer les explications. */
  const src = () => readFileSync("src/components/Documents.jsx", "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

  it("l'insertion rend le document : plus de relecture pour le retrouver", () => {
    /* La relecture pouvait rater — réseau, filtre — et alors aucun stock ne
       bougeait pendant que le message annonçait la conversion réussie. */
    const s = src();
    expect(s).toMatch(/const \{ data: cree, error: errNouveau \}/);
    expect(s).not.toMatch(/eq\("numero", numero\)\.maybeSingle\(\)/);
  });

  it("et si le document manque quand même, l'écran le DIT", () => {
    expect(src()).toMatch(/le stock n'a PAS pu être sorti/);
  });

  it("l'identifiant de l'article est enregistré dans les lignes", () => {
    expect(src()).toMatch(/l\.produitId \? \{ produitId: l\.produitId \}/);
  });
});
