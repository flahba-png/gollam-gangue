import { describe, it, expect } from "vitest";
import { ALPHABET, LONGUEUR, genererUn, genererLot, nettoyer, formater, messageErreur, MESSAGES } from "../codes";

describe("les codes d'activation", () => {
  it("n'emploie aucun caractère qui se confond", () => {
    // O/0, I/L/1 : chaque confusion est un client bloqué et un appel pour toi.
    for (const c of "O0IL1") {
      expect(ALPHABET.includes(c), `${c} se confond avec un autre`).toBe(false);
    }
    expect(new Set(ALPHABET).size, "aucun doublon dans l'alphabet").toBe(ALPHABET.length);
  });

  it("se lit en groupes, et se renettoie à l'identique", () => {
    const code = genererUn();
    expect(code).toMatch(/^GLM-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(nettoyer(code)).toHaveLength(3 + LONGUEUR); // GLM + 8
  });

  it("accepte ce qu'un commerçant tape vraiment", () => {
    // Minuscules, espaces, tirets oubliés : tout doit mener au même code.
    const attendu = "GLM4K7P9XQ2";
    expect(nettoyer("GLM-4K7P-9XQ2")).toBe(attendu);
    expect(nettoyer("glm4k7p9xq2")).toBe(attendu);
    expect(nettoyer("  GLM 4K7P 9XQ2  ")).toBe(attendu);
    expect(nettoyer("glm-4k7p-9xq2")).toBe(attendu);
  });

  it("ne produit pas deux fois le même code dans un lot", () => {
    const lot = genererLot(500);
    expect(lot).toHaveLength(500);
    expect(new Set(lot).size, "un doublon bloquerait un client sans explication").toBe(500);
  });

  it("tire au hasard, pas en suite", () => {
    const a = genererLot(50), b = genererLot(50);
    expect(a.filter(c => b.includes(c))).toHaveLength(0);
  });

  it("parle au commerçant, pas au développeur", () => {
    for (const cle of Object.keys(MESSAGES)) {
      const m = messageErreur(cle);
      expect(m.length, `${cle} doit dire quoi faire`).toBeGreaterThan(20);
      expect(m, `${cle} ne doit pas parler technique`).not.toMatch(/erreur|null|undefined|SQL|RPC/i);
    }
    expect(messageErreur("quelque_chose_d_inattendu")).toBe(MESSAGES.inconnu);
  });

  it("formate un code brut tel qu'il sera lu", () => {
    expect(formater("ABCD2345")).toBe("GLM-ABCD-2345");
  });
});
