/* Rapprocher ce qui est dit de ce qui est écrit.

   Tout repose sur un renversement : on ne demande pas à la machine de
   comprendre la parole, on lui demande de retrouver, parmi quarante noms
   déjà écrits, celui qui ressemble le plus à ce qu'elle a entendu. Une
   erreur de transcription sur une ou deux lettres ne doit donc rien coûter.

   Ce que ce fichier garde surtout, c'est le refus : proposer le mauvais
   article est pire que n'en proposer aucun. Un commerçant qui ne lit pas ne
   peut pas vérifier que la machine s'est trompée de carton. */
import { describe, it, expect } from "vitest";
import { normaliser, similarite, couverture, score, meilleursNoms, SEUIL_COUVERTURE } from "../vocal";

const CATALOGUE = [
  "BIDON HUILE 1L",
  "CASQUE INTEGRAL",
  "PNEU AVANT 2.75",
  "BATTERIE 12V",
  "CHAINE DE TRANSMISSION",
  "BOUGIE NGK",
  "CHAINE DE TRANSMISSION COMPLETE AVEC PIGNON",
];

describe("Normalisation : accents, casse et ponctuation ne doivent pas séparer", () => {
  it("rapproche « Bidon d'huile » et « bidon dhuile »", () => {
    expect(normaliser("Bidon d'huile")).toBe("bidon d huile");
    expect(normaliser("BIDON  D HUILE")).toBe("bidon d huile");
  });
  it("enlève les accents", () => {
    expect(normaliser("Chaîne de transmission")).toBe("chaine de transmission");
  });
  it("ne plante pas sur du vide", () => {
    expect(normaliser(null)).toBe("");
    expect(normaliser(undefined)).toBe("");
  });
});

describe("Similarité : pardonner les syllabes avalées", () => {
  it("vaut 1 pour deux noms identiques à la casse près", () => {
    expect(similarite("Batterie", "BATTERIE")).toBe(1);
  });
  it("reste haute quand une lettre est fausse", () => {
    expect(similarite("patin", "patain")).toBeGreaterThan(0.6);
  });
  it("reste basse entre deux mots sans rapport", () => {
    expect(similarite("casque", "batterie")).toBeLessThan(0.3);
  });
});

/* Les vrais catalogues n'ont pas des noms de deux mots. Ceux-ci viennent de
   ce qu'on voit en boutique, et c'est sur eux que la première version
   échouait. */
const NOMS_LONGS = [
  "CHAINE DE TRANSMISSION COMPLETE AVEC PIGNON",
  "CASQUE INTEGRAL AVEC VISIERE FUMEE TAILLE L",
  "BIDON HUILE MOTEUR 4 TEMPS 1 LITRE SHELL",
  "BATTERIE 12V 7AH SANS ENTRETIEN YUASA",
];

describe("Couverture : ce qui est dit se trouve-t-il dans ce nom", () => {
  it("vaut 1 quand le mot est entièrement contenu dans le nom", () => {
    expect(couverture("batterie", "BATTERIE 12V 7AH SANS ENTRETIEN YUASA")).toBe(1);
  });
  it("tombe à presque rien pour un mot étranger au nom", () => {
    // Ce qui compte n'est pas la valeur exacte mais qu'elle reste loin du
    // seuil au-delà duquel on croirait à une trouvaille.
    expect(couverture("casque", "BATTERIE 12V 7AH SANS ENTRETIEN YUASA")).toBeLessThan(SEUIL_COUVERTURE / 2);
  });
  it("refuse les mots trop courts, qui ne désignent aucun article", () => {
    expect(couverture("de", "CHAINE DE TRANSMISSION COMPLETE AVEC PIGNON")).toBe(0);
    expect(couverture("le", "BIDON HUILE MOTEUR 4 TEMPS 1 LITRE SHELL")).toBe(0);
  });
});

describe("RÉGRESSION : un nom long ne doit pas être puni d'être long", () => {
  /* Mesurée seulement par ressemblance d'ensemble, « batterie » marquait
     0,33 face à « BATTERIE 12V 7AH SANS ENTRETIEN YUASA » — sous le seuil,
     donc introuvable. Or dire un seul mot juste est exactement ce que fait
     un commerçant devant un nom de catalogue à six mots. */
  it("« batterie » trouve la batterie, même au nom à rallonge", () => {
    expect(meilleursNoms("batterie", NOMS_LONGS)[0]).toBe("BATTERIE 12V 7AH SANS ENTRETIEN YUASA");
  });
  it("« casque » trouve le casque", () => {
    expect(meilleursNoms("casque", NOMS_LONGS)[0]).toBe("CASQUE INTEGRAL AVEC VISIERE FUMEE TAILLE L");
  });
  it("« huile » trouve le bidon", () => {
    expect(meilleursNoms("huile", NOMS_LONGS)[0]).toBe("BIDON HUILE MOTEUR 4 TEMPS 1 LITRE SHELL");
  });
  it("encaisse le bruit de transcription autour du mot juste", () => {
    expect(meilleursNoms("euh le casque la", NOMS_LONGS)[0]).toBe("CASQUE INTEGRAL AVEC VISIERE FUMEE TAILLE L");
    expect(meilleursNoms("donne moi huile", NOMS_LONGS)[0]).toBe("BIDON HUILE MOTEUR 4 TEMPS 1 LITRE SHELL");
  });
  it("et refuse toujours ce qui n'est pas au catalogue", () => {
    expect(meilleursNoms("telephone portable samsung", NOMS_LONGS)).toEqual([]);
    expect(meilleursNoms("de", NOMS_LONGS)).toEqual([]);
    expect(meilleursNoms("le", NOMS_LONGS)).toEqual([]);
  });
  it("à score égal, le nom prononcé en entier passe devant", () => {
    const deux = ["CASQUE JET SIMPLE", "CASQUE INTEGRAL AVEC VISIERE FUMEE TAILLE L"];
    expect(meilleursNoms("casque jet simple", deux)[0]).toBe("CASQUE JET SIMPLE");
  });
});

describe("Retrouver l'article à partir de ce qui a été entendu", () => {
  it("trouve le nom prononcé en entier", () => {
    expect(meilleursNoms("casque integral", CATALOGUE)[0]).toBe("CASQUE INTEGRAL");
  });

  it("trouve quand le commerçant ne dit qu'un bout du nom", () => {
    expect(meilleursNoms("batterie", CATALOGUE)[0]).toBe("BATTERIE 12V");
  });

  it("trouve malgré une transcription approximative", () => {
    // Ce que Chrome peut entendre pour « bidon huile »
    expect(meilleursNoms("bidon d'huile", CATALOGUE)[0]).toBe("BIDON HUILE 1L");
  });

  it("supporte le bruit autour du nom", () => {
    expect(meilleursNoms("euh le casque là", CATALOGUE)[0]).toBe("CASQUE INTEGRAL");
  });

  it("classe le plus proche en premier, pas n'importe lequel", () => {
    const r = meilleursNoms("bougie", CATALOGUE);
    expect(r[0]).toBe("BOUGIE NGK");
  });

  it("REFUS : ne propose rien plutôt que le mauvais article", () => {
    expect(meilleursNoms("telephone portable samsung", CATALOGUE)).toEqual([]);
  });

  it("REFUS : ne propose rien sur du silence", () => {
    expect(meilleursNoms("", CATALOGUE)).toEqual([]);
    expect(meilleursNoms("   ", CATALOGUE)).toEqual([]);
  });

  it("ne confond pas deux articles proches", () => {
    const r = meilleursNoms("pneu avant", CATALOGUE);
    expect(r[0]).toBe("PNEU AVANT 2.75");
  });

  it("un seul mot sur cinq ne suffit pas à déclarer une trouvaille", () => {
    // « de » est dans « CHAINE DE TRANSMISSION », mais ne la désigne pas.
    expect(meilleursNoms("de", CATALOGUE)).toEqual([]);
  });

  it("accepte l'abréviation naturelle d'un nom très long", () => {
    /* Garde contre un plancher trop prudent : exiger la moitié des mots du
       nom refuserait « chaîne transmission » pour « CHAINE DE TRANSMISSION
       COMPLETE AVEC PIGNON » (2 mots sur 5), qui est pourtant exactement ce
       qu'un commerçant dit à voix haute. */
    const r = meilleursNoms("chaine transmission complete", CATALOGUE);
    expect(r[0]).toBe("CHAINE DE TRANSMISSION COMPLETE AVEC PIGNON");
  });

  it("le score ne dépasse jamais 1 ni ne descend sous 0", () => {
    CATALOGUE.forEach(n => {
      const s = score("casque integral", n);
      expect(s).toBeGreaterThanOrEqual(0);
      expect(s).toBeLessThanOrEqual(1);
    });
  });

  it("supporte un catalogue vide sans planter", () => {
    expect(meilleursNoms("casque", [])).toEqual([]);
  });
});
