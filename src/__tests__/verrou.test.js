import { describe, it, expect, beforeEach } from "vitest";
import {
  poserVerrou, ouvrirVerrou, rafraichirVerrou, lireVerrou, retirerVerrou,
  verrouPose, verrouPossible, codeValide,
  LONGUEUR_CODE, ESSAIS_AVANT_BLOCAGE, ESSAIS_AVANT_EFFACEMENT,
} from "../verrou";

// Le verrou garde la session de la boutique sur un téléphone qui peut changer
// de mains. Ces tests vérifient la propriété qui compte : sans le bon code,
// le contenu du téléphone ne donne RIEN.

const JETON = "ey-faux-refresh-token-abc123";
const poser = (code = "123456") =>
  poserVerrou({ code, refreshToken: JETON, nom: "Moussa", email: "moussa@example.com" });

beforeEach(() => { localStorage.clear(); });

describe("Verrou — le navigateur sait chiffrer", () => {
  it("est possible dans cet environnement", () => {
    expect(verrouPossible()).toBe(true);
  });
});

describe("Verrou — forme du code", () => {
  it(`exige ${LONGUEUR_CODE} chiffres`, () => {
    expect(codeValide("123456")).toBe(true);
    expect(codeValide("12345")).toBe(false);
    expect(codeValide("1234567")).toBe(false);
    expect(codeValide("12345a")).toBe(false);
    expect(codeValide("")).toBe(false);
    expect(codeValide(123456)).toBe(false);
  });

  it("refuse de poser un verrou avec un code trop court", async () => {
    const r = await poserVerrou({ code: "1234", refreshToken: JETON });
    expect(r.ok).toBe(false);
  });

  it("refuse de poser un verrou sans session", async () => {
    const r = await poserVerrou({ code: "123456", refreshToken: "" });
    expect(r.ok).toBe(false);
  });
});

describe("Verrou — poser puis ouvrir", () => {
  it("rend le jeton quand le code est bon", async () => {
    await poser("246810");
    const r = await ouvrirVerrou("246810");
    expect(r.ok).toBe(true);
    expect(r.refreshToken).toBe(JETON);
  });

  it("refuse un code faux", async () => {
    await poser("246810");
    const r = await ouvrirVerrou("111111");
    expect(r.ok).toBe(false);
    expect(r.refreshToken).toBeUndefined();
  });

  it("garde le nom à afficher, mais JAMAIS le jeton en clair", async () => {
    await poser();
    const v = lireVerrou();
    expect(v.nom).toBe("Moussa");                       // affiché sur l'écran de déverrouillage
    expect(JSON.stringify(v)).not.toContain(JETON);     // le secret n'est nulle part
    expect(JSON.stringify(v)).not.toContain("123456");  // le code non plus
  });

  it("produit un paquet différent à chaque fois, même code et même jeton", async () => {
    await poser("246810");
    const a = lireVerrou().paquet;
    localStorage.clear();
    await poser("246810");
    // Sel et vecteur tirés au hasard : deux appareils ne donnent pas le même
    // paquet, donc on ne peut pas reconnaître un code en comparant les paquets.
    expect(lireVerrou().paquet).not.toBe(a);
  });
});

describe("Verrou — quelqu'un prend le téléphone", () => {
  it("compte les essais ratés", async () => {
    await poser("246810");
    await ouvrirVerrou("000000");
    expect(lireVerrou().essais).toBe(1);
    await ouvrirVerrou("000001");
    expect(lireVerrou().essais).toBe(2);
  });

  it("signale le blocage au bout de 5 essais", async () => {
    await poser("246810");
    let r;
    for (let i = 0; i < ESSAIS_AVANT_BLOCAGE; i++) r = await ouvrirVerrou("000000");
    expect(r.bloque).toBe(true);
  });

  it("efface la session après 10 essais : le téléphone ne donne plus rien", async () => {
    await poser("246810");
    let r;
    for (let i = 0; i < ESSAIS_AVANT_EFFACEMENT; i++) r = await ouvrirVerrou("000000");
    expect(r.efface).toBe(true);
    expect(verrouPose()).toBe(false);
    // Et le bon code ne sert plus à rien non plus : il n'y a plus rien à ouvrir
    expect((await ouvrirVerrou("246810")).ok).toBe(false);
  });

  it("remet le compteur à zéro dès que le bon code est tapé", async () => {
    await poser("246810");
    await ouvrirVerrou("000000");
    await ouvrirVerrou("000000");
    expect(lireVerrou().essais).toBe(2);
    await ouvrirVerrou("246810");
    expect(lireVerrou().essais).toBe(0);
  });
});

describe("Verrou — rotation du jeton", () => {
  it("rechiffre le nouveau jeton, pour que le 2e déverrouillage marche", async () => {
    await poser("246810");
    // Supabase renvoie un nouveau jeton à chaque ouverture : l'ancien est mort
    await rafraichirVerrou("246810", "nouveau-jeton-xyz");
    const r = await ouvrirVerrou("246810");
    expect(r.ok).toBe(true);
    expect(r.refreshToken).toBe("nouveau-jeton-xyz");
  });

  it("conserve le nom du propriétaire après rotation", async () => {
    await poser("246810");
    await rafraichirVerrou("246810", "nouveau-jeton-xyz");
    expect(lireVerrou().nom).toBe("Moussa");
  });
});

describe("Verrou — retrait volontaire", () => {
  it("s'enlève et ne laisse aucune trace", async () => {
    await poser();
    retirerVerrou();
    expect(verrouPose()).toBe(false);
    expect(localStorage.getItem("gollam_verrou")).toBe(null);
  });
});
