/* LE PASSÉ D'UN ARTICLE.

   Ce calcul décide de commandes. Trois erreurs y coûteraient de l'argent :
     - compter un retour client comme une vente → on recommande un article
       qui est revenu sur l'étagère ;
     - ne rapprocher que sur l'identifiant → tout le passé d'avant le
       22 déc. 2026 disparaît, car les lignes n'avaient que le nom ;
     - donner un total au lieu d'un rythme → « 40 vendus » ne dit pas s'il
       faut commander ; « 40 en 30 jours, il reste 6 » le dit. */
import { describe, it, expect } from "vitest";
import { historiqueProduit, resumeProduit } from "../ficheProduit";

const BIDON = { id: "p1", nom: "Bidon 5L", stock: 6 };

const jours = (n) => new Date(Date.now() - n * 86400000).toISOString();

const OPS = [
  // Vente récente AVEC identifiant (après le 22 déc. 2026).
  { id: "o1", type: "vente", created_at: jours(2), vendeur: "Awa", numero_facture: "V-9",
    details_facture: { lignes: [{ produitId: "p1", nom: "Bidon 5L", quantite: 10, prixVente: 1500 }] } },
  // Vente ANCIENNE, sans identifiant : seul le nom la relie.
  { id: "o2", type: "vente", created_at: jours(10), vendeur: "Moussa",
    details_facture: { lignes: [{ nom: "bidon 5l  ", quantite: 20, prixVente: 1400 }] } },
  // Retour client : la marchandise revient.
  { id: "o3", type: "avoir", created_at: jours(5),
    details_facture: { lignes: [{ produitId: "p1", nom: "Bidon 5L", quantite: 4, prixVente: 1500 }] } },
  // Entrée en stock.
  { id: "o4", type: "ajout", created_at: jours(20),
    details_facture: { article: "Bidon 5L", quantite: 50, prixAchat: 1000 } },
  // Casse.
  { id: "o5", type: "sortie", created_at: jours(3),
    details_facture: { article: "Bidon 5L", quantite: 2, motif: "Casse" } },
  // Un AUTRE article : ne doit jamais apparaître.
  { id: "o6", type: "vente", created_at: jours(1),
    details_facture: { lignes: [{ produitId: "p9", nom: "Pneu", quantite: 7, prixVente: 9000 }] } },
];

describe("Rassembler le passé d'un article", () => {
  const evts = historiqueProduit(BIDON, OPS);

  it("réunit ventes, entrées, sorties et retours", () => {
    expect(evts.length).toBe(5);
  });

  it("LE PASSÉ D'AVANT L'IDENTIFIANT EST RETROUVÉ PAR LE NOM", () => {
    const ancienne = evts.find(e => e.id.startsWith("o2"));
    expect(ancienne).toBeTruthy();
    expect(ancienne.qte).toBe(-20);
  });

  it("et la casse et les espaces du nom n'y changent rien", () => {
    // « bidon 5l  » retrouve « Bidon 5L ».
    expect(evts.some(e => e.qte === -20)).toBe(true);
  });

  it("N'INVENTE RIEN : l'article du voisin n'entre pas", () => {
    expect(evts.some(e => e.id.includes("Pneu"))).toBe(false);
    expect(evts.some(e => e.qte === -7)).toBe(false);
  });

  it("le plus récent en premier", () => {
    const dates = evts.map(e => new Date(e.quand).getTime());
    expect(dates).toEqual([...dates].sort((a, b) => b - a));
  });

  it("une vente est négative, une entrée positive", () => {
    expect(evts.find(e => e.genre === "vente").qte).toBeLessThan(0);
    expect(evts.find(e => e.genre === "entree").qte).toBeGreaterThan(0);
  });

  it("sans article, rien — pas une erreur", () => {
    expect(historiqueProduit(null, OPS)).toEqual([]);
    expect(historiqueProduit(BIDON, [])).toEqual([]);
  });
});

describe("Ce qui décide d'une commande", () => {
  const evts = historiqueProduit(BIDON, OPS);
  const r = resumeProduit(BIDON, evts, 30);

  it("UN RETOUR N'EST PAS UNE VENTE", () => {
    expect(r.vendu).toBe(30);   // 10 + 20
    expect(r.rendu).toBe(4);
    expect(r.net).toBe(26);     // ce qui est VRAIMENT parti
  });

  it("compte la casse à part : ce n'est ni vendu ni en stock", () => {
    expect(r.perdu).toBe(2);
    expect(r.entre).toBe(50);
  });

  it("LE RYTHME, PAS LE TOTAL", () => {
    // 30 vendus sur 30 jours = 1 par jour.
    expect(r.parJour).toBeCloseTo(1, 5);
    // 6 en stock à 1 par jour = 6 jours.
    expect(r.joursRestants).toBe(6);
  });

  it("UN ARTICLE QUI NE BOUGE PAS NE DIT PAS « TRANQUILLE »", () => {
    /* joursRestants doit valoir null, pas l'infini : afficher un très
       grand nombre laisserait croire qu'on a de la marge, alors qu'un
       article immobile est de l'argent bloqué. */
    const mort = resumeProduit({ id: "x", nom: "Rien", stock: 40 }, [], 30);
    expect(mort.joursRestants).toBeNull();
    expect(mort.parJour).toBe(0);
  });

  it("la recette ne compte que ce qui a été vendu", () => {
    // 10 × 1500 + 20 × 1400 = 43 000
    expect(r.recette).toBe(43000);
  });

  it("garde la date du dernier mouvement", () => {
    expect(r.dernier).toBe(evts[0].quand);
  });
});

/* ========================================================================
   L'IDENTIFIANT ARRIVE-T-IL VRAIMENT JUSQU'À LA BASE ?

   Le 22 déc. 2026, j'ai d'abord ajouté `produitId` dans SaisieForm et
   annoncé que c'était fait. C'était faux : entre l'écran et la base,
   operations.js reconstruit les lignes au format {nom, qte, pu, total} et
   jetait l'identifiant au passage.

   Un garde structurel, parce que c'est une chaîne à trois maillons et
   qu'un seul qui lâche suffit à perdre l'information en silence.
   ======================================================================== */
import { readFileSync } from "fs";

describe("La chaîne qui porte l'identifiant jusqu'à la base", () => {
  it("L'ÉCRAN DE VENTE L'ENVOIE", () => {
    const src = readFileSync("src/components/SaisieForm.jsx", "utf8");
    expect(src).toMatch(/lignes:\s*panier\.map\(l => \(\{\s*produitId: l\.produitId/);
  });

  it("ET operations.js LE GARDE EN ÉCRIVANT", () => {
    /* C'est le maillon qui avait lâché. Il reconstruit les lignes : s'il
       oublie produitId, l'ajout côté écran ne sert à rien. */
    const src = readFileSync("src/operations.js", "utf8");
    const i = src.indexOf("const lignesFacture =");
    expect(i).toBeGreaterThan(-1);
    expect(src.slice(i, i + 200)).toMatch(/produitId:/);
  });

  it("et c'est l'article trouvé en base, pas celui que l'écran croyait vendre", () => {
    const src = readFileSync("src/operations.js", "utf8");
    const i = src.indexOf("const lignesFacture =");
    expect(src.slice(i, i + 200)).toMatch(/produitId: r\.produit\?\.id/);
  });

  it("LE NOM N'EST PAS SACRIFIÉ : le passé doit rester lisible", () => {
    /* Remplacer le nom par l'identifiant casserait toutes les ventes déjà
       enregistrées, et laisserait un identifiant mort sur les tickets des
       articles supprimés du catalogue. */
    const src = readFileSync("src/operations.js", "utf8");
    const i = src.indexOf("const lignesFacture =");
    expect(src.slice(i, i + 200)).toMatch(/nom: r\.nom/);
  });
});
