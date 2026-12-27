/* OÙ SONT LES UTILISATEURS — LES CALCULS, PROUVÉS SEULS.

   Ce panneau dit d'un commerçant qu'il a « décroché ». C'est une
   affirmation sur le commerce de quelqu'un, et elle décide d'un coup
   de téléphone. Elle se prouve ligne à ligne, pas à l'œil sur un
   écran.

   Et il place des points sur une carte. Un point mal placé n'a pas
   l'air faux : il a l'air d'un client. C'est le pire genre d'erreur —
   celui qui ne se voit pas. */
import { describe, it, expect } from "vitest";
import { normaliserVille, coordonneesDe, joursDepuis, etatDe, preparerBoutiques,
         resumeParc, grouperParVille, projeter, placerEtiquettes, VILLES,
         mercatorY, categorieDe, compterParPays, contoursVisibles,
         PAYS_DE_VILLE, CADRE_AFRIQUE, cadreZoom, centreDe, latDepuisMercator,
         bornerZoom, rayonVille, vueBoutiques, deplacerCentre,
         ZOOM_MIN, ZOOM_MAX, ZOOM_NOMS, ZOOM_VILLE } from "../adminCarte";
import { PAYS } from "../fondCarte";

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
    expect(projeter([]).points).toEqual([]);
  });
});

describe("placer les points sur l'écran", () => {
  const pts = [
    { cle: "abidjan", coord: VILLES["abidjan"] },
    { cle: "korhogo", coord: VILLES["korhogo"] },
    { cle: "man", coord: VILLES["man"] },
  ];

  it("LE NORD EST EN HAUT", () => {
    /* La latitude monte vers le nord, l'écran descend. Oublier de
       retourner met le pays à l'envers, et le patron chercherait
       Korhogo en bas de sa carte. */
    const { points } = projeter(pts, { largeur: 300 });
    const abidjan = points.find((p) => p.cle === "abidjan");
    const korhogo = points.find((p) => p.cle === "korhogo");
    expect(korhogo.y).toBeLessThan(abidjan.y);
  });

  it("L'EST EST À DROITE", () => {
    const { points } = projeter(pts, { largeur: 300 });
    const abidjan = points.find((p) => p.cle === "abidjan");
    const man = points.find((p) => p.cle === "man");
    expect(abidjan.x).toBeGreaterThan(man.x);
  });

  it("AUCUN POINT NE SORT DU CADRE", () => {
    /* Un point hors cadre est un client invisible. La hauteur n'est
       plus imposée : elle sort du rapport géographique, et c'est elle
       qu'il faut interroger. */
    const { points, hauteur } = projeter(pts, { largeur: 300 });
    for (const p of points) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(300);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(hauteur);
      expect(Number.isFinite(p.x)).toBe(true);
      expect(Number.isFinite(p.y)).toBe(true);
    }
  });

  it("UNE SEULE VILLE NE DIVISE PAS PAR ZÉRO", () => {
    /* Le cas du premier jour : un client, une ville. L'étendue est
       nulle, et une division brute rendrait NaN — un point qui
       n'apparaît nulle part, sans message d'erreur. */
    const { points } = projeter([{ cle: "issia", coord: VILLES["issia"] }], { largeur: 300 });
    expect(Number.isFinite(points[0].x)).toBe(true);
    expect(Number.isFinite(points[0].y)).toBe(true);
  });

  it("le cadre s'ouvre si un client s'installe au Mali", () => {
    /* La carte ne fige pas la Côte d'Ivoire : elle suit le parc. */
    const avec = projeter([...pts, { cle: "bamako", coord: VILLES["bamako"] }], { largeur: 300 });
    expect(avec.cadre.latMax).toBeGreaterThan(VILLES["bamako"][0] - 1);
    for (const p of avec.points) {
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(avec.hauteur);
    }
  });
});

describe("les étiquettes ne se mangent pas", () => {
  /* Vu à l'écran dès le premier aperçu : « Daloa » et « Issia » sont à
     quarante kilomètres l'une de l'autre, et leurs noms s'écrivaient
     l'un sur l'autre. On lisait un mot illisible à la place de deux
     clients. */
  /* La boîte d'un texte dépend de son ancrage : « start » part du
     point vers la droite, « end » vers la gauche, « middle » des deux
     côtés. Ignorer l'ancrage ferait croire à des chevauchements qui
     n'existent pas, ou pire, en manquerait. */
  const boiteDe = (p, taille = 11) => {
    const l = String(p.etiquette).length * taille * 0.52;
    const x1 = p.labelAncre === "middle" ? p.labelX - l / 2
             : p.labelAncre === "start" ? p.labelX : p.labelX - l;
    return { x1, x2: x1 + l, y1: p.labelY - taille, y2: p.labelY + 2 };
  };
  const chevauchent = (a, b) => {
    const A = boiteDe(a), B = boiteDe(b);
    return A.x1 < B.x2 && A.x2 > B.x1 && A.y1 < B.y2 && A.y2 > B.y1;
  };

  it("DEUX VILLES VOISINES GARDENT DEUX NOMS LISIBLES", () => {
    const places = placerEtiquettes([
      { cle: "daloa", etiquette: "Daloa", x: 160, y: 250, rayon: 8 },
      { cle: "issia", etiquette: "Issia", x: 154, y: 262, rayon: 8 },
    ]);
    expect(places).toHaveLength(2);
    expect(chevauchent(places[0], places[1])).toBe(false);
  });

  it("UNE ÉTIQUETTE RESTE COLLÉE À SON POINT", () => {
    /* Elle peut passer dessous ou sur le côté quand la place est
       prise — huit positions sont essayées — mais jamais loin : un nom
       posé à distance se lit comme appartenant au point voisin, et la
       carte désigne alors la mauvaise ville.

       Première version de ce test : il vérifiait `p.x`, la position du
       POINT, qui ne bouge jamais. Il passait sans rien prouver. C'est
       `labelX` qu'il faut regarder. */
    const places = placerEtiquettes([
      { cle: "a", etiquette: "Daloa", x: 160, y: 250, rayon: 8 },
      { cle: "b", etiquette: "Issia", x: 154, y: 262, rayon: 8 },
    ]);
    for (const p of places) {
      expect(Number.isFinite(p.labelX)).toBe(true);
      expect(Math.abs(p.labelX - p.x)).toBeLessThanOrEqual(p.rayon + 6);
      expect(Math.abs(p.labelY - p.y)).toBeLessThanOrEqual(p.rayon + 30);
      expect(["start", "middle", "end"]).toContain(p.labelAncre);
    }
  });

  it("TROIS VILLES SERRÉES GARDENT TROIS NOMS LISIBLES", () => {
    /* Yamoussoukro, Issia et Gagnoa sont à moins d'un degré l'une de
       l'autre. Avec seulement « dessus » et « dessous », elles
       tombaient toutes en repli, l'une sur l'autre. */
    const places = placerEtiquettes([
      { cle: "y", etiquette: "Yamoussoukro", x: 175, y: 150, rayon: 7 },
      { cle: "i", etiquette: "Issia", x: 160, y: 158, rayon: 7 },
      { cle: "g", etiquette: "Gagnoa", x: 168, y: 165, rayon: 7 },
    ]);
    expect(places.every((p) => !p.labelSerree)).toBe(true);
  });

  it("CHAQUE VILLE GARDE SON NOM, même serrées à dix", () => {
    /* Le repli ne doit jamais faire disparaître une ville : un client
       sans nom sur la carte est un client qu'on ne rappelle pas. */
    const serrees = Array.from({ length: 10 }, (_, i) => ({
      cle: `v${i}`, etiquette: `Ville${i}`, x: 150 + (i % 2), y: 200 + i, rayon: 8,
    }));
    const places = placerEtiquettes(serrees);
    expect(places).toHaveLength(10);
    for (const p of places) {
      expect(Number.isFinite(p.labelY)).toBe(true);
      expect(p.etiquette).toBeTruthy();
    }
  });

  it("une ville isolée garde son nom au-dessus", () => {
    /* Le cas courant ne doit pas payer le prix du cas rare : sans
       voisine, l'étiquette reste au-dessus, où elle ne cache pas le
       disque. */
    const [p] = placerEtiquettes([{ cle: "a", etiquette: "Bamako", x: 100, y: 100, rayon: 8 }]);
    expect(p.labelDessous).toBe(false);
    expect(p.labelY).toBeLessThan(100);
  });

  it("LE PLACEMENT EST STABLE d'un rendu à l'autre", () => {
    /* Deux rendus de la même carte doivent placer les noms au même
       endroit, sinon ils sautent au moindre clic. */
    const pts = [
      { cle: "a", etiquette: "Daloa", x: 160, y: 250, rayon: 8 },
      { cle: "b", etiquette: "Issia", x: 154, y: 262, rayon: 8 },
      { cle: "c", etiquette: "Man", x: 90, y: 240, rayon: 8 },
    ];
    const un = placerEtiquettes(pts).map((p) => `${p.cle}:${p.labelY}`);
    const deux = placerEtiquettes([...pts].reverse()).map((p) => `${p.cle}:${p.labelY}`);
    expect(un.sort()).toEqual(deux.sort());
  });
});

describe("la carte n'est pas déformée", () => {
  /* LE DÉFAUT QUI FAISAIT « AMATEUR ». Première version : hauteur
     d'écran imposée à 220 pixels et projection plate. Les pays
     sortaient écrasés — l'œil reconnaît un pays mal proportionné bien
     avant de pouvoir dire pourquoi. */

  it("LA HAUTEUR SORT DE LA GÉOGRAPHIE, ELLE N'EST PAS DÉCIDÉE", () => {
    /* Deux cadres de formes différentes doivent donner deux hauteurs
       différentes. Une hauteur constante prouverait qu'on étire. */
    const large = projeter([
      { cle: "a", coord: [6, -8] }, { cle: "b", coord: [7, -2] },
    ], { largeur: 300 });
    const haut = projeter([
      { cle: "a", coord: [2, -5] }, { cle: "b", coord: [12, -4] },
    ], { largeur: 300 });
    expect(haut.hauteur).toBeGreaterThan(large.hauteur);
  });

  it("UN CARRÉ GÉOGRAPHIQUE RESTE UN CARRÉ À L'ÉCRAN", () => {
    /* Près de l'équateur, un degré de latitude et un degré de
       longitude font presque la même distance : le dessin doit sortir
       carré. S'il sort rectangulaire, on étire. */
    const marge = 24;
    const { hauteur } = projeter([
      { cle: "a", coord: [-1, -1] }, { cle: "b", coord: [1, 1] },
    ], { largeur: 300, marge });
    const cote = 300 - marge * 2;
    expect(Math.abs((hauteur - marge * 2) - cote)).toBeLessThan(cote * 0.05);
  });

  it("MERCATOR ÉTIRE VERS LE NORD, comme sur toutes les cartes", () => {
    /* La signature de la projection : à mesure qu'on monte, un même
       écart de latitude occupe plus de place. Une projection plate
       donnerait exactement la même chose partout. */
    const basEquateur = mercatorY(10) - mercatorY(0);
    const plusHaut = mercatorY(40) - mercatorY(30);
    expect(plusHaut).toBeGreaterThan(basEquateur);
    expect(mercatorY(0)).toBeCloseTo(0, 6);
    /* Bornée : la formule part à l'infini aux pôles. */
    expect(Number.isFinite(mercatorY(90))).toBe(true);
    expect(Number.isFinite(mercatorY(-90))).toBe(true);
  });

  it("le nord reste en haut en Mercator", () => {
    const { points } = projeter([
      { cle: "sud", coord: [4, -5] }, { cle: "nord", coord: [10, -5] },
    ], { largeur: 300 });
    const n = points.find((p) => p.cle === "nord");
    const s2 = points.find((p) => p.cle === "sud");
    expect(n.y).toBeLessThan(s2.y);
  });
});

describe("les pays du fond de carte", () => {
  it("CHAQUE VILLE DU RÉPERTOIRE A SON PAYS", () => {
    /* Sans pays, une ville ne teinte rien et le compteur d'un pays
       serait faux sans que rien ne le signale. */
    const sansPays = Object.keys(VILLES).filter((v) => !PAYS_DE_VILLE[v]);
    expect(sansPays).toEqual([]);
  });

  it("CHAQUE PAYS CITÉ EXISTE DANS LE FOND DE CARTE", () => {
    /* Un code inventé teinterait un pays qui n'est pas dessiné : la
       ville apparaîtrait, le pays resterait blanc. */
    for (const code of new Set(Object.values(PAYS_DE_VILLE))) {
      expect(PAYS[code], `pays ${code} absent du fond`).toBeTruthy();
    }
  });

  it("on ne dessine que les pays qui touchent le cadre", () => {
    /* Afficher l'Afrique entière quand tout est à Abidjan ferait une
       carte vide avec un pays minuscule dans un coin. */
    const p = projeter([{ cle: "abidjan", coord: VILLES["abidjan"] }], { largeur: 300 });
    const vus = contoursVisibles(p.cadre, p.versEcran).map((c) => c.code);
    expect(vus).toContain("CIV");
    expect(vus).not.toContain("EGY");
    expect(vus).not.toContain("ZAF");
  });

  it("la vue continent montre bien tout le continent", () => {
    const p = projeter([], { largeur: 300, cadreForce: CADRE_AFRIQUE });
    const vus = contoursVisibles(p.cadre, p.versEcran).map((c) => c.code);
    expect(vus).toContain("CIV");
    expect(vus).toContain("EGY");
    expect(vus).toContain("ZAF");
    expect(p.hauteur).toBeGreaterThan(0);
  });

  it("LE COMPTE PAR PAYS SUIT LES BOUTIQUES", () => {
    const b = preparerBoutiques([
      { boutique_id: "1", ville: "Issia", derniere_op: ilYA(1) },
      { boutique_id: "2", ville: "Abidjan", derniere_op: ilYA(1) },
      { boutique_id: "3", ville: "Bamako", derniere_op: ilYA(1) },
      { boutique_id: "4", ville: "Kolokani", derniere_op: ilYA(1) },
    ], LE_27);
    const parPays = compterParPays(b);
    expect(parPays.CIV).toBe(2);
    expect(parPays.MLI).toBe(1);
    /* La ville inconnue ne teinte aucun pays — pas même au hasard. */
    expect(Object.values(parPays).reduce((a, c) => a + c, 0)).toBe(3);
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

describe("le fond de carte parle français", () => {
  it("AUCUN NOM DE PAYS N'EST RESTÉ EN ANGLAIS", () => {
    /* La source donne les noms en anglais. La première version
       affichait « IVORY COAST » au milieu de la Côte d'Ivoire, sur
       l'écran d'un commerçant ivoirien. */
    const noms = Object.values(PAYS).map((p) => p.nom);
    expect(noms).toContain("Côte d'Ivoire");
    expect(noms).not.toContain("Ivory Coast");
    for (const interdit of ["Ivory Coast", "Egypt", "Morocco", "Algeria",
                            "South Africa", "Chad", "Guinea", "Senegal"]) {
      expect(noms, `« ${interdit} » est resté en anglais`).not.toContain(interdit);
    }
  });

  it("chaque pays du fond a un nom et un contour utilisable", () => {
    for (const [code, p] of Object.entries(PAYS)) {
      expect(p.nom, `${code} sans nom`).toBeTruthy();
      /* Quatre points au minimum : trois sommets plus la fermeture.
         Le seuil était à dix, au jugé — et la Guinée équatoriale, un
         territoire continental presque rectangulaire, n'en a que sept.
         Un seuil inventé qui recale une donnée juste est un faux
         positif, et il apprend à ignorer les tests. */
      expect(p.contour.length, `${code} contour trop court`).toBeGreaterThanOrEqual(4);
      for (const [lat, lon] of p.contour) {
        expect(Number.isFinite(lat) && Number.isFinite(lon), `${code} coordonnée cassée`).toBe(true);
      }
    }
  });
});

/* ─────────────────────────────────────────────────────────────────
   LE ZOOM

   Ajouté le 27 décembre 2026. Le patron : « quand on zoome, les
   points doivent être zoomés aussi, c'est-à-dire diminuer de volume.
   Et le zoom doit être efficace. »

   Un zoom se prouve mal à l'œil : on voit que « ça bouge », pas que
   la forme est conservée ni que le centre ne dérive pas. Ces gardes
   disent ce que l'œil ne sait pas vérifier.
   ───────────────────────────────────────────────────────────────── */
describe("Le zoom de la carte", () => {
  const base = CADRE_AFRIQUE;

  it("LE RAPPORT LARGEUR/HAUTEUR NE BOUGE JAMAIS — sinon le continent s'étire à chaque pression", () => {
    const centre = centreDe(base);
    const rapport = (c) =>
      ((c.lonMax - c.lonMin) * Math.PI / 180) / (mercatorY(c.latMax) - mercatorY(c.latMin));
    const attendu = rapport(base);
    for (const k of [1, 1.6, 2.56, 4, 8, 12]) {
      expect(rapport(cadreZoom(base, centre, k))).toBeCloseTo(attendu, 6);
    }
  });

  it("zoomer rétrécit la fenêtre, dézoomer l'élargit", () => {
    const centre = centreDe(base);
    const large = cadreZoom(base, centre, 1);
    const serre = cadreZoom(base, centre, 6);
    expect(serre.lonMax - serre.lonMin).toBeLessThan(large.lonMax - large.lonMin);
    expect(serre.latMax - serre.latMin).toBeLessThan(large.latMax - large.latMin);
  });

  it("LE CENTRE NE DÉRIVE PAS quand on zoome — milieu de Mercator, pas milieu des degrés", () => {
    /* Zoom assez serré pour que la fenêtre tienne entièrement dans le
       continent : c'est là que le centre doit être rendu intact. Plus
       large, le bornage prend la main — et c'est le test suivant. */
    const centre = { lat: 7.5, lon: -5.5 };   // Côte d'Ivoire
    for (const k of [6, 8, 12]) {
      const c = centreDe(cadreZoom(base, centre, k));
      expect(c.lon).toBeCloseTo(centre.lon, 6);
      expect(c.lat).toBeCloseTo(centre.lat, 6);
    }
  });

  it("DE LOIN, UN CENTRE PRÈS DU BORD EST RAMENÉ DANS LE CONTINENT", () => {
    /* À zoom 2 la fenêtre fait encore la moitié de l'Afrique : la
       centrer sur la Côte d'Ivoire la ferait sortir par l'ouest. Le
       cadre glisse donc jusqu'à toucher le bord, et pas plus loin.
       Écrit après avoir cru à un bug : c'est le bornage qui fait son
       travail. */
    const c = cadreZoom(base, { lat: 7.5, lon: -5.5 }, 2);
    expect(c.lonMin).toBeCloseTo(base.lonMin, 6);
    expect(centreDe(c).lon).toBeGreaterThan(-5.5);
  });

  it("mercatorY et latDepuisMercator sont bien l'une l'inverse de l'autre", () => {
    for (const lat of [-34, -12, 0, 7.54, 22, 36]) {
      expect(latDepuisMercator(mercatorY(lat))).toBeCloseTo(lat, 6);
    }
  });

  it("ON NE PEUT PAS TIRER LA CARTE HORS DU CONTINENT", () => {
    /* Sans bornage, on glisse jusqu'à un rectangle vide sans savoir
       comment revenir. */
    const loin = cadreZoom(base, { lat: 80, lon: 170 }, 4);
    expect(loin.lonMax).toBeLessThanOrEqual(base.lonMax + 1e-6);
    expect(loin.latMax).toBeLessThanOrEqual(base.latMax + 1e-6);
    const autre = cadreZoom(base, { lat: -80, lon: -170 }, 4);
    expect(autre.lonMin).toBeGreaterThanOrEqual(base.lonMin - 1e-6);
    expect(autre.latMin).toBeGreaterThanOrEqual(base.latMin - 1e-6);
  });

  it("le zoom reste entre ses bornes, même si on insiste", () => {
    expect(bornerZoom(0.01)).toBe(ZOOM_MIN);
    expect(bornerZoom(9999)).toBe(ZOOM_MAX);
    expect(bornerZoom(NaN)).toBe(1);
  });

  it("LE POINT DIMINUE DE VOLUME QUAND ON S'ÉLOIGNE — la demande exacte du patron", () => {
    const serre = rayonVille(1, 8);
    const loin = rayonVille(1, 1);
    expect(loin).toBeLessThan(serre);
    /* Et sur l'Afrique entière il redevient un grain : au-delà de
       4 px de rayon, un disque couvre un pays entier. */
    expect(loin).toBeLessThanOrEqual(4);
  });

  it("le rayon grandit avec le nombre de boutiques, mais en surface", () => {
    const une = rayonVille(1, 4);
    const quatre = rayonVille(4, 4);
    expect(quatre).toBeGreaterThan(une);
    /* Quatre fois plus de boutiques ne fait pas un disque quatre fois
       plus large : l'œil compare des surfaces. */
    expect(quatre).toBeLessThan(une * 4);
  });

  it("LE POINT GROSSIT TOUT LE LONG DU ZOOM UTILE — le plafond ne doit pas l'arrêter en route", () => {
    /* Première version : facteur plafonné à 2,6, atteint dès le zoom
       6,8. Entre ×7 et la butée, le point ne bougeait plus d'un pixel.
       Verdict du patron : « elles zooment pas même ». */
    const paliers = [1, 4, 16, 64, 144];
    for (let i = 1; i < paliers.length; i++) {
      expect(rayonVille(1, paliers[i])).toBeGreaterThan(rayonVille(1, paliers[i - 1]));
    }
  });

  it("il reste un plafond : un disque sans limite finirait par couvrir l'écran", () => {
    expect(rayonVille(1, ZOOM_MAX)).toBeLessThanOrEqual(rayonVille(1, 100000));
    expect(rayonVille(9, ZOOM_MAX)).toBeLessThan(60);
  });

  it("ON PEUT DESCENDRE JUSQU'À UNE VILLE — la butée de 12 n'en montrait pas une", () => {
    /* À la butée, la fenêtre doit faire l'étendue d'une ville, pas
       d'une région. 12 laissait 7 degrés, soit 800 km de large. */
    const c = cadreZoom(CADRE_AFRIQUE, { lat: 7.69, lon: -5.03 }, ZOOM_MAX);
    expect(c.lonMax - c.lonMin).toBeLessThan(0.5);
    /* Et le zoom auquel on arrive en touchant une ville la remplit
       sans perdre ses voisines de vue. */
    const v = cadreZoom(CADRE_AFRIQUE, { lat: 7.69, lon: -5.03 }, ZOOM_VILLE);
    expect(v.lonMax - v.lonMin).toBeLessThan(2);
    expect(v.lonMax - v.lonMin).toBeGreaterThan(0.2);
    expect(ZOOM_VILLE).toBeLessThanOrEqual(ZOOM_MAX);
  });

  it("LA VUE « MES BOUTIQUES » LES CONTIENT TOUTES", () => {
    const villes = [
      { coord: [5.35, -4.01] },   // Abidjan
      { coord: [12.65, -8.0] },   // Bamako
      { coord: [7.69, -5.03] },   // Bouaké
    ];
    const { k, centre } = vueBoutiques(villes, base);
    const c = cadreZoom(base, centre, k);
    for (const v of villes) {
      expect(v.coord[0]).toBeGreaterThanOrEqual(c.latMin);
      expect(v.coord[0]).toBeLessThanOrEqual(c.latMax);
      expect(v.coord[1]).toBeGreaterThanOrEqual(c.lonMin);
      expect(v.coord[1]).toBeLessThanOrEqual(c.lonMax);
    }
    /* Et elle serre : sinon ce n'est pas une vue de ses boutiques,
       c'est le continent. */
    expect(k).toBeGreaterThan(1);
  });

  it("sans aucune ville située, la vue reste le continent entier", () => {
    expect(vueBoutiques([], base).k).toBe(1);
    expect(vueBoutiques([{ coord: null }], base).k).toBe(1);
  });

  it("TIRER VERS LA DROITE REGARDE PLUS À L'OUEST — l'inverse donne le mal de mer", () => {
    const cadre = cadreZoom(base, { lat: 7.5, lon: -5.5 }, 4);
    const apres = deplacerCentre(cadre, 40, 0, { largeur: 330, marge: 24, hauteur: 300 });
    expect(apres.lon).toBeLessThan(-5.5);
    const bas = deplacerCentre(cadre, 0, 40, { largeur: 330, marge: 24, hauteur: 300 });
    expect(bas.lat).toBeGreaterThan(7.5);
  });

  it("un déplacement nul ne déplace rien", () => {
    const cadre = cadreZoom(base, { lat: 7.5, lon: -5.5 }, 4);
    const apres = deplacerCentre(cadre, 0, 0, { largeur: 330, marge: 24, hauteur: 300 });
    expect(apres.lon).toBeCloseTo(-5.5, 6);
    expect(apres.lat).toBeCloseTo(7.5, 6);
  });

  it("une carte de hauteur nulle ne fait pas exploser le déplacement", () => {
    const cadre = cadreZoom(base, { lat: 7.5, lon: -5.5 }, 4);
    const apres = deplacerCentre(cadre, 40, 40, { largeur: 330, marge: 24, hauteur: 0 });
    expect(Number.isFinite(apres.lon)).toBe(true);
    expect(Number.isFinite(apres.lat)).toBe(true);
  });

  it("LES NOMS DE VILLES NE S'ÉCRIVENT PAS SUR L'AFRIQUE ENTIÈRE", () => {
    /* Vingt noms à cette échelle font une tache illisible. */
    expect(ZOOM_NOMS).toBeGreaterThan(ZOOM_MIN);
    expect(ZOOM_NOMS).toBeLessThan(ZOOM_MAX);
  });
});
