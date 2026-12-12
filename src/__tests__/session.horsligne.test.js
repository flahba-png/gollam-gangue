import { describe, it, expect } from "vitest";
import { sessionStockee, sessionDeSecours } from "../session";

// Un faux stockage, parce que celui de jsdom est enveloppé dans un Proxy et
// qu'on veut surtout contrôler les clés présentes.
const fauxStockage = (entrees) => {
  const cles = Object.keys(entrees);
  return {
    length: cles.length,
    key: (i) => cles[i] ?? null,
    getItem: (k) => (k in entrees ? entrees[k] : null),
  };
};

const SESSION = {
  access_token: "jeton-expire",
  refresh_token: "jeton-renouvellement",
  expires_at: 1,
  user: { id: "u-1", email: "boutique@exemple.ci" },
};

const ERREUR_RESEAU = { name: "AuthRetryableFetchError", message: "Failed to fetch" };

describe("session de secours hors ligne", () => {
  it("retrouve la session que Supabase a laissée sur l'appareil", () => {
    const s = sessionStockee(fauxStockage({ "sb-abcdef-auth-token": JSON.stringify(SESSION) }));
    expect(s?.user?.id).toBe("u-1");
  });

  it("accepte l'ancien format, où le jeton est sous currentSession", () => {
    const s = sessionStockee(fauxStockage({
      "sb-abcdef-auth-token": JSON.stringify({ currentSession: SESSION, expiresAt: 1 }),
    }));
    expect(s?.user?.id).toBe("u-1");
  });

  it("ignore les autres clés du stockage", () => {
    const s = sessionStockee(fauxStockage({
      gollam_verrou: "[]",
      "gollam_cache_u-1": JSON.stringify({ historique: [] }),
    }));
    expect(s).toBeNull();
  });

  it("refuse une session mutilée : ouvrir l'app dessus serait pire", () => {
    const sansRefresh = { ...SESSION, refresh_token: "" };
    const sansUser = { ...SESSION, user: null };
    expect(sessionStockee(fauxStockage({ "sb-a-auth-token": JSON.stringify(sansRefresh) }))).toBeNull();
    expect(sessionStockee(fauxStockage({ "sb-a-auth-token": JSON.stringify(sansUser) }))).toBeNull();
  });

  it("ne lève rien sur un JSON abîmé", () => {
    expect(sessionStockee(fauxStockage({ "sb-a-auth-token": "{pas du json" }))).toBeNull();
  });

  // ---- Le cas réel signalé : jeton expiré + données coupées ----

  it("reprend la session quand le renouvellement échoue faute de réseau", () => {
    const s = sessionDeSecours(
      ERREUR_RESEAU,
      fauxStockage({ "sb-abcdef-auth-token": JSON.stringify(SESSION) }),
    );
    expect(s?.user?.id).toBe("u-1");
  });

  it("reprend la session même sans erreur quand le téléphone est hors ligne", () => {
    const vrai = Object.getOwnPropertyDescriptor(Navigator.prototype, "onLine");
    Object.defineProperty(Navigator.prototype, "onLine", { get: () => false, configurable: true });
    try {
      const s = sessionDeSecours(null, fauxStockage({ "sb-a-auth-token": JSON.stringify(SESSION) }));
      expect(s?.user?.id).toBe("u-1");
    } finally {
      if (vrai) Object.defineProperty(Navigator.prototype, "onLine", vrai);
    }
  });

  it("ne se replie PAS quand la base a vraiment refusé la session", () => {
    // Jeton révoqué, mot de passe changé, déconnexion ailleurs : ce n'est pas
    // une coupure, et il faut se reconnecter pour de bon.
    const erreur = { name: "AuthApiError", message: "Invalid Refresh Token: Already Used", status: 400 };
    const s = sessionDeSecours(erreur, fauxStockage({ "sb-a-auth-token": JSON.stringify(SESSION) }));
    expect(s).toBeNull();
  });

  it("ne se replie pas en ligne sans erreur : personne n'est connecté", () => {
    const s = sessionDeSecours(null, fauxStockage({ "sb-a-auth-token": JSON.stringify(SESSION) }));
    expect(s).toBeNull();
  });

  it("n'invente rien quand le verrou a effacé la session en clair", () => {
    // Appareil protégé par un code : il ne reste que le paquet chiffré.
    // L'écran de code doit s'afficher, pas une session sortie de nulle part.
    const s = sessionDeSecours(ERREUR_RESEAU, fauxStockage({ gollam_verrou: "[{\"email\":\"a@b.ci\"}]" }));
    expect(s).toBeNull();
  });
});
