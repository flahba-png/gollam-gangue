import { describe, it, expect, beforeEach, vi } from "vitest";
import worker from "../../worker/index.js";

/* ════════════════════════════════════════════════════════════════
   LES FONDS DE CARTE VIENNENT D'UNE RELEASE GITHUB — 27 déc. 2026.

   « ya pas autr moyen » — si : R2 demande d'être activé dans le
   tableau de bord, et cet écran peut réclamer une carte bancaire. Le
   patron n'en met pas dans l'application.

   On AJOUTE donc un chemin sans en retirer aucun : R2 d'abord s'il
   est branché, la release ensuite, et le message clair en dernier.
   ════════════════════════════════════════════════════════════════ */

const BASE = "https://github.com/flahba-png/gollam-gangue/releases/download/tuiles-v1";
const ASSETS = { fetch: vi.fn(async () => new Response("l'application", { status: 200 })) };
const dem = (chemin, init) => new Request("https://gollam-gangue.flahba.workers.dev" + chemin, init);

beforeEach(() => {
  ASSETS.fetch.mockClear();
  global.fetch = vi.fn(async () => new Response("morceau", {
    status: 206,
    headers: { "content-range": "bytes 0-99/45220934", "content-length": "100" },
  }));
});

describe("l'ordre des chemins", () => {
  it("sans seau ni release, il le dit au lieu de se taire", async () => {
    const r = await worker.fetch(dem("/tuiles/monde-z6.pmtiles"), { ASSETS });
    expect(r.status).toBe(503);
    expect(await r.text()).toMatch(/pas configuré/i);
  });

  it("la release sert quand le seau n'est pas branché", async () => {
    const r = await worker.fetch(dem("/tuiles/monde-z6.pmtiles"), { ASSETS, TUILES_RELEASE: BASE });
    expect(r.status).toBe(206);
    expect(global.fetch).toHaveBeenCalledWith(`${BASE}/monde-z6.pmtiles`, expect.anything());
  });

  it("R2 garde la priorité : un seau branché n'est pas contourné", async () => {
    /* Le jour où R2 sera activé, il doit reprendre la main sans
       qu'on touche au code. */
    const TUILES = { get: vi.fn(async () => ({ body: "r2", size: 10, httpEtag: '"x"', writeHttpMetadata: () => {} })) };
    const r = await worker.fetch(dem("/tuiles/monde-z6.pmtiles"), { ASSETS, TUILES, TUILES_RELEASE: BASE });
    expect(TUILES.get).toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
    expect(r.status).toBe(200);
  });

  it("le reste du site passe toujours au travers, inchangé", async () => {
    await worker.fetch(dem("/credits"), { ASSETS, TUILES_RELEASE: BASE });
    expect(ASSETS.fetch).toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

describe("ce que le relais transmet, et ce qu'il retient", () => {
  it("il transmet la demande de morceau : sans elle, on enverrait 43 Mo", async () => {
    await worker.fetch(dem("/tuiles/monde-z6.pmtiles", { headers: { range: "bytes=0-99" } }),
      { ASSETS, TUILES_RELEASE: BASE });
    const envoyes = global.fetch.mock.calls[0][1].headers;
    expect(envoyes.get("range")).toBe("bytes=0-99");
  });

  it("il ne transmet NI cookie NI autorisation du visiteur", async () => {
    /* GitHub n'a rien à savoir de la session d'un commerçant. */
    await worker.fetch(dem("/tuiles/monde-z6.pmtiles", {
      headers: { range: "bytes=0-99", cookie: "session=secret", authorization: "Bearer secret" },
    }), { ASSETS, TUILES_RELEASE: BASE });
    const envoyes = global.fetch.mock.calls[0][1].headers;
    expect(envoyes.get("cookie")).toBeNull();
    expect(envoyes.get("authorization")).toBeNull();
  });

  it("il impose son propre cache, un an et immuable", async () => {
    const r = await worker.fetch(dem("/tuiles/monde-z6.pmtiles"), { ASSETS, TUILES_RELEASE: BASE });
    expect(r.headers.get("cache-control")).toMatch(/immutable/);
    expect(r.headers.get("accept-ranges")).toBe("bytes");
  });

  it("il recopie la description du morceau, sans quoi la carte est perdue", async () => {
    const r = await worker.fetch(dem("/tuiles/monde-z6.pmtiles"), { ASSETS, TUILES_RELEASE: BASE });
    expect(r.headers.get("content-range")).toBe("bytes 0-99/45220934");
  });
});

describe("quand ça tourne mal", () => {
  it("un fichier absent de la release donne 404, pas une page d'erreur GitHub", async () => {
    global.fetch = vi.fn(async () => new Response("Not Found", { status: 404 }));
    const r = await worker.fetch(dem("/tuiles/absent.pmtiles"), { ASSETS, TUILES_RELEASE: BASE });
    expect(r.status).toBe(404);
    expect(await r.text()).toBe("Introuvable.");
  });

  it("une panne chez GitHub devient un 503 en français", async () => {
    global.fetch = vi.fn(async () => new Response("oops", { status: 502 }));
    const r = await worker.fetch(dem("/tuiles/monde-z6.pmtiles"), { ASSETS, TUILES_RELEASE: BASE });
    expect(r.status).toBe(503);
    expect(await r.text()).toMatch(/injoignables/i);
  });

  it("un nom tordu n'envoie JAMAIS de demande chez GitHub", async () => {
    /* L'invariant qui compte : quelle que soit l'adresse tapée, on ne
       va pas chercher n'importe quel fichier sur github.com.

       Trois cas distincts, et ils ne répondent pas pareil :
       · `a/b.pmtiles` et `..%2Fx` arrivent bien au gardien, qui les
         refuse — le nom contient une barre.
       · `monde.txt` n'est pas un fichier de tuiles.
       · `../secret.pmtiles` est normalisé par l'analyseur d'adresse en
         `/secret.pmtiles` AVANT de nous parvenir : il ne commence plus
         par /tuiles/, donc il part à l'application comme une page
         ordinaire. Pas de remontée de dossier, et pas de 404 non plus.
         C'est juste, et il faut l'avoir vérifié. */
    const refuses = ["a/b.pmtiles", "monde.txt", "..%2Fx.pmtiles"];
    for (const mauvais of refuses) {
      global.fetch.mockClear();
      const r = await worker.fetch(dem("/tuiles/" + mauvais), { ASSETS, TUILES_RELEASE: BASE });
      expect(r.status).toBe(404);
      expect(global.fetch).not.toHaveBeenCalled();
    }

    global.fetch.mockClear(); ASSETS.fetch.mockClear();
    await worker.fetch(dem("/tuiles/../secret.pmtiles"), { ASSETS, TUILES_RELEASE: BASE });
    expect(global.fetch).not.toHaveBeenCalled();
    expect(ASSETS.fetch).toHaveBeenCalled();
  });

  it("une barre en trop dans l'adresse ne fabrique pas une double barre", async () => {
    await worker.fetch(dem("/tuiles/monde-z6.pmtiles"), { ASSETS, TUILES_RELEASE: BASE + "/" });
    expect(global.fetch.mock.calls[0][0]).toBe(`${BASE}/monde-z6.pmtiles`);
  });

  it("une demande HEAD ne rapatrie pas le corps", async () => {
    const r = await worker.fetch(dem("/tuiles/monde-z6.pmtiles", { method: "HEAD" }),
      { ASSETS, TUILES_RELEASE: BASE });
    expect(global.fetch.mock.calls[0][1].method).toBe("HEAD");
    expect(r.body).toBeNull();
  });
});
