/* ON NE POUVAIT PAS EFFACER LE 1.

   Signalé par le patron le 18 décembre 2026, dans ses mots : « c'est comme
   si le 1 vient automatiquement ».

   L'ancien code faisait `Math.max(1, parseInt(q) || 1)` À CHAQUE FRAPPE.
   Effacer le chiffre laissait le champ vide une fraction de seconde, puis
   le 1 revenait tout seul. Pour vendre 3 articles, le commerçant devait se
   battre avec son propre champ — le geste le plus répété de sa journée.

   La correction sépare le texte EN COURS DE FRAPPE du panier : le champ
   peut rester vide le temps qu'on tape, mais le panier ne reçoit jamais
   qu'un nombre valide. Et le contenu est sélectionné dès qu'on touche le
   champ, donc taper 3 remplace le 1 sans avoir à l'effacer. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const src = () => readFileSync("src/components/SaisieForm.jsx", "utf8");

describe("la quantité s'efface et se remplace sans se battre", () => {
  it("LE 1 NE REVIENT PLUS À CHAQUE FRAPPE", () => {
    /* Le cœur du défaut. Si cette borne revient dans la saisie, le champ
       redevient impossible à vider. */
    expect(src()).not.toMatch(/const majQte = \(id, q\) => setPanier[\s\S]{0,120}parseInt\(q\) \|\| 1/);
  });

  it("le texte en cours de frappe est gardé à part du panier", () => {
    const s = src();
    expect(s).toMatch(/const \[qteEnCours, setQteEnCours\] = useState\(\{\}\)/);
    expect(s).toMatch(/value=\{qteEnCours\[l\.produitId\] \?\? l\.qte\}/);
  });

  it("LE PANIER NE REÇOIT QU'UN NOMBRE VALIDE, jamais un champ vide", () => {
    /* C'est ce qui permet au champ d'être vide sans que le total, la marge
       ou l'enregistrement ne voient une quantité absurde. */
    const s = src();
    const i = s.indexOf("const majQte");
    expect(s.slice(i, i + 420)).toMatch(/Number\.isFinite\(n\) && n >= 1/);
  });

  it("toucher le champ sélectionne le chiffre : taper 3 remplace le 1", () => {
    const s = src();
    const i = s.indexOf('title="Quantité"');
    expect(i).toBeGreaterThan(-1);
    expect(s.slice(i, i + 320)).toMatch(/onFocus=\{e => e\.target\.select\(\)\}/);
  });

  it("et quitter le champ range le brouillon", () => {
    const s = src();
    const i = s.indexOf('title="Quantité"');
    expect(s.slice(i, i + 420)).toMatch(/onBlur=\{\(\) => finQte\(l\.produitId\)\}/);
  });

  it("LE PRIX SOUFFRAIT DU MÊME DÉFAUT, il est corrigé pareil", () => {
    // Effacer le dernier chiffre d'un prix remettait 0 aussitôt.
    const s = src();
    expect(s).not.toMatch(/const majPu = \(id, v\) => setPanier/);
    expect(s).toMatch(/value=\{puEnCours\[l\.produitId\] \?\? l\.pu\}/);
  });
});

describe("le panier se vérifie sans lire", () => {
  it("LA PHOTO RESTE sur la ligne du panier", () => {
    /* Le commerçant vient de choisir son article par l'image. Sans photo
       ici, il ne peut plus vérifier ce qu'il vend avant d'enregistrer. */
    expect(src()).toMatch(/vignettes\[l\.produitId\]\s*\n?\s*\? <img/);
  });

  it("le retrait n'est plus collé au chiffre", () => {
    /* Collé à la quantité, un doigt qui glisse effaçait l'article au lieu
       de le compter. Il remonte sur la ligne du nom, en retrait. */
    const s = src();
    const i = s.indexOf('aria-label="Retirer du panier"');
    expect(i).toBeGreaterThan(-1);
    expect(s.slice(i, i + 260)).toMatch(/padding: "6px 2px 6px 14px"/);
    expect(s.slice(i, i + 260)).not.toMatch(/C\.red \+ "22"/);
  });

  it("le total de la ligne se lit directement", () => {
    expect(src()).toMatch(/fmt\(l\.pu \* l\.qte\)/);
  });
});

describe("les modes de paiement tombent en face", () => {
  it("UNE GRILLE FIXE, PAS UN ENROULEMENT", () => {
    /* Avec « flex: 1 1 30% » + flexWrap, la rangée de trois boutons en
       mettait un tiers chacun, mais la rangée de deux les étirait à la
       moitié : les bords ne tombaient pas en face. Signalé par le patron
       le 18 décembre 2026. */
    const s = readFileSync("src/components/SaisieForm.jsx", "utf8");
    const i = s.indexOf("{MODES_PAIEMENT.map(m => (");
    expect(i).toBeGreaterThan(-1);
    const avant = s.slice(Math.max(0, i - 700), i);
    expect(avant).toMatch(/gridTemplateColumns: "repeat\(3, 1fr\)"/);
    expect(avant).not.toMatch(/flex: "1 1 30%"/);
  });
});

describe("la miniature des articles reste nette quand on l'agrandit", () => {
  it("320 PX, pas 200", () => {
    /* À 200 px elle était nette à 94 px d'affichage, et floue dès qu'on
       l'agrandissait — ce qui rate exactement le commerçant qui ne lit pas
       et se repère à l'image. Un écran ordinaire demande deux vrais pixels
       pour chaque pixel affiché. */
    const s = readFileSync("src/components/Stock.jsx", "utf8");
    expect(s).toMatch(/const VIGNETTE_PX = 320;/);
    expect(s).not.toMatch(/const VIGNETTE_PX = 200;/);
  });

  it("LES PHOTOS DE CLIENTS RESTENT PETITES, elles s'affichent en petit", () => {
    // Les agrandir alourdirait la synchronisation sans rien apporter.
    const s = readFileSync("src/components/SuiviClient.jsx", "utf8");
    expect(s).toMatch(/const VIGNETTE_PX = 200;/);
  });

  it("la miniature se refabrique depuis la photo d'origine", () => {
    /* C'est ce qui permet aux articles déjà photographiés de récupérer une
       miniature nette à leur prochaine modification, sans reprendre la photo. */
    const s = readFileSync("src/components/Stock.jsx", "utf8");
    expect(s).toMatch(/vignetteDepuisDataUrl\(editData\.photo, VIGNETTE_PX, VIGNETTE_Q\)/);
  });
});
