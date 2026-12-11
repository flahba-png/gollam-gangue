import { describe, it, expect, vi, beforeEach } from "vitest";

/* LA SAUVEGARDE EST LE DERNIER REMPART.

   Supabase, 11 déc. 2026, page Backups du projet : « Free Plan does not
   include project backups. » Les données des 13 commerçants — stock,
   ventes, clients, crédits — ne sont protégées QUE par ce fichier.

   La même nuit, le patron avait supprimé l'abonnement d'un client sans
   s'en rendre compte. C'était une ligne, on l'a retrouvée. La base
   entière, non.

   Cette fonction n'était couverte par aucun test. */

let tables = {};
let erreurs = new Set();
const appels = [];

vi.mock("../supabase", () => ({
  supabase: {
    from: (table) => ({
      select: () => ({
        in: () => ({
          range: async (debut, fin) => {
            appels.push({ table, debut, fin });
            if (erreurs.has(table)) return { data: null, error: { message: "refusé" } };
            return { data: (tables[table] || []).slice(debut, fin + 1), error: null };
          },
        }),
      }),
    }),
  },
}));

import { construireSauvegarde, messageSauvegarde, TABLES_SAUVEGARDE, PAR_TRANCHE } from "../sauvegarde";

const BOUTIQUES = [{ id: "b1", nom: "Quincaillerie" }];
const faireLignes = (n, prefixe = "l") =>
  Array.from({ length: n }, (_, i) => ({ id: `${prefixe}${i}`, boutique_id: "b1" }));

beforeEach(() => { tables = {}; erreurs = new Set(); appels.length = 0; });

describe("ce qui est emporté", () => {
  it("les clients du commerçant sont sauvegardés", async () => {
    /* Ils ne l'étaient PAS : quatre tables sur quatorze partaient.
       Le carnet d'adresses d'un commerçant, c'est son fonds de commerce. */
    tables.clients = faireLignes(3, "c");
    const s = await construireSauvegarde(BOUTIQUES, "x@y.z");
    expect(s.clients).toHaveLength(3);
  });

  it("les fournisseurs, les notes et les dettes aussi", async () => {
    for (const t of ["fournisseurs", "notes_client", "dettes_fournisseurs"]) tables[t] = faireLignes(2);
    const s = await construireSauvegarde(BOUTIQUES, "x@y.z");
    expect(s.fournisseurs).toHaveLength(2);
    expect(s.notes_client).toHaveLength(2);
    expect(s.dettes_fournisseurs).toHaveLength(2);
  });

  it("toutes les tables déclarées sont bien lues", async () => {
    await construireSauvegarde(BOUTIQUES, "x@y.z");
    const lues = new Set(appels.map(a => a.table));
    for (const t of TABLES_SAUVEGARDE) {
      expect(lues.has(t), `la table ${t} n'a pas été lue`).toBe(true);
    }
  });

  it("le fichier dit combien de lignes il contient", async () => {
    tables.produits = faireLignes(7, "p");
    const s = await construireSauvegarde(BOUTIQUES, "x@y.z");
    expect(s.lignes.produits).toBe(7);
  });
});

describe("la coupe silencieuse à 1 000 lignes", () => {
  /* PostgREST plafonne chaque requête et NE LE DIT PAS. Un commerçant
     avec 4 000 ventes croyait sauvegarder son année et n'emportait que
     les derniers mois. Une sauvegarde qui ment est pire que pas de
     sauvegarde : on ne cherche alors aucune autre protection. */

  it("une grosse table est lue EN ENTIER", async () => {
    tables.historique = faireLignes(PAR_TRANCHE * 2 + 137, "h");
    const s = await construireSauvegarde(BOUTIQUES, "x@y.z");
    expect(s.historique).toHaveLength(PAR_TRANCHE * 2 + 137);
  });

  it("elle est lue par tranches successives, sans trou ni doublon", async () => {
    tables.historique = faireLignes(PAR_TRANCHE + 5, "h");
    const s = await construireSauvegarde(BOUTIQUES, "x@y.z");
    const ids = s.historique.map(r => r.id);
    expect(new Set(ids).size).toBe(PAR_TRANCHE + 5);
    expect(ids[0]).toBe("h0");
    expect(ids[ids.length - 1]).toBe(`h${PAR_TRANCHE + 4}`);
  });

  it("une table pile à 1 000 lignes ne boucle pas sans fin", async () => {
    tables.produits = faireLignes(PAR_TRANCHE, "p");
    const s = await construireSauvegarde(BOUTIQUES, "x@y.z");
    expect(s.produits).toHaveLength(PAR_TRANCHE);
  });

  it("une petite table tient en une seule lecture", async () => {
    tables.clients = faireLignes(4, "c");
    await construireSauvegarde(BOUTIQUES, "x@y.z");
    expect(appels.filter(a => a.table === "clients")).toHaveLength(1);
  });
});

describe("quand une table résiste", () => {
  it("une erreur ne passe plus pour une table vide", async () => {
    /* `data` valait null, le « || [] » la transformait en liste vide, et
       le fichier avait l'air complet. */
    erreurs.add("credits");
    const s = await construireSauvegarde(BOUTIQUES, "x@y.z");
    expect(s.manques).toContain("credits");
  });

  it("les autres tables sont quand même sauvées", async () => {
    // Une sauvegarde partielle vaut infiniment mieux qu'aucune.
    erreurs.add("credits");
    tables.produits = faireLignes(5, "p");
    const s = await construireSauvegarde(BOUTIQUES, "x@y.z");
    expect(s.produits).toHaveLength(5);
  });

  it("le commerçant est AVERTI, pas rassuré à tort", async () => {
    erreurs.add("credits"); erreurs.add("clients");
    const s = await construireSauvegarde(BOUTIQUES, "x@y.z");
    const msg = messageSauvegarde(s);
    expect(msg).toContain("⚠️");
    expect(msg).toContain("credits");
    expect(msg).toContain("clients");
  });

  it("tout va bien : on le dit, avec le compte des lignes", async () => {
    tables.produits = faireLignes(12, "p");
    const s = await construireSauvegarde(BOUTIQUES, "x@y.z");
    const msg = messageSauvegarde(s);
    expect(msg).toContain("✅");
    expect(msg).toContain("12");
    // Un fichier laissé dans le téléphone ne protège de rien : le
    // téléphone se perd, se vole et se casse comme le reste.
    expect(msg).toMatch(/hors du téléphone/);
  });
});
