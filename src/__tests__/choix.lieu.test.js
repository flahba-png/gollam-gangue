import { describe, it, expect } from "vitest";
import fs from "node:fs";

/* Le nom de la boutique dans l'entête ouvrait les RÉGLAGES — exactement ce
   que fait l'icône juste à côté. Deux chemins pour une seule chose ; le
   patron l'a relevé le 9 déc. 2026 : « on touche le haut, c'est l'écran
   paramètres qui sort ».
   Le titre mène maintenant au changement de lieu, ce qu'il annonce. */

const src = fs.readFileSync("src/App.jsx", "utf8");
const lignes = src.split(String.fromCharCode(10));
/* Une fenêtre AUTOUR du repère, pas seulement après lui : le « onClick » d'un
   bouton JSX est souvent sur la ligne précédant son aria-label. La première
   version de ce test ne lisait que vers l'avant, et accusait donc le titre
   d'ouvrir les réglages alors que c'était le bouton suivant qu'elle lisait. */
const autour = (repere, avant = 3, apres = 3) => {
  const i = lignes.findIndex(l => l.includes(repere));
  if (i === -1) return "";
  return lignes.slice(Math.max(0, i - avant), i + apres + 1).join(String.fromCharCode(10));
};
const bloc = (depuis, taille = 700) => src.slice(src.indexOf(depuis), src.indexOf(depuis) + taille);

describe("le nom du lieu dans l'entête", () => {
  it("n'ouvre plus les réglages : ce serait un doublon de l'icône voisine", () => {
    const b = autour('aria-label="Changer de boutique"', 2, 1);
    expect(b, "le titre ne doit plus mener au même écran que l'icône de compte")
      .not.toContain("setCompteOuvert(true)");
    expect(b).toContain("setChoixLieu(true)");
  });

  it("n'est cliquable que s'il existe vraiment un autre lieu", () => {
    expect(src).toContain("const plusieursLieux = boutiques.length > 1;");
    expect(src, "sinon le titre reste un simple texte, sans promesse non tenue")
      .toMatch(/plusieursLieux \? \(/);
  });

  it("l'icône de compte, elle, garde les réglages", () => {
    const b = autour('aria-label="Mon compte"', 0, 0);
    expect(b).toContain("setCompteOuvert(true)");
  });

  it("le panneau change réellement de boutique", () => {
    const b = bloc("{choixLieu && (", 3000);
    expect(b, "choisir un lieu doit l'activer et fermer le panneau")
      .toContain("setBoutiqueActive(b); setVueGlobale(false); setChoixLieu(false);");
    expect(b, "le patron garde la vue globale").toContain("setVueGlobale(true);");
    expect(b, "chaque ligne doit rester attrapable au doigt").toContain("minHeight: 52");
  });

  it("le geste retour ferme ce panneau comme les autres", () => {
    expect(src).toMatch(/\{ nom: "choixLieu", actif: choixLieu, fermer: \(\) => setChoixLieu\(false\) \}/);
  });

  it("le fond ne défile pas derrière le panneau ouvert", () => {
    expect(src).toContain("useBloquerFond(menuPlus || choixLieu);");
  });
});
