/* QUAND LE QUOTA EST PLEIN, ON ÉVINCE LES AUTRES BOUTIQUES.
   28 décembre 2026, sur une capture d'écran du terrain.

   L'escalier des paliers ne vidait que l'instantané qu'il était en
   train d'écrire. Or chaque boutique a le sien, plus la vue globale :
   un patron qui en tient quatre occupe cinq instantanés, et celui qu'il
   regarde ne pèse qu'un cinquième du problème. Le message « mémoire du
   téléphone pleine » tombait alors qu'on avait déjà tout rogné — jusqu'à
   ZÉRO ligne d'historique — sur le seul qui ne gênait pas.

   Les autres se reconstruisent tout seuls au prochain passage, avec le
   réseau. Un hors-ligne périmé sur la boutique OUVERTE, lui, se paie à
   la caisse, sans réseau, au mauvais moment. */
import { describe, it, expect, vi, afterEach } from "vitest";
import { sauverCache, lireCache } from "../cache";

const faireLignes = (n) => Array.from({ length: n }, (_, i) => ({ id: i, type: "vente", montant: 1000 }));

/* Un localStorage qui refuse d'écrire au-delà d'une taille totale,
   comme le vrai : c'est l'ENSEMBLE des clés qui remplit le bac, pas
   celle qu'on écrit. C'est tout le sujet. */
const poserStockageBorne = (budget) => {
  const donnees = new Map();
  const taille = () => [...donnees.entries()].reduce((s, [k, v]) => s + k.length + v.length, 0);
  const faux = {
    get length() { return donnees.size; },
    key: (i) => [...donnees.keys()][i] ?? null,
    getItem: (k) => (donnees.has(k) ? donnees.get(k) : null),
    removeItem: (k) => { donnees.delete(k); },
    clear: () => donnees.clear(),
    setItem: (k, v) => {
      const avant = donnees.get(k);
      donnees.delete(k);
      if (taille() + k.length + String(v).length > budget) {
        if (avant !== undefined) donnees.set(k, avant);
        throw new DOMException("quota", "QuotaExceededError");
      }
      donnees.set(k, String(v));
    },
  };
  vi.stubGlobal("localStorage", faux);
  return { donnees, taille };
};

afterEach(() => { vi.unstubAllGlobals(); });

describe("le bac est plein à cause des autres boutiques", () => {
  it("écrit quand même, en évinçant celles qu'on ne regarde pas", () => {
    /* Bac volontairement juste : les trois dormantes pèsent ~14 Ko, et
       l'instantané de la boutique ouverte ~11 Ko même réduit à zéro ligne
       d'historique. 20 Ko ne peuvent pas contenir les deux — il FAUT
       évincer, sinon l'écriture échoue comme avant le correctif. */
    const { donnees } = poserStockageBorne(20000);
    // Trois boutiques dorment déjà dans le bac et le remplissent.
    for (const autre of ["b_dort1", "b_dort2", "b_dort3"]) {
      localStorage.setItem(`gollam_cache_${autre}`, JSON.stringify({ historique: faireLignes(120) }));
    }
    const avant = donnees.size;
    expect(avant).toBe(3);

    // La boutique ouverte, avec un gros catalogue : plus de place.
    const ok = sauverCache("b_ouverte", {
      produits: faireLignes(300), historique: faireLignes(2000), credits: [],
    });

    expect(ok).toBe(true);
    expect(lireCache("b_ouverte")).not.toBeNull();
    // Au moins une des dormantes a cédé la place : il reste moins de
    // clés qu'au départ, alors qu'on vient pourtant d'en écrire une.
    expect(donnees.size).toBeLessThan(avant);
  });

  it("ne touche pas aux autres tant qu'il y a de la place", () => {
    poserStockageBorne(5_000_000);
    localStorage.setItem("gollam_cache_b_voisine", JSON.stringify({ historique: faireLignes(10) }));
    const ok = sauverCache("b_ouverte", { produits: [], historique: faireLignes(10), credits: [] });
    expect(ok).toBe(true);
    // La voisine est intacte : on n'évince que sous la contrainte.
    expect(lireCache("b_voisine")).not.toBeNull();
  });

  it("n'efface rien qui n'appartienne pas à Gollam", () => {
    const { donnees } = poserStockageBorne(40000);
    localStorage.setItem("un_autre_site", "x".repeat(20000));
    localStorage.setItem("gollam_cache_b_dort", JSON.stringify({ historique: faireLignes(100) }));
    sauverCache("b_ouverte", { produits: faireLignes(200), historique: faireLignes(500), credits: [] });
    // La clé étrangère est toujours là : on ne vide pas le bac des autres.
    expect(donnees.get("un_autre_site")).toBeTruthy();
  });

  it("renvoie faux plutôt que de mentir quand rien ne passe", () => {
    // Un bac si petit que même un instantané vide n'entre pas.
    poserStockageBorne(10);
    const ok = sauverCache("b_ouverte", { produits: faireLignes(50), historique: [], credits: [] });
    expect(ok).toBe(false);
  });
});
