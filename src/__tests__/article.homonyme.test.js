/* DEUX ARTICLES DU MÊME NOM — 28 décembre 2026.

   `maybeSingle()` ÉCHOUE quand deux lignes correspondent. Dix-huit
   appels ne récupéraient que `data` et jetaient l'erreur : la correction
   de stock était sautée en silence, ou une TROISIÈME ligne du même nom
   était insérée. Un client rendait un article, le stock ne revenait
   jamais, et l'écran affichait « ✅ ».

   Ces tests gardent la règle : on ne devine pas lequel des deux articles
   reçoit la marchandise — on refuse et on dit quoi corriger. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import fs from "node:fs";
import path from "node:path";

const etat = { lignes: [], erreur: null, inserts: [], updates: [] };

vi.mock("../supabase", () => ({
  supabase: {
    from: (table) => {
      const b = {};
      b._filtres = {};
      b.select = () => b;
      b.eq = (col, val) => { b._filtres[col] = val; return b; };
      b.ilike = (col, val) => { b._filtres[col] = String(val || "").replace(/\\/g, ""); return b; };
      b.order = () => b; b.in = () => b; b.gte = () => b; b.limit = () => b;
      /* `retirerDuStock` relit l'article par son id avec maybeSingle() :
         le simulateur doit le rendre, sinon la vente échoue sur
         « produit introuvable » pour une raison qui n'est pas celle du
         test. */
      b.maybeSingle = async () => {
        if (table === "produits" && b._filtres.id) {
          return { data: etat.lignes.find(p => p.id === b._filtres.id) || null, error: null };
        }
        return { data: null, error: null };
      };
      b.single = async () => ({ data: { id: 1 }, error: null });
      b.insert = (row) => {
        etat.inserts.push({ table, row });
        const r = { data: [{ id: 1 }], error: null };
        return { select: () => ({ single: async () => r, then: (f) => Promise.resolve(r).then(f) }),
                 then: (f) => Promise.resolve(r).then(f) };
      };
      b.update = (row) => {
        etat.updates.push({ table, row });
        const u = { eq: () => u, in: () => u, select: async () => ({ data: [{ id: 1 }], error: null }),
                    then: (f) => Promise.resolve({ error: null }).then(f) };
        return u;
      };
      b.then = (f) => {
        if (table === "produits") {
          let lignes = etat.lignes;
          // On imite la vraie base : l'id et la marque filtrent pour de bon.
          if (b._filtres.id) lignes = lignes.filter(p => p.id === b._filtres.id);
          if (b._filtres.marque) {
            const m = String(b._filtres.marque).toLowerCase();
            lignes = lignes.filter(p => String(p.marque || "").toLowerCase() === m);
          }
          return Promise.resolve({ data: lignes, error: etat.erreur }).then(f);
        }
        return Promise.resolve({ data: [], error: null }).then(f);
      };
      return b;
    },
  },
}));

import { trouverArticle, trouverArticleParNom, raisonIntrouvable } from "../articleParNom";
import { ecrireOperation } from "../operations";

const ARTICLE = { id: "p1", nom: "CASQUE SONLINK", stock: 10, prix_achat: 3000, prix_vente: 5000 };

beforeEach(() => {
  etat.lignes = []; etat.erreur = null; etat.inserts = []; etat.updates = [];
});

describe("retrouver un article par son nom", () => {
  it("le rend quand il est seul", async () => {
    etat.lignes = [ARTICLE];
    const r = await trouverArticleParNom("b1", "CASQUE SONLINK");
    expect(r.produit?.id).toBe("p1");
    expect(r.plusieurs).toBe(false);
    expect(r.erreur).toBe(null);
  });

  it("dit « plusieurs » au lieu de dire « rien »", async () => {
    // C'est TOUT le défaut : deux lignes se lisaient « article inconnu ».
    etat.lignes = [ARTICLE, { ...ARTICLE, id: "p2" }];
    const r = await trouverArticleParNom("b1", "CASQUE SONLINK");
    expect(r.plusieurs).toBe(true);
    expect(r.produit).toBe(null);
  });

  it("distingue l'absence de l'ambiguïté", async () => {
    etat.lignes = [];
    const r = await trouverArticleParNom("b1", "INCONNU");
    expect(r.produit).toBe(null);
    expect(r.plusieurs).toBe(false);
    expect(r.erreur).toBe(null);
  });

  it("remonte une panne de lecture au lieu de l'avaler", async () => {
    etat.erreur = { message: "réseau coupé" };
    const r = await trouverArticleParNom("b1", "CASQUE SONLINK");
    expect(r.erreur).toBe("réseau coupé");
    expect(r.produit).toBe(null);
  });

  it("ne lit rien sans boutique ni nom", async () => {
    etat.lignes = [ARTICLE];
    expect((await trouverArticleParNom(null, "CASQUE")).produit).toBe(null);
    expect((await trouverArticleParNom("b1", "   ")).produit).toBe(null);
  });
});

describe("expliquer l'échec en français de commerçant", () => {
  it("ne dit rien quand l'article est trouvé", () => {
    expect(raisonIntrouvable({ produit: ARTICLE }, "CASQUE")).toBe(null);
  });

  it("nomme l'ambiguïté, et pas une absence", () => {
    const m = raisonIntrouvable({ produit: null, plusieurs: true }, "CASQUE");
    expect(m).toMatch(/deux articles portent ce nom/i);
    expect(m).not.toMatch(/absent/i);
  });

  it("nomme la panne de réseau", () => {
    const m = raisonIntrouvable({ produit: null, erreur: "réseau coupé" }, "CASQUE");
    expect(m).toMatch(/n'a pas répondu/i);
  });

  it("nomme l'absence réelle", () => {
    const m = raisonIntrouvable({ produit: null, plusieurs: false, erreur: null }, "CASQUE");
    expect(m).toMatch(/absent du catalogue/i);
  });
});

describe("une vente refuse d'avancer sur un nom ambigu", () => {
  it("refuse, et dit quoi corriger", async () => {
    etat.lignes = [ARTICLE, { ...ARTICLE, id: "p2" }];
    const r = await ecrireOperation(
      { action: "vente", lignes: [{ nom: "CASQUE SONLINK", quantite: 1, prixVente: 5000 }], modePaiement: "especes" },
      "b1", "Amadou");
    expect(r.ok).toBe(false);
    expect(r.err).toMatch(/[Dd]eux articles portent le nom/);
  });

  it("ne dit plus « introuvable » pour un article bien présent", async () => {
    etat.lignes = [ARTICLE, { ...ARTICLE, id: "p2" }];
    const r = await ecrireOperation(
      { action: "vente", lignes: [{ nom: "CASQUE SONLINK", quantite: 1, prixVente: 5000 }], modePaiement: "especes" },
      "b1", "Amadou");
    expect(r.err).not.toMatch(/introuvable/i);
  });

  it("n'écrit rien en base dans ce cas", async () => {
    etat.lignes = [ARTICLE, { ...ARTICLE, id: "p2" }];
    await ecrireOperation(
      { action: "vente", lignes: [{ nom: "CASQUE SONLINK", quantite: 1, prixVente: 5000 }], modePaiement: "especes" },
      "b1", "Amadou");
    expect(etat.inserts.filter(i => i.table === "historique")).toHaveLength(0);
  });
});

describe("une entrée de stock ne crée pas une ligne de plus", () => {
  it("refuse quand deux articles portent le nom", async () => {
    etat.lignes = [ARTICLE, { ...ARTICLE, id: "p2" }];
    const r = await ecrireOperation(
      { action: "stock", nom: "CASQUE SONLINK", quantite: 5, prixVente: 5000, prixAchat: 3000 },
      "b1", "Amadou");
    expect(r.ok).toBe(false);
    expect(r.err).toMatch(/[Dd]eux articles portent le nom/);
  });

  it("et surtout : n'insère AUCUN nouvel article", async () => {
    // Le doublon se multipliait à chaque réception : la branche
    // « article inconnu » insérait une ligne de plus.
    etat.lignes = [ARTICLE, { ...ARTICLE, id: "p2" }];
    await ecrireOperation(
      { action: "stock", nom: "CASQUE SONLINK", quantite: 5 },
      "b1", "Amadou");
    expect(etat.inserts.filter(i => i.table === "produits")).toHaveLength(0);
  });

  it("refuse aussi quand le catalogue ne répond pas", async () => {
    etat.erreur = { message: "réseau coupé" };
    const r = await ecrireOperation(
      { action: "stock", nom: "CASQUE SONLINK", quantite: 5 },
      "b1", "Amadou");
    expect(r.ok).toBe(false);
    expect(etat.inserts.filter(i => i.table === "produits")).toHaveLength(0);
  });
});

/* ══════════════════════════════════════════════════════════════
   LE MÊME NOM, DEUX MARQUES — 28 décembre 2026.

   Remarque du patron : « il y a des articles qui peuvent porter le même
   nom mais de marque différente. » Un PATIN SONLINK et un PATIN HAOJUE
   sont DEUX pièces, à deux prix, chez deux fournisseurs. Refuser la
   vente serait aussi faux que de prendre l'une pour l'autre.

   La sortie n'était pas de mieux deviner, mais d'arrêter de deviner :
   la saisie transmet déjà `produitId`, et chaque ligne de facture
   l'enregistre. Le code le jetait pour chercher le nom. */
describe("deux marques pour un même nom", () => {
  const SONLINK = { id: "p1", nom: "PATIN", marque: "SONLINK", stock: 10, prix_achat: 3000, prix_vente: 5000 };
  const HAOJUE = { id: "p2", nom: "PATIN", marque: "HAOJUE", stock: 4, prix_achat: 2000, prix_vente: 3500 };

  it("l'identifiant tranche, sans regarder le nom", async () => {
    etat.lignes = [SONLINK, HAOJUE];
    const r = await trouverArticle({ boutiqueId: "b1", id: "p2", nom: "PATIN" });
    expect(r.produit?.marque).toBe("HAOJUE");
    expect(r.plusieurs).toBe(false);
  });

  it("l'identifiant retrouve un article RENOMMÉ depuis la vente", async () => {
    // Aucune recherche par nom ne sait faire ça.
    etat.lignes = [{ ...SONLINK, nom: "PATIN AVANT CD110" }];
    const r = await trouverArticle({ boutiqueId: "b1", id: "p1", nom: "PATIN" });
    expect(r.produit?.id).toBe("p1");
  });

  it("à défaut d'identifiant, la marque départage", async () => {
    etat.lignes = [SONLINK, HAOJUE];
    const r = await trouverArticle({ boutiqueId: "b1", nom: "PATIN", marque: "HAOJUE" });
    expect(r.produit?.id).toBe("p2");
    expect(r.plusieurs).toBe(false);
  });

  it("sans identifiant NI marque, on refuse de choisir au hasard", async () => {
    etat.lignes = [SONLINK, HAOJUE];
    const r = await trouverArticle({ boutiqueId: "b1", nom: "PATIN" });
    expect(r.plusieurs).toBe(true);
    expect(r.produit).toBe(null);
  });

  it("le message parle de marque, puisque c'est elle qui manque", () => {
    const m = raisonIntrouvable({ produit: null, plusieurs: true }, "PATIN");
    expect(m).toMatch(/marques différentes/i);
  });

  it("un identifiant disparu du catalogue retombe sur le nom", async () => {
    // L'article a été supprimé depuis la vente : on ne déclare pas forfait.
    etat.lignes = [SONLINK];
    const r = await trouverArticle({ boutiqueId: "b1", id: "parti", nom: "PATIN" });
    expect(r.produit?.id).toBe("p1");
  });

  it("une vente avec identifiant passe malgré l'homonyme", async () => {
    etat.lignes = [SONLINK, HAOJUE];
    const r = await ecrireOperation(
      { action: "vente", lignes: [{ produitId: "p2", nom: "PATIN", quantite: 1, prixVente: 3500 }], modePaiement: "especes" },
      "b1", "Amadou");
    expect(r.ok).toBe(true);
  });

  it("une vente SANS identifiant sur un homonyme reste refusée", async () => {
    // Ligne ancienne ou saisie texte : on ne prend pas une marque pour l'autre.
    etat.lignes = [SONLINK, HAOJUE];
    const r = await ecrireOperation(
      { action: "vente", lignes: [{ nom: "PATIN", quantite: 1, prixVente: 3500 }], modePaiement: "especes" },
      "b1", "Amadou");
    expect(r.ok).toBe(false);
  });
});

describe("le catalogue et la facture gardent de quoi désambiguïser", () => {
  const lire = (f) => fs.readFileSync(path.join(process.cwd(), f), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

  it("le panneau de retour ne jette plus produitId", () => {
    // Il recopiait { nom, pu, qte } et perdait l'identifiant que la
    // facture portait : le retour repartait chercher par le nom.
    expect(lire("src/components/Historique.jsx")).toMatch(/produitId: l\.produitId/);
  });

  it("la vente cherche par identifiant avant le nom", () => {
    expect(lire("src/operations.js")).toMatch(/trouverArticle\(\{ boutiqueId: uid, id: l\.produitId/);
  });

  it("le catalogue accepte le même nom sous une autre marque", () => {
    const src = lire("src/components/Stock.jsx");
    // Le refus ne porte plus sur le nom seul, mais sur nom ET marque.
    expect(src).toMatch(/memeNom\.some\(p => \(p\.marque \|\| ""\)/);
  });
});
