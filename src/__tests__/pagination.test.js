import { describe, it, expect, vi } from "vitest";
import { lireTout, PAR_TRANCHE, MAX_LIGNES } from "../pagination";

/* Un faux constructeur PostgREST : il note les tranches demandées et
   renvoie autant de lignes qu'une table de `total` lignes en rendrait. */
const fausseTable = (total, { erreurA = null } = {}) => {
  const tranches = [];
  const construire = () => ({
    range: async (debut, fin) => {
      tranches.push([debut, fin]);
      if (erreurA !== null && tranches.length === erreurA) {
        return { data: null, error: { message: "réseau coupé" } };
      }
      const lignes = [];
      for (let i = debut; i <= Math.min(fin, total - 1); i++) lignes.push({ i });
      return { data: lignes, error: null };
    },
  });
  return { construire, tranches };
};

describe("lire toutes les lignes malgré le plafond de PostgREST", () => {
  it("une petite table se lit en une seule tranche", async () => {
    const { construire, tranches } = fausseTable(42);
    const r = await lireTout(construire);
    expect(r.data).toHaveLength(42);
    expect(tranches).toHaveLength(1);
    expect(r.error).toBeNull();
    expect(r.tronque).toBe(false);
  });

  it("4 000 lignes reviennent toutes, et non 1 000", async () => {
    /* C'EST LE BUG. Avant, une table de 4 000 lignes rendait 1 000
       lignes sans erreur ni signal : un commerçant avec 4 000 ventes
       voyait ses bénéfices calculés sur le quart de son activité. */
    const { construire, tranches } = fausseTable(4000);
    const r = await lireTout(construire);
    expect(r.data).toHaveLength(4000);
    expect(tranches).toHaveLength(5); // 4 pleines + 1 vide qui prouve la fin
  });

  it("une table pile sur la tranche demande une tranche de plus", async () => {
    // Sans ça, on ne saurait pas distinguer « exactement 1 000 » de « plus ».
    const { construire } = fausseTable(PAR_TRANCHE);
    const r = await lireTout(construire);
    expect(r.data).toHaveLength(PAR_TRANCHE);
    expect(r.tronque).toBe(false);
  });

  it("une table vide ne boucle pas", async () => {
    const { construire, tranches } = fausseTable(0);
    const r = await lireTout(construire);
    expect(r.data).toEqual([]);
    expect(tranches).toHaveLength(1);
  });

  it("chaque tranche reconstruit la requête", async () => {
    /* Un constructeur PostgREST ne se consomme qu'une fois. Le réutiliser
       pour la tranche suivante échoue silencieusement. */
    const vues = [];
    const construire = vi.fn(() => ({
      range: async (d, f) => {
        vues.push(construire.mock.calls.length);
        const lignes = [];
        for (let i = d; i <= Math.min(f, 2500 - 1); i++) lignes.push({ i });
        return { data: lignes, error: null };
      },
    }));
    await lireTout(construire);
    expect(construire.mock.calls.length).toBe(3);
    expect(vues).toEqual([1, 2, 3]);
  });

  it("QUAND ON COUPE, ON LE DIT", async () => {
    /* Tout le défaut qu'on répare est le silence. Une borne haute reste
       nécessaire pour un petit téléphone, mais l'atteindre doit se
       signaler — sinon on refait le bug avec un autre nombre. */
    const { construire } = fausseTable(10000);
    const r = await lireTout(construire, { parTranche: 100, maxLignes: 300 });
    expect(r.data).toHaveLength(300);
    expect(r.tronque).toBe(true);
  });

  it("ne demande jamais plus que la borne haute", async () => {
    const { construire, tranches } = fausseTable(10000);
    await lireTout(construire, { parTranche: 400, maxLignes: 1000 });
    // La dernière tranche doit s'arrêter à 999, pas à 1199.
    expect(tranches[tranches.length - 1][1]).toBe(999);
  });

  it("une erreur rend ce qui a déjà été lu, pas rien", async () => {
    /* Une coupure à la troisième tranche ne doit pas jeter les deux
       premières : l'appelant décide quoi en faire. */
    const { construire } = fausseTable(5000, { erreurA: 3 });
    const r = await lireTout(construire);
    expect(r.error).toBeTruthy();
    expect(r.data).toHaveLength(2000);
  });

  it("la borne par défaut reste large pour un vrai commerçant", async () => {
    expect(MAX_LIGNES).toBeGreaterThanOrEqual(20000);
  });
});
