/* LA PASTILLE DES CRÉDITS REDESCEND QUAND ON PAIE — 30 décembre 2026.

   « Quand le nombre de crédits augmente, ça augmente. Mais quand les
   crédits sont réglés, ça ne diminue pas. »

   La pastille comptait `credits.length` : toutes les fiches jamais
   créées. Depuis le 27 décembre une dette remboursée n'est plus
   effacée — elle reste avec `reste_a_payer` à zéro, parce que
   l'historique des dettes est le dossier du client. L'écran écartait
   les fiches soldées ; la pastille, non.

   Ce fichier garde le COMPORTEMENT — « le compteur suit ce qu'on doit
   encore » — et non la forme du code. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import {
  estOuverte, dettesOuvertes, compterDettesOuvertes, totalDettesOuvertes,
} from "../dettes";

const fiche = (reste, avance = 0) => ({
  client: "Client", article: "Sac", total: reste + avance,
  avance, reste_a_payer: reste,
});

describe("ce qui compte comme dette", () => {
  it("UNE DETTE SOLDÉE NE COMPTE PLUS", () => {
    /* Le défaut signalé, dans sa forme la plus simple. */
    expect(estOuverte(fiche(0, 5000))).toBe(false);
    expect(compterDettesOuvertes([fiche(0, 5000)])).toBe(0);
  });

  it("mais sa fiche reste au carnet", () => {
    /* On ne l'efface pas : c'est le dossier du client. La pastille
       l'ignore, la base la garde — les deux à la fois. */
    const fiches = [fiche(0, 5000), fiche(2000)];
    expect(fiches).toHaveLength(2);
    expect(compterDettesOuvertes(fiches)).toBe(1);
  });

  it("UN RÈGLEMENT PARTIEL COMPTE ENCORE", () => {
    /* Le client a versé la moitié : il doit toujours. Une pastille qui
       retomberait au premier versement serait aussi fausse que celle
       qui ne retombe jamais. */
    expect(compterDettesOuvertes([fiche(3000, 7000)])).toBe(1);
  });

  it("et le compteur redescend versement après versement", () => {
    const avant = [fiche(5000), fiche(3000), fiche(1000)];
    expect(compterDettesOuvertes(avant)).toBe(3);
    const apres = [fiche(0, 5000), fiche(3000), fiche(0, 1000)];
    expect(compterDettesOuvertes(apres)).toBe(1);
  });

  it("UN TROP-PERÇU N'EST PAS UNE DETTE", () => {
    /* `reste_a_payer` négatif veut dire que le client a versé plus que
       sa dette : erreur de saisie ou avoir. Le commerçant n'a rien à
       réclamer, et la pastille ne doit pas l'envoyer relancer
       quelqu'un qui ne lui doit rien. */
    expect(estOuverte(fiche(-500, 5500))).toBe(false);
    expect(compterDettesOuvertes([fiche(-500, 5500)])).toBe(0);
  });

  it("une fiche sans montant ne fait pas tomber le compte", () => {
    expect(compterDettesOuvertes([{}, { reste_a_payer: null }, fiche(100)])).toBe(1);
    expect(compterDettesOuvertes()).toBe(0);
    expect(compterDettesOuvertes(null)).toBe(0);
  });

  it("le total ne somme que ce qu'on doit encore", () => {
    expect(totalDettesOuvertes([fiche(2000), fiche(0, 9000), fiche(500)])).toBe(2500);
  });
});

describe("LA PASTILLE ET L'ÉCRAN LISENT LA MÊME CHOSE", () => {
  /* Le vrai sujet. Deux calculs séparés pour « qui me doit encore de
     l'argent » donneraient un jour 12 d'un côté et 11 de l'autre — et
     c'est exactement comme ça que ce défaut est né. */
  it("le compteur est tiré de la liste affichée, pas recompté à part", () => {
    const fiches = [fiche(2000), fiche(0, 9000), fiche(500), fiche(-100, 600)];
    expect(compterDettesOuvertes(fiches)).toBe(dettesOuvertes(fiches).length);
  });

  it("aucune pastille de l'application ne compte les fiches brutes", () => {
    const app = readFileSync("src/App.jsx", "utf8");
    expect(app).not.toMatch(/badge:\s*credits\.length/);
    expect(app).toMatch(/compterDettesOuvertes/);
  });

  it("et l'écran Crédits ne refait pas le filtre dans son coin", () => {
    const ecran = readFileSync("src/components/Credits.jsx", "utf8");
    expect(ecran).toMatch(/dettesOuvertes\(toutesLesFiches\)/);
    expect(ecran).not.toMatch(/toutesLesFiches\s*\|\|\s*\[\]\)\.filter/);
  });
});
