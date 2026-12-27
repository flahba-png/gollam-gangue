import { describe, it, expect } from "vitest";
import { enClair } from "../cartePannes";

/* « j vois bad reponse code 503 sur l'ecran de carte » — 27 déc. 2026.
   MapLibre remontait le code du réseau tel quel, en plein écran. */

describe("la carte dit ses pannes en français", () => {
  it("le 503 devient une phrase, pas un code", () => {
    const m = enClair("bad response code: 503");
    expect(m).not.toMatch(/503/);
    expect(m).toMatch(/fonds de carte/i);
  });

  it("le 503 rassure sur ce qui compte : les points restent justes", () => {
    /* C'est le décor qui manque, pas la position des boutiques. Sans
       cette précision, il croirait la carte fausse. */
    expect(enClair("bad response code: 503")).toMatch(/exacts/i);
  });

  it("le message du Worker lui-même est reconnu", () => {
    expect(enClair("Le stockage des cartes n'est pas configuré.")).toMatch(/pas encore envoyés/i);
  });

  it("404, 401 et 403 ont chacun leur phrase", () => {
    expect(enClair("bad response code: 404")).toMatch(/introuvable/i);
    expect(enClair("bad response code: 403")).toMatch(/refuse/i);
    expect(enClair("bad response code: 401")).toMatch(/refuse/i);
  });

  it("une coupure de réseau se dit comme telle", () => {
    expect(enClair("Failed to fetch")).toMatch(/Pas de réseau/i);
  });

  it("un appareil sans WebGL est nommé", () => {
    expect(enClair("WebGL not supported")).toMatch(/WebGL/);
  });

  it("une panne inconnue est montrée telle quelle, pas avalée", () => {
    /* Traduire ce qu'on ne connaît pas en « une erreur est survenue »
       ferait chercher la panne à l'aveugle. */
    expect(enClair("quelque chose d'imprévu")).toBe("quelque chose d'imprévu");
  });

  it("sans message, une phrase par défaut, et celle qu'on choisit", () => {
    expect(enClair("")).toMatch(/n'a pas pu se charger/);
    expect(enClair(null, "démarrage impossible")).toBe("démarrage impossible");
    expect(enClair(undefined)).toMatch(/n'a pas pu se charger/);
  });
});
