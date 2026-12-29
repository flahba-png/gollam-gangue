/* QUELS ÉCRANS SERVENT — 29 décembre 2026.

   Demandé par l'éditeur : savoir ce que les commerçants font de Gollam.
   Les types d'opérations se comptent déjà dans l'historique, mais ils
   ne disent pas si quelqu'un OUVRE un écran sans rien y faire — et
   c'est justement le signe le plus utile : un écran ouvert souvent et
   jamais suivi d'une action, c'est un écran qu'on ne comprend pas.

   CE QUE CES TESTS GARDENT N'EST PAS LA FONCTION, C'EST SA LIMITE.

   Trois promesses ont été faites au commerçant, écrites dans son écran
   Préférences. Deux sont inscrites dans la forme de la table
   (migration 75) — une clé primaire ne se contourne pas, une promesse
   si. Le troisième est ici : un compteur de statistiques n'a jamais le
   droit de ralentir une vente. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import fs from "node:fs";

const rpc = vi.fn(async () => ({ data: null, error: null }));
vi.mock("../supabase", () => ({ supabase: { rpc: (...a) => rpc(...a) } }));

import { noterEcran, aRenoter, oublierTout, DELAI_MS } from "../usage";

beforeEach(() => { rpc.mockClear(); rpc.mockResolvedValue({ data: null, error: null }); oublierTout(); });

describe("le va-et-vient ne compte pas dix fois", () => {
  it("un écran rouvert aussitôt n'est pas recompté", () => {
    /* Sans ce frein, passer deux fois entre deux onglets écrirait dix
       lignes en quelques secondes : le chiffre mesurerait la nervosité
       du doigt, pas l'usage de l'écran. */
    const m = new Map();
    expect(aRenoter("b1", "stock", 1000, m)).toBe(true);
    expect(aRenoter("b1", "stock", 1000 + DELAI_MS - 1, m)).toBe(false);
  });

  it("mais il l'est après le délai", () => {
    const m = new Map();
    expect(aRenoter("b1", "stock", 1000, m)).toBe(true);
    expect(aRenoter("b1", "stock", 1000 + DELAI_MS, m)).toBe(true);
  });

  it("deux écrans différents se comptent chacun", () => {
    const m = new Map();
    expect(aRenoter("b1", "stock", 1000, m)).toBe(true);
    expect(aRenoter("b1", "caisse", 1000, m)).toBe(true);
  });

  it("et deux boutiques ne se confondent pas", () => {
    const m = new Map();
    expect(aRenoter("b1", "stock", 1000, m)).toBe(true);
    expect(aRenoter("b2", "stock", 1000, m)).toBe(true);
  });

  it("rien sans boutique ni sans écran", () => {
    const m = new Map();
    expect(aRenoter(null, "stock", 1000, m)).toBe(false);
    expect(aRenoter("b1", "", 1000, m)).toBe(false);
  });
});

describe("ça ne gêne jamais le commerçant", () => {
  it("une panne de réseau ne remonte pas jusqu'à lui", async () => {
    /* LE TEST LE PLUS IMPORTANT DU FICHIER. Un compteur qui lève une
       erreur au milieu d'une vente ferait perdre la vente. Il doit
       rater en silence, toujours. */
    rpc.mockRejectedValue(new Error("réseau coupé"));
    await expect(noterEcran("b1", "caisse")).resolves.toBe(false);
  });

  it("et une erreur renvoyée par la base non plus", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "refusé" } });
    await expect(noterEcran("b1", "caisse")).resolves.toBe(true);
  });

  it("le nom d'écran est borné avant d'être envoyé", async () => {
    // L'éditeur lira cette colonne : elle ne doit pas pouvoir recevoir
    // un texte quelconque de 10 000 caractères.
    await noterEcran("b1", "x".repeat(200));
    expect(rpc.mock.calls[0][1].p_ecran.length).toBe(32);
  });

  it("on appelle bien la fonction protégée, pas la table en direct", async () => {
    await noterEcran("b1", "stock");
    expect(rpc).toHaveBeenCalledWith("gollam_noter_ecran",
      { p_boutique: "b1", p_ecran: "stock" });
  });
});

describe("LES LIMITES SONT DANS LA TABLE, PAS DANS UNE PROMESSE", () => {
  const sql = () => fs.readFileSync("SUPABASE_MIGRATION_75.sql", "utf8");

  /* On vise la DÉFINITION de la table, pas le fichier. La migration
     parle de `user_id` dans son explication et le compte dans sa
     vérification — justement pour prouver qu'il n'y en a pas. Un
     garde-fou qui se déclenche sur sa propre preuve finit désactivé ;
     c'est la troisième fois cette semaine que je le réapprends. */
  const creation = () => {
    const m = /create table if not exists usage_ecrans \(([^)]*\([^)]*\)[^)]*|[^;]*?)\);/.exec(sql());
    expect(m, "bloc create table introuvable").not.toBeNull();
    return m[0];
  };

  it("aucune colonne ne désigne une personne", () => {
    /* Par boutique, pas par personne. Sans `user_id`, un patron ne peut
       pas s'en servir pour surveiller son vendeur : l'information
       n'existe pas, donc elle ne peut ni fuiter ni être réclamée. */
    expect(creation()).not.toMatch(/user_id/);
    // Et la migration le vérifie elle-même dans la vraie base.
    expect(sql()).toMatch(/column_name = 'user_id'[\s\S]*doit_valoir_zero/);
  });

  it("un compteur par jour, et pas une heure", () => {
    // Une date, jamais un timestamptz : on ne reconstitue pas la journée
    // de quelqu'un.
    expect(sql()).toMatch(/jour\s+date\s+not null/);
    expect(sql()).not.toMatch(/timestamptz/);
  });

  it("la clé empêche d'écrire une ligne par ouverture", () => {
    expect(sql()).toMatch(/primary key \(boutique_id, ecran, jour\)/);
    expect(sql()).toMatch(/on conflict/);
  });

  it("l'éditeur seul lit, et personne n'écrit en direct", () => {
    expect(sql()).toMatch(/for select using \(est_admin\(\)\)/);
    // Aucune politique d'insertion : les lignes n'entrent que par la
    // fonction, qui vérifie que l'appelant a droit à cette boutique.
    expect(sql()).not.toMatch(/for insert/);
    expect(sql()).toMatch(/gollam_mes_appartenances\(\)/);
  });
});

describe("et c'est dit au commerçant", () => {
  it("l'écran Préférences annonce ce qui est compté et ce qui ne l'est pas", () => {
    /* Mesurer l'usage de quelqu'un sans le lui annoncer, c'est ce qu'il
       ne faut pas faire : le jour où il le découvre, il ne croit plus
       rien du reste. Le dire protège l'éditeur autant que lui. */
    const ecran = fs.readFileSync("src/components/Compte.jsx", "utf8");
    expect(ecran).toMatch(/Ce que l'éditeur de Gollam voit/);
    expect(ecran).toMatch(/Ce qui n'est jamais enregistré/);
    expect(ecran).toMatch(/ne peut pas ouvrir votre boutique/);
  });
});
