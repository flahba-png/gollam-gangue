import { describe, it, expect } from "vitest";
import { echapperLike } from "../like";

describe("échapper un nom pour un ilike", () => {
  it("laisse un nom ordinaire intact", () => {
    expect(echapperLike("Koné & Fils")).toBe("Koné & Fils");
    expect(echapperLike("PNEU 15 POUCES")).toBe("PNEU 15 POUCES");
  });

  it("neutralise le pour-cent, qui remplaçait n'importe quelle suite", () => {
    /* App.jsx supprimait des crédits avec un ilike sur le nom du client.
       Un client « % » effaçait les créances de TOUS les clients. */
    expect(echapperLike("%")).toBe("\\%");
    expect(echapperLike("SOLDE 20%")).toBe("SOLDE 20\\%");
  });

  it("neutralise le souligné, qui remplaçait un caractère", () => {
    // « REF_12 » correspondait aussi à « REF-12 » et « REFA12 ».
    expect(echapperLike("REF_12")).toBe("REF\\_12");
  });

  it("double l'antislash AVANT d'en introduire", () => {
    /* Dans l'autre ordre, on échapperait les antislashs qu'on vient
       soi-même d'écrire et le motif cesserait de correspondre. */
    expect(echapperLike("a\\b")).toBe("a\\\\b");
    expect(echapperLike("a\\%b")).toBe("a\\\\\\%b");
  });

  it("ne tombe pas sur un nom absent", () => {
    expect(echapperLike(null)).toBe("");
    expect(echapperLike(undefined)).toBe("");
    expect(echapperLike(0)).toBe("0");
  });

  it("n'altère ni la casse ni les accents", () => {
    // ilike reste insensible à la casse : c'est le but de l'appel.
    expect(echapperLike("KONÉ")).toBe("KONÉ");
  });
});
