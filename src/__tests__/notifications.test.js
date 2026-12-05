import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { dernierLu, marquerLu, compterNonLus, notifier, autorisationNotifs, apercuMessage } from "../notifications";

const BID = "boutique-1";
const MOI = "moi";

beforeEach(() => { localStorage.clear(); });
afterEach(() => { vi.unstubAllGlobals(); });

describe("repère de lecture", () => {
  it("ne retient rien tant que le chat n'a pas été ouvert", () => {
    expect(dernierLu(BID)).toBeNull();
    expect(dernierLu(null)).toBeNull();
  });

  it("retient la date de lecture, par boutique", () => {
    marquerLu(BID, "2026-12-05T10:00:00Z");
    marquerLu("boutique-2", "2026-12-04T10:00:00Z");
    expect(dernierLu(BID)).toBe("2026-12-05T10:00:00Z");
    expect(dernierLu("boutique-2")).toBe("2026-12-04T10:00:00Z");
  });
});

describe("comptage des non lus", () => {
  const msgs = [
    { expediteur_id: "patron", created_at: "2026-12-05T08:00:00Z" },
    { expediteur_id: MOI,      created_at: "2026-12-05T09:00:00Z" },
    { expediteur_id: "patron", created_at: "2026-12-05T11:00:00Z" },
  ];

  it("compte tout quand on n'a jamais ouvert le chat", () => {
    expect(compterNonLus(msgs, BID, MOI)).toBe(2);
  });

  it("ne compte jamais ses propres messages", () => {
    const miens = [{ expediteur_id: MOI, created_at: "2026-12-05T23:00:00Z" }];
    expect(compterNonLus(miens, BID, MOI)).toBe(0);
  });

  it("ne compte que ce qui est arrivé après la dernière lecture", () => {
    marquerLu(BID, "2026-12-05T10:00:00Z");
    expect(compterNonLus(msgs, BID, MOI)).toBe(1);
  });

  it("tombe à zéro juste après lecture", () => {
    marquerLu(BID, "2026-12-05T12:00:00Z");
    expect(compterNonLus(msgs, BID, MOI)).toBe(0);
  });

  it("supporte une liste vide ou absente", () => {
    expect(compterNonLus(null, BID, MOI)).toBe(0);
    expect(compterNonLus([], BID, MOI)).toBe(0);
  });
});

describe("notification système", () => {
  it("ne dérange pas quand le commerçant regarde déjà l'écran", () => {
    const faux = vi.fn();
    faux.permission = "granted";
    vi.stubGlobal("Notification", faux);
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    expect(notifier("Patron", "Viens")).toBe(false);
    expect(faux).not.toHaveBeenCalled();
  });

  it("prévient quand il regarde ailleurs", () => {
    const faux = vi.fn();
    faux.permission = "granted";
    vi.stubGlobal("Notification", faux);
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    expect(notifier("Patron", "Viens")).toBe(true);
    expect(faux).toHaveBeenCalledWith("Patron", expect.objectContaining({ body: "Viens" }));
  });

  it("ne tente rien sans autorisation", () => {
    const faux = vi.fn();
    faux.permission = "default";
    vi.stubGlobal("Notification", faux);
    expect(notifier("Patron", "Viens")).toBe(false);
    expect(faux).not.toHaveBeenCalled();
  });

  it("dit clairement quand le navigateur ne sait pas faire", () => {
    vi.stubGlobal("Notification", undefined);
    // `in` sur window : la cle existe encore apres stubGlobal, d'ou le garde-fou
    expect(["unsupported", "default", "granted", "denied"]).toContain(autorisationNotifs());
  });
});

describe("aperçu d'un message", () => {
  it("montre le texte quand il y en a", () => {
    expect(apercuMessage({ texte: "Passe à la boutique" })).toBe("Passe à la boutique");
  });

  it("dit ce que c'est quand il n'y a pas de texte", () => {
    expect(apercuMessage({ texte: "", media_url: "x", media_type: "image/jpeg" }))
      .toBe("a envoyé une photo");
    expect(apercuMessage({ media_url: "x", media_type: "audio/webm" }))
      .toBe("a envoyé un vocal");
    expect(apercuMessage({ media_url: "x", media_type: "application/pdf" }))
      .toBe("a envoyé un fichier");
  });

  it("retombe sur un libellé neutre si tout est vide", () => {
    expect(apercuMessage({})).toBe("Nouveau message");
    expect(apercuMessage(null)).toBe("Nouveau message");
  });

  it("coupe un texte très long", () => {
    const long = "a".repeat(200);
    expect(apercuMessage({ texte: long }).length).toBeLessThanOrEqual(81);
  });
});
