import { describe, it, expect } from "vitest";
import { normaliserTel, PAYS_DISPO, appliquerPays, PAYS } from "../theme";

const pays = (code) => PAYS_DISPO.find(p => p.code === code);
const CI = pays("CI"), ML = pays("ML"), SN = pays("SN"), BJ = pays("BJ");

describe("normaliserTel — le bug du commerçant malien", () => {
  it("n'ajoute plus 225 devant un numéro malien quand le pays est le Mali", () => {
    // Le bug signalé : 8 chiffres maliens devenaient 225 + 8 chiffres (Côte d'Ivoire).
    expect(normaliserTel("76 12 34 56", ML)).toBe("22376123456");
    expect(normaliserTel("76123456", ML)).not.toContain("225");
  });

  it("garde le bon comportement ivoirien", () => {
    expect(normaliserTel("07 69 69 14 15", CI)).toBe("2250769691415");
    expect(normaliserTel("0769691415", CI)).toBe("2250769691415");
  });

  it("ne touche jamais un numéro écrit avec + ou 00", () => {
    expect(normaliserTel("+223 76 12 34 56", CI)).toBe("22376123456");
    expect(normaliserTel("00223 76123456", CI)).toBe("22376123456");
    expect(normaliserTel("+33 6 12 34 56 78", ML)).toBe("33612345678");
  });

  it("n'ajoute pas deux fois l'indicatif", () => {
    expect(normaliserTel("22376123456", ML)).toBe("22376123456");
    expect(normaliserTel("2250769691415", CI)).toBe("2250769691415");
  });

  it("gère un pays à plusieurs longueurs (Bénin : 10 chiffres depuis 2024, 8 avant)", () => {
    expect(normaliserTel("0196123456", BJ)).toBe("2290196123456");
    expect(normaliserTel("96123456", BJ)).toBe("22996123456");
  });

  it("met l'indicatif sénégalais sur 9 chiffres", () => {
    expect(normaliserTel("77 123 45 67", SN)).toBe("221771234567");
  });

  it("laisse tel quel un numéro plus long qu'un numéro local du pays", () => {
    // 11 chiffres alors qu'un numéro local malien en fait 8 : un indicatif y est déjà.
    expect(normaliserTel("22376123456", ML)).toBe("22376123456");
    expect(normaliserTel("33612345678", ML)).toBe("33612345678");
  });

  it("renvoie vide sur une entrée vide ou sans chiffre", () => {
    expect(normaliserTel("", CI)).toBe("");
    expect(normaliserTel(null, CI)).toBe("");
    expect(normaliserTel("   ", CI)).toBe("");
    expect(normaliserTel("appeler le patron", CI)).toBe("");
  });
});

describe("PAYS_DISPO", () => {
  it("a la Côte d'Ivoire en premier, pour ne rien changer aux comptes en place", () => {
    expect(PAYS_DISPO[0].code).toBe("CI");
    expect(PAYS.indicatif).toBeTruthy();
  });

  it("n'a aucun doublon de code ni d'indicatif incohérent", () => {
    const codes = PAYS_DISPO.map(p => p.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const p of PAYS_DISPO) {
      expect(p.indicatif).toMatch(/^\d{2,3}$/);
      expect(p.longueurs.length).toBeGreaterThan(0);
      expect(p.nom).toBeTruthy();
    }
  });

  it("appliquerPays renvoie le pays choisi, et la Côte d'Ivoire si le code est inconnu", () => {
    expect(appliquerPays("ML").code).toBe("ML");
    expect(appliquerPays("XX").code).toBe("CI");
    appliquerPays("CI");
  });
});
