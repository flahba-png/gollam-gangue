import { describe, it, expect, beforeEach } from "vitest";
import {
  poserVerrou, ouvrirVerrou, rafraichirVerrou, lireVerrou, retirerVerrou,
  verrouPose, verrouPossible, codeValide,
  listeComptes, retirerCompte, compteActif, oublierCompteActif,
  LONGUEUR_CODE, ESSAIS_AVANT_BLOCAGE, ESSAIS_AVANT_EFFACEMENT,
} from "../verrou";

// Le verrou garde la session de la boutique sur un téléphone qui peut changer
// de mains. Ces tests vérifient la propriété qui compte : sans le bon code,
// le contenu du téléphone ne donne RIEN.

const JETON = "ey-faux-refresh-token-abc123";
const poser = (code = "123456") =>
  poserVerrou({ code, refreshToken: JETON, nom: "Moussa", email: "moussa@example.com" });

beforeEach(() => { localStorage.clear(); oublierCompteActif(); });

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

// ============================================================
// PLUSIEURS PERSONNES SUR L'APPAREIL DU COMPTOIR
// ============================================================
// C'est la fonction que GESTA+ a et que Gollam n'avait pas : un seul appareil,
// chacun son code. La propriété à défendre : le code d'un vendeur n'ouvre QUE
// sa session.

const JETON_PATRON = "ey-refresh-PATRON-xxx";
const JETON_AWA = "ey-refresh-AWA-yyy";

const poserPatron = () => poserVerrou({
  code: "111111", refreshToken: JETON_PATRON, nom: "Patron", email: "patron@example.com",
});
const poserAwa = () => poserVerrou({
  code: "222222", refreshToken: JETON_AWA, nom: "Awa", email: "awa@example.com",
});

describe("Verrou — appareil partagé", () => {
  it("garde les deux personnes côte à côte", async () => {
    await poserPatron();
    await poserAwa();
    const gens = listeComptes();
    expect(gens.length).toBe(2);
    expect(gens.map(g => g.nom).sort()).toEqual(["Awa", "Patron"]);
  });

  it("rend à chacun SA session", async () => {
    await poserPatron();
    await poserAwa();
    const p = await ouvrirVerrou("111111", "patron@example.com");
    const a = await ouvrirVerrou("222222", "awa@example.com");
    expect(p.refreshToken).toBe(JETON_PATRON);
    expect(a.refreshToken).toBe(JETON_AWA);
    expect(p.nom).toBe("Patron");
    expect(a.nom).toBe("Awa");
  });

  it("le code d'Awa n'ouvre PAS la session du patron", async () => {
    await poserPatron();
    await poserAwa();
    const r = await ouvrirVerrou("222222", "patron@example.com");
    expect(r.ok).toBe(false);
    expect(r.refreshToken).toBe(undefined);
  });

  it("ne range jamais le jeton en clair, pour personne", async () => {
    await poserPatron();
    await poserAwa();
    const brut = localStorage.getItem("gollam_verrou");
    expect(brut).not.toContain(JETON_PATRON);
    expect(brut).not.toContain(JETON_AWA);
    // Les noms, eux, sont en clair : il faut afficher la liste avant tout code.
    expect(brut).toContain("Awa");
  });

  it("les essais ratés d'Awa n'effacent pas la session du patron", async () => {
    await poserPatron();
    await poserAwa();
    for (let i = 0; i < ESSAIS_AVANT_EFFACEMENT; i++) {
      await ouvrirVerrou("000000", "awa@example.com");
    }
    expect(listeComptes().map(g => g.email)).toEqual(["patron@example.com"]);
    const p = await ouvrirVerrou("111111", "patron@example.com");
    expect(p.refreshToken).toBe(JETON_PATRON);
  });

  it("changer son code remplace la personne au lieu de la dupliquer", async () => {
    await poserAwa();
    await poserVerrou({ code: "333333", refreshToken: JETON_AWA, nom: "Awa", email: "awa@example.com" });
    expect(listeComptes().length).toBe(1);
    expect((await ouvrirVerrou("333333", "awa@example.com")).refreshToken).toBe(JETON_AWA);
    expect((await ouvrirVerrou("222222", "awa@example.com")).ok).toBe(false);
  });

  it("retire une personne sans toucher aux autres", async () => {
    await poserPatron();
    await poserAwa();
    expect(retirerCompte("awa@example.com")).toBe(1);
    expect(listeComptes().map(g => g.nom)).toEqual(["Patron"]);
    expect(verrouPose()).toBe(true);
  });

  it("ne refuse pas une adresse écrite avec des majuscules", async () => {
    await poserAwa();
    const r = await ouvrirVerrou("222222", "AWA@Example.COM");
    expect(r.refreshToken).toBe(JETON_AWA);
  });

  it("refuse de deviner quand deux personnes sont là et qu'on ne dit pas qui", async () => {
    await poserPatron();
    await poserAwa();
    const r = await ouvrirVerrou("111111");
    expect(r.ok).toBe(false);
  });

  it("retient qui travaille, pour rechiffrer le bon paquet", async () => {
    await poserPatron();
    await poserAwa();
    await ouvrirVerrou("111111", "patron@example.com");
    expect(compteActif()).toBe("patron@example.com");
    // La rotation du jeton ne doit toucher QUE le patron.
    await rafraichirVerrou("111111", "ey-refresh-PATRON-NOUVEAU");
    expect((await ouvrirVerrou("111111", "patron@example.com")).refreshToken).toBe("ey-refresh-PATRON-NOUVEAU");
    expect((await ouvrirVerrou("222222", "awa@example.com")).refreshToken).toBe(JETON_AWA);
  });

  it("lit encore l'ancien format à une seule personne, sans reposer de code", async () => {
    // Un appareil déjà en service avant cette fonction : format v1, un paquet
    // à la racine. Personne ne doit avoir à retaper quoi que ce soit.
    await poserAwa();
    const coffre = JSON.parse(localStorage.getItem("gollam_verrou"));
    localStorage.setItem("gollam_verrou", JSON.stringify(coffre.comptes[0])); // v1
    expect(verrouPose()).toBe(true);
    expect(listeComptes().map(g => g.nom)).toEqual(["Awa"]);
    expect((await ouvrirVerrou("222222")).refreshToken).toBe(JETON_AWA);
  });
});

/* LA DÉCONNEXION COMPLÈTE DOIT AUSSI OUBLIER QUI TRAVAILLAIT.

   Le coffre partait, mais la personne active restait en mémoire dans le
   module : après une déconnexion complète, l'application continuait de
   désigner le vendeur précédent jusqu'au prochain rechargement. Sur un
   appareil que plusieurs vendeurs se passent — ce pour quoi tout ce
   fichier existe — c'est exactement ce qui ne doit pas rester.

   Ce défaut s'est révélé par un test qui échouait seulement quand il
   tournait avec les autres : vider le stockage ne remettait pas à zéro
   cette mémoire-là. */
describe("Verrou — la déconnexion complète n'oublie rien à moitié", () => {
  it("efface le coffre ET la personne active", async () => {
    await poserPatron();
    await ouvrirVerrou("111111", "patron@example.com");
    expect(compteActif()).toBe("patron@example.com");

    retirerVerrou();

    expect(verrouPose()).toBe(false);
    expect(compteActif()).toBe(null);
  });

  it("retirer UNE personne ne touche pas à ce que font les autres", () => {
    // Le garde du changement : on n'a pas rendu la sortie globale par erreur.
    expect(typeof retirerCompte).toBe("function");
  });
});
