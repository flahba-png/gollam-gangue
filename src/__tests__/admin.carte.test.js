/* OÙ SONT LES UTILISATEURS — LES CALCULS, PROUVÉS SEULS.

   Ce panneau dit d'un commerçant qu'il a « décroché ». C'est une
   affirmation sur le commerce de quelqu'un, et elle décide d'un coup
   de téléphone. Elle se prouve ligne à ligne, pas à l'œil sur un
   écran.

   Et il situe des commerçants sur une carte. Une ville mal reconnue
   n'a pas l'air fausse : elle a l'air d'un client ailleurs. C'est le
   pire genre d'erreur — celui qui ne se voit pas.

   LE 27 DÉCEMBRE 2026, CE FICHIER A MAIGRI DE MOITIÉ. Il prouvait
   aussi la projection, le placement des étiquettes, les contours des
   pays et le zoom — tout un dessin de carte fait à la main. Ce dessin
   n'existe plus : la carte vient d'OpenStreetMap, et c'est MapLibre
   qui projette et zoome. Des tests qui ne protègent plus aucun code
   ne protègent rien ; ils donnent seulement l'illusion d'une
   couverture.

   Ce qui reste est ce qui décide encore de quelque chose : reconnaître
   une ville tapée à la main, dire qui a décroché, et compter juste. */
import { describe, it, expect } from "vitest";
import { normaliserVille, coordonneesDe, joursDepuis, etatDe, preparerBoutiques,
         resumeParc, grouperParVille, VILLES, categorieDe,
         CADRE_AFRIQUE } from "../adminCarte";

const LE_27 = new Date("2026-12-27T12:00:00").getTime();
const ilYA = (j) => {
  const d = new Date(LE_27 - j * 86400000);
  return d.toISOString().slice(0, 10);
};

describe("reconnaître une ville tapée à la main", () => {
  it("LES ACCENTS, LA CASSE ET LES ESPACES NE CHANGENT PAS LA VILLE", () => {
    /* `boutiques.ville` est du texte libre. « BOUAKÉ » et « bouake »
       sont le même endroit, et deux points au lieu d'un donneraient
       deux clients là où il y en a un. */
    expect(normaliserVille("BOUAKÉ ")).toBe("bouake");
    expect(normaliserVille("  Bouake")).toBe("bouake");
    expect(coordonneesDe("BOUAKÉ")).toEqual(coordonneesDe("bouake"));
  });

  it("« Abidjan, Yopougon » est Abidjan", () => {
    /* Le quartier suit souvent la ville. Sans cette règle, le plus
       gros client du parc tomberait dans « non situé ». */
    expect(coordonneesDe("Abidjan, Yopougon")).toEqual(VILLES["abidjan"]);
  });

  it("UNE VILLE INCONNUE N'EST PAS PLACÉE AU HASARD", () => {
    /* Le piège de ce travail. Un repli sur le centre du pays, ou sur
       la première ville du dictionnaire, inventerait un client à un
       endroit où il n'y en a pas — et ça ne se voit pas à l'écran. */
    expect(coordonneesDe("Kolokani")).toBeNull();
    expect(coordonneesDe("")).toBeNull();
    expect(coordonneesDe(null)).toBeNull();
    expect(coordonneesDe("zzz-inexistant")).toBeNull();
  });

  it("les coordonnées du dictionnaire sont plausibles", () => {
    /* Une latitude et une longitude inversées placeraient Abidjan au
       large du Brésil, et personne ne le remarquerait sur une carte
       sans frontières. */
    for (const [nom, [lat, lon]] of Object.entries(VILLES)) {
      expect(lat, `${nom} latitude`).toBeGreaterThan(-5);
      expect(lat, `${nom} latitude`).toBeLessThan(30);
      expect(lon, `${nom} longitude`).toBeGreaterThan(-20);
      expect(lon, `${nom} longitude`).toBeLessThan(10);
    }
    /* Abidjan est au sud de Korhogo, et à l'est de Man. Si la
       projection ou le dictionnaire se retourne un jour, ça tombe. */
    expect(VILLES["abidjan"][0]).toBeLessThan(VILLES["korhogo"][0]);
    expect(VILLES["abidjan"][1]).toBeGreaterThan(VILLES["man"][1]);
  });
});

describe("actif, ralenti, décroché, jamais servi", () => {
  it("QUATRE ÉTATS ET PAS TROIS", () => {
    /* « Jamais servi » n'est pas « décroché ». L'un s'est inscrit sans
       commencer, l'autre a abandonné — ce n'est pas le même appel. */
    expect(etatDe({ derniere_op: ilYA(0) }, LE_27)).toBe("actif");
    expect(etatDe({ derniere_op: ilYA(7) }, LE_27)).toBe("actif");
    expect(etatDe({ derniere_op: ilYA(8) }, LE_27)).toBe("ralenti");
    expect(etatDe({ derniere_op: ilYA(30) }, LE_27)).toBe("ralenti");
    expect(etatDe({ derniere_op: ilYA(31) }, LE_27)).toBe("decroche");
    expect(etatDe({ derniere_op: null }, LE_27)).toBe("jamais");
    expect(etatDe({}, LE_27)).toBe("jamais");
  });

  it("une date illisible ne devient pas « actif »", () => {
    /* Le mauvais côté de l'erreur : un champ abîmé ferait passer un
       client perdu pour un client en pleine forme, et on ne
       l'appellerait jamais. */
    expect(joursDepuis("pas-une-date")).toBeNull();
    expect(etatDe({ derniere_op: "pas-une-date" }, LE_27)).toBe("jamais");
  });

  it("LE VOLUME NE DÉCIDE PAS DE L'ÉTAT", () => {
    /* Un quincaillier qui vend trois moteurs par mois est un très bon
       client. Un seuil au nombre d'opérations le dirait mourant. */
    expect(etatDe({ derniere_op: ilYA(2), ops_30j: 1 }, LE_27)).toBe("actif");
    expect(etatDe({ derniere_op: ilYA(60), ops_30j: 0 }, LE_27)).toBe("decroche");
  });
});

describe("le résumé du parc", () => {
  const LIGNES = [
    { boutique_id: "1", nom: "Chez Awa", ville: "Issia", derniere_op: ilYA(1), ops_30j: 40, membres: 2 },
    { boutique_id: "2", nom: "Moussa Pièces", ville: "Bouaké", derniere_op: ilYA(45), ops_30j: 0, membres: 1 },
    { boutique_id: "3", nom: "Ets Konan", ville: "Issia", derniere_op: ilYA(10), ops_30j: 3, membres: 0 },
    { boutique_id: "4", nom: "Nouveau", ville: "Kolokani", derniere_op: null, ops_30j: 0, membres: 0 },
  ];

  it("CHAQUE BOUTIQUE EST COMPTÉE UNE FOIS ET UNE SEULE", () => {
    /* Les quatre états s'excluent et couvrent tout : leur somme doit
       faire le total, sinon une tuile ment. */
    const r = resumeParc(preparerBoutiques(LIGNES, LE_27));
    expect(r.total).toBe(4);
    expect(r.actif + r.ralenti + r.decroche + r.jamais).toBe(r.total);
    expect(r.situees + r.nonSituees).toBe(r.total);
  });

  it("une boutique non située reste comptée", () => {
    /* Elle disparaît de la carte, pas du parc. Un client qu'on ne sait
       pas placer reste un client. */
    const r = resumeParc(preparerBoutiques(LIGNES, LE_27));
    expect(r.nonSituees).toBe(1);
    expect(r.total).toBe(4);
  });

  it("DEUX BOUTIQUES DANS LA MÊME VILLE FONT UN SEUL POINT", () => {
    /* Trois points superposés ne laissent voir que le dernier : la
       carte dirait une boutique là où il y en a trois. */
    const villes = grouperParVille(preparerBoutiques(LIGNES, LE_27));
    const issia = villes.find((v) => v.cle === "issia");
    expect(issia.nombre).toBe(2);
    expect(issia.actifs).toBe(1);
    expect(villes.find((v) => v.cle === "kolokani")).toBeUndefined();
    expect(resumeParc(preparerBoutiques(LIGNES, LE_27)).villes).toBe(2);
  });

  it("un parc vide ne casse rien", () => {
    const r = resumeParc(preparerBoutiques([], LE_27));
    expect(r.total).toBe(0);
    expect(grouperParVille([])).toEqual([]);
  });
});


describe("les quatre cases des tuiles", () => {
  it("ELLES COUVRENT TOUT LE PARC ET NE SE CHEVAUCHENT PAS", () => {
    /* Erreur du 27 décembre 2026 : 7 + 3 + 2 affichés sur 14
       boutiques. Deux clients n'étaient comptés nulle part. Un
       tableau dont les chiffres ne s'additionnent pas ne mérite
       aucune confiance. */
    const lignes = [
      { boutique_id: "1", ville: "Issia", derniere_op: ilYA(1) },
      { boutique_id: "2", ville: "Issia", derniere_op: ilYA(15) },
      { boutique_id: "3", ville: "Issia", derniere_op: ilYA(60) },
      { boutique_id: "4", ville: "Issia", derniere_op: null, creee_le: new Date(LE_27 - 2 * 86400000).toISOString() },
      { boutique_id: "5", ville: "Issia", derniere_op: null, creee_le: new Date(LE_27 - 200 * 86400000).toISOString() },
      { boutique_id: "6", ville: "Issia", derniere_op: null },
    ];
    const r = resumeParc(preparerBoutiques(lignes, LE_27));
    const somme = r.cat.actif + r.cat.ralenti + r.cat.rappeler + r.cat.nouveau;
    expect(somme).toBe(r.total);
    expect(r.total).toBe(6);
  });

  it("UN INSCRIT DE LA SEMAINE N'EST PAS À RAPPELER", () => {
    /* Il n'a rien à se reprocher : il vient d'arriver. Le ranger avec
       les décrochés ferait téléphoner au mauvais, et sur un ton
       déplacé. */
    const [neuf, vieux] = preparerBoutiques([
      { boutique_id: "a", ville: "Issia", derniere_op: null, creee_le: new Date(LE_27 - 2 * 86400000).toISOString() },
      { boutique_id: "b", ville: "Issia", derniere_op: null, creee_le: new Date(LE_27 - 120 * 86400000).toISOString() },
    ], LE_27);
    expect(categorieDe(neuf)).toBe("nouveau");
    expect(categorieDe(vieux)).toBe("rappeler");
    expect(neuf.anciennete).toMatch(/il y a 2 j/);
    expect(vieux.anciennete).toMatch(/mois/);
  });

  it("SANS DATE D'INSCRIPTION, ON NE SUPPOSE PAS UN NOUVEAU", () => {
    /* Le mauvais côté de l'erreur : classer en « nouveau » un client
       dont on ignore l'ancienneté le ferait oublier pour toujours. */
    const [b] = preparerBoutiques([
      { boutique_id: "a", ville: "Issia", derniere_op: null },
    ], LE_27);
    expect(categorieDe(b)).toBe("rappeler");
  });
});

/* LE CADRE DE L'AFRIQUE décide de ce que montre le bouton « Toute
   l'Afrique ». Il se calculait autrefois depuis les contours dessinés
   à la main ; il est maintenant écrit en toutes lettres, et c'est
   justement pour ça qu'il demande un garde : une faute de frappe dans
   un nombre ne se voit pas, elle sort simplement un client du cadre. */
describe("le cadre de l'Afrique", () => {
  it("CONTIENT TOUTES LES VILLES DU RÉPERTOIRE", () => {
    for (const [nom, [lat, lon]] of Object.entries(VILLES)) {
      expect(lat, `${nom} en latitude`).toBeGreaterThanOrEqual(CADRE_AFRIQUE.latMin);
      expect(lat, `${nom} en latitude`).toBeLessThanOrEqual(CADRE_AFRIQUE.latMax);
      expect(lon, `${nom} en longitude`).toBeGreaterThanOrEqual(CADRE_AFRIQUE.lonMin);
      expect(lon, `${nom} en longitude`).toBeLessThanOrEqual(CADRE_AFRIQUE.lonMax);
    }
  });

  it("NE COUVRE PAS PLUS QUE LE FICHIER DE TUILES", () => {
    /* Les bornes DOIVENT être celles du découpage des tuiles
       d'Afrique. Montrer de la terre que le fichier ne couvre pas
       donnerait un rectangle vide, qui a l'air d'une panne. */
    expect(CADRE_AFRIQUE).toEqual({ latMin: -36, latMax: 38, lonMin: -26, lonMax: 64 });
  });
});

describe("le calcul des jours compte des journées de calendrier", () => {
  it("UNE VENTE DU MATIN NE DONNE PAS « IL Y A -1 J »", () => {
    /* Vu à l'écran le 27 décembre 2026. La date était lue à midi et
       comparée à l'heure courante : avant midi, la soustraction
       passait sous zéro. Les tests figeaient l'heure à midi — la
       seule où le défaut ne se voit pas. */
    const matin = new Date("2026-12-27T06:30:00").getTime();
    expect(joursDepuis("2026-12-27", matin)).toBe(0);
    expect(joursDepuis("2026-12-26", matin)).toBe(1);

    const soir = new Date("2026-12-27T23:30:00").getTime();
    expect(joursDepuis("2026-12-27", soir)).toBe(0);
    expect(joursDepuis("2026-12-26", soir)).toBe(1);
  });

  it("une date future est ramenée à aujourd'hui, pas à un négatif", () => {
    /* Horloge décalée ou saisie fautive. « il y a -3 j » n'a aucun
       sens pour celui qui lit. */
    const matin = new Date("2026-12-27T06:30:00").getTime();
    expect(joursDepuis("2026-12-30", matin)).toBe(0);
  });
});

