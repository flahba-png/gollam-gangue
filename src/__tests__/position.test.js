/* MARQUER UNE POSITION — LES GARDES.

   Une position fausse ne se voit pas : elle a l'air d'une boutique
   ailleurs. C'est le pire genre d'erreur, celui qu'on ne cherche pas
   parce que rien ne cloche à l'écran. */
import { describe, it, expect, vi } from "vitest";
import { positionValide, positionDe, resumePrecision, messageGeoloc,
         obtenirPosition, BORNES, PRECISION_DOUTEUSE, OPTIONS_GEOLOC,
         MESSAGE_SANS_GPS } from "../position";

describe("une position doit avoir un sens", () => {
  it("accepte Bouaké et Bamako", () => {
    expect(positionValide(7.69, -5.03)).toBe(true);
    expect(positionValide(12.65, -8.0)).toBe(true);
  });

  it("REFUSE (0, 0) — c'est la valeur d'un champ oublié", () => {
    /* Le point (0, 0) existe : il est dans l'Atlantique, au large du
       Ghana. Mais c'est surtout ce que vaut une paire de coordonnées
       qu'on a oublié de remplir. Entre les deux, on protège la base. */
    expect(positionValide(0, 0)).toBe(false);
    /* Une seule des deux à zéro reste parfaitement valable. */
    expect(positionValide(0, -5.03)).toBe(true);
    expect(positionValide(7.69, 0)).toBe(true);
  });

  it("refuse ce qui sort de la Terre", () => {
    expect(positionValide(91, 0)).toBe(false);
    expect(positionValide(-91, 0)).toBe(false);
    expect(positionValide(0, 181)).toBe(false);
    expect(positionValide(0, -181)).toBe(false);
    expect(positionValide(BORNES.latMax, BORNES.lonMax)).toBe(true);
  });

  it("refuse ce qui n'est pas un nombre", () => {
    for (const mauvais of [null, undefined, NaN, Infinity, "7.69", {}, []]) {
      expect(positionValide(mauvais, -5.03)).toBe(false);
      expect(positionValide(7.69, mauvais)).toBe(false);
    }
  });
});

describe("lire la position d'une boutique", () => {
  it("rend null quand elle n'a jamais été marquée", () => {
    expect(positionDe({})).toBe(null);
    expect(positionDe(null)).toBe(null);
    expect(positionDe({ latitude: null, longitude: null })).toBe(null);
  });

  it("lit les nombres même rendus en texte par la base", () => {
    /* PostgREST renvoie parfois les doubles en chaîne. Sans la
       conversion, toutes les boutiques paraîtraient non marquées. */
    const p = positionDe({ latitude: "7.69", longitude: "-5.03", position_src: "gps" });
    expect(p.lat).toBeCloseTo(7.69);
    expect(p.lon).toBeCloseTo(-5.03);
  });

  it("une source inconnue retombe sur gps, jamais sur rien", () => {
    expect(positionDe({ latitude: 7.69, longitude: -5.03 }).source).toBe("gps");
    expect(positionDe({ latitude: 7.69, longitude: -5.03, position_src: "main" }).source).toBe("main");
    expect(positionDe({ latitude: 7.69, longitude: -5.03, position_src: "bidon" }).source).toBe("gps");
  });
});

describe("dire la précision, et ne pas la cacher", () => {
  it("se tait quand il n'y a rien à dire", () => {
    expect(resumePrecision(null)).toBe("");
    expect(resumePrecision(0)).toBe("");
    expect(resumePrecision(-5)).toBe("");
  });

  it("PRÉVIENT quand la marge dépasse la largeur d'une boutique", () => {
    /* À 100 m près, le point peut tomber chez le voisin d'en face.
       L'afficher comme un point net serait un mensonge. */
    expect(resumePrecision(8)).toBe("à 8 m près");
    expect(resumePrecision(8)).not.toMatch(/vérifie/);
    expect(resumePrecision(PRECISION_DOUTEUSE)).toMatch(/c'est large/);
    expect(resumePrecision(300)).toMatch(/c'est large/);
  });
});

describe("quand le GPS refuse, on dit quoi faire", () => {
  it("chaque panne propose une issue, en français", () => {
    for (const code of [1, 2, 3]) {
      const m = messageGeoloc({ code });
      expect(m).toMatch(/carte|réessaie|Réessaie/i);
      expect(m).not.toMatch(/denied|unavailable|timeout/i);
    }
  });

  it("une panne inconnue ne laisse pas sans réponse", () => {
    expect(messageGeoloc({ code: 99 })).toMatch(/à la main/);
    expect(messageGeoloc(undefined)).toMatch(/à la main/);
  });
});

describe("demander sa position au téléphone", () => {
  it("rend la position et sa marge d'erreur", async () => {
    const geo = { getCurrentPosition: (ok) =>
      ok({ coords: { latitude: 7.69, longitude: -5.03, accuracy: 12 } }) };
    await expect(obtenirPosition(geo)).resolves.toEqual({ lat: 7.69, lon: -5.03, precision: 12 });
  });

  it("N'ACCEPTE PAS une position d'il y a dix minutes", () => {
    /* `maximumAge: 0`. Sans lui, le navigateur peut resservir la
       position de la boutique PRÉCÉDENTE — l'erreur qui ne se voit
       pas, puisqu'on obtient bien « une » position. */
    expect(OPTIONS_GEOLOC.maximumAge).toBe(0);
    expect(OPTIONS_GEOLOC.enableHighAccuracy).toBe(true);
    expect(OPTIONS_GEOLOC.timeout).toBeGreaterThanOrEqual(15000);
  });

  it("refuse une position absurde plutôt que de l'enregistrer", async () => {
    const geo = { getCurrentPosition: (ok) =>
      ok({ coords: { latitude: 0, longitude: 0, accuracy: 5 } }) };
    await expect(obtenirPosition(geo)).rejects.toThrow(/aucun sens/);
  });

  it("le dit quand l'appareil n'a pas de GPS du tout", async () => {
    await expect(obtenirPosition(null)).rejects.toThrow(MESSAGE_SANS_GPS);
    await expect(obtenirPosition({})).rejects.toThrow(MESSAGE_SANS_GPS);
  });

  it("traduit le refus de l'utilisateur", async () => {
    const geo = { getCurrentPosition: (ok, ko) => ko({ code: 1 }) };
    await expect(obtenirPosition(geo)).rejects.toThrow(/refusé/);
  });

  it("demande la haute précision", async () => {
    const espion = vi.fn((ok) => ok({ coords: { latitude: 7.69, longitude: -5.03, accuracy: 9 } }));
    await obtenirPosition({ getCurrentPosition: espion });
    expect(espion.mock.calls[0][2]).toEqual(OPTIONS_GEOLOC);
  });
});
