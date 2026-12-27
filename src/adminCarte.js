/* OÙ SONT LES 21 UTILISATEURS DE GOLLAM, ET LESQUELS S'EN SERVENT.

   Le patron, le 27 décembre 2026 : « est-ce que je peux avoir dans
   l'écran admin une carte où se trouvent les utilisateurs ? »

   Ce fichier ne contient aucun React : il transforme les lignes que
   rend gollam_admin_boutiques() en quelque chose d'affichable. Mis à
   part, il se teste sans monter un écran — et le classement d'un
   client en « actif » ou « décroché » est une affirmation sur le
   commerce de quelqu'un : elle mérite d'être prouvée ligne à ligne.

   CE QUI N'EST PAS ICI, ET C'EST VOULU : aucun montant, aucun nom de
   client, aucun article. La migration 69 ne les rend pas. On mesure
   l'usage de l'application, pas le commerce des gens. */

import { PAYS } from "./fondCarte";

/* ─────────────────────────────────────────────────────────────────
   LES VILLES

   `boutiques.ville` est du texte libre, tapé à l'inscription. On ne
   peut donc pas placer un point sans un dictionnaire — et on refuse
   d'envoyer les villes des clients à un service de géocodage, qui
   apprendrait d'un coup où est implanté tout le parc.

   Les coordonnées sont réelles. Le dictionnaire couvre la Côte
   d'Ivoire, le Mali, et les voisins immédiats : ce qu'on peut
   raisonnablement attendre du parc d'un commerçant d'Issia. Ce qui
   n'y figure pas n'est pas inventé — c'est compté à part et affiché
   comme non situé. Une ville placée au hasard serait pire qu'absente.
   ───────────────────────────────────────────────────────────────── */
export const VILLES = {
  // Côte d'Ivoire
  "abidjan": [5.345, -4.024], "bouake": [7.690, -5.030], "daloa": [6.877, -6.450],
  "yamoussoukro": [6.827, -5.290], "san-pedro": [4.748, -6.637], "korhogo": [9.458, -5.629],
  "man": [7.412, -7.554], "divo": [5.839, -5.357], "gagnoa": [6.132, -5.950],
  "abengourou": [6.730, -3.496], "anyama": [5.495, -4.052], "agboville": [5.928, -4.213],
  "grand-bassam": [5.211, -3.738], "dabou": [5.325, -4.377], "issia": [6.492, -6.585],
  "soubre": [5.785, -6.600], "seguela": [7.961, -6.673], "bondoukou": [8.040, -2.800],
  "odienne": [9.510, -7.564], "ferkessedougou": [9.593, -5.195], "katiola": [8.137, -5.102],
  "toumodi": [6.557, -5.016], "sinfra": [6.620, -5.912], "oume": [6.383, -5.415],
  "duekoue": [6.742, -7.345], "guiglo": [6.544, -7.494], "bouafle": [6.990, -5.745],
  "tiassale": [5.898, -4.823], "adzope": [6.107, -3.864], "aboisso": [5.468, -3.207],
  "danane": [7.260, -8.155], "bingerville": [5.355, -3.885], "tabou": [4.423, -7.363],
  "boundiali": [9.521, -6.487], "daoukro": [7.058, -3.963], "dimbokro": [6.651, -4.705],
  "bongouanou": [6.650, -4.204], "sassandra": [4.950, -6.083], "lakota": [5.848, -5.683],
  "vavoua": [7.382, -6.477], "zuenoula": [7.433, -6.052], "mankono": [8.059, -6.189],
  "touba": [8.283, -7.683], "tengrela": [10.481, -6.405], "kong": [9.154, -4.611],
  "bouna": [9.272, -2.998], "agnibilekrou": [7.130, -3.204], "akoupe": [6.383, -3.886],
  "grand-lahou": [5.136, -5.014], "jacqueville": [5.204, -4.413], "tiebissou": [7.160, -5.231],
  "bangolo": [7.012, -7.483], "issia-ville": [6.492, -6.585],
  // Mali
  "bamako": [12.639, -8.003], "sikasso": [11.317, -5.667], "segou": [13.434, -6.216],
  "mopti": [14.489, -4.183], "kayes": [14.446, -11.444], "koutiala": [12.392, -5.464],
  "gao": [16.266, -0.040], "tombouctou": [16.773, -3.007], "bougouni": [11.417, -7.483],
  "san": [13.303, -4.896], "koulikoro": [12.863, -7.559], "kati": [12.744, -8.074],
  // Voisins immédiats
  "ouagadougou": [12.371, -1.520], "bobo-dioulasso": [11.178, -4.298],
  "conakry": [9.641, -13.578], "accra": [5.603, -0.187], "lome": [6.137, 1.212],
};

/* LE PAYS DE CHAQUE VILLE.

   Écrit à la main plutôt que déduit de la géométrie. Savoir si un
   point tombe dans un polygone est faisable, mais nos frontières sont
   simplifiées au kilomètre : une ville frontalière finirait un jour du
   mauvais côté, et le compteur d'un pays serait faux sans que rien ne
   le signale. Une table dit la vérité ou ne dit rien. */
export const PAYS_DE_VILLE = {
  "abidjan": "CIV", "bouake": "CIV", "daloa": "CIV", "yamoussoukro": "CIV",
  "san-pedro": "CIV", "korhogo": "CIV", "man": "CIV", "divo": "CIV",
  "gagnoa": "CIV", "abengourou": "CIV", "anyama": "CIV", "agboville": "CIV",
  "grand-bassam": "CIV", "dabou": "CIV", "issia": "CIV", "soubre": "CIV",
  "seguela": "CIV", "bondoukou": "CIV", "odienne": "CIV", "ferkessedougou": "CIV",
  "katiola": "CIV", "toumodi": "CIV", "sinfra": "CIV", "oume": "CIV",
  "duekoue": "CIV", "guiglo": "CIV", "bouafle": "CIV", "tiassale": "CIV",
  "adzope": "CIV", "aboisso": "CIV", "danane": "CIV", "bingerville": "CIV",
  "tabou": "CIV", "boundiali": "CIV", "daoukro": "CIV", "dimbokro": "CIV",
  "bongouanou": "CIV", "sassandra": "CIV", "lakota": "CIV", "vavoua": "CIV",
  "zuenoula": "CIV", "mankono": "CIV", "touba": "CIV", "tengrela": "CIV",
  "kong": "CIV", "bouna": "CIV", "agnibilekrou": "CIV", "akoupe": "CIV",
  "grand-lahou": "CIV", "jacqueville": "CIV", "tiebissou": "CIV", "bangolo": "CIV",
  "issia-ville": "CIV", "bamako": "MLI", "sikasso": "MLI", "segou": "MLI",
  "mopti": "MLI", "kayes": "MLI", "koutiala": "MLI", "gao": "MLI",
  "tombouctou": "MLI", "bougouni": "MLI", "san": "MLI", "koulikoro": "MLI",
  "kati": "MLI", "ouagadougou": "BFA", "bobo-dioulasso": "BFA", "conakry": "GIN",
  "accra": "GHA", "lome": "TGO",
};

/* « BOUAKÉ », « bouake », « Bouaké  », « BOUAKE CENTRE » — c'est le
   même endroit. Les accents sautent, la casse aussi, et on garde ce
   qui précède une virgule : « Abidjan, Yopougon » est Abidjan. */
export const normaliserVille = (v) => {
  if (!v) return "";
  return String(v)
    .split(",")[0]
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().trim()
    .replace(/\s+/g, "-")
    .replace(/^(ville-de-|commune-de-)/, "");
};

export const coordonneesDe = (ville) => VILLES[normaliserVille(ville)] || null;

/* ─────────────────────────────────────────────────────────────────
   ACTIF, RALENTI, DÉCROCHÉ, JAMAIS SERVI

   Quatre états et pas trois : « jamais servi » n'est pas « décroché ».
   Un commerçant qui s'est inscrit et n'a rien saisi n'a pas abandonné
   l'application — il ne l'a jamais commencée, et ça n'appelle pas le
   même coup de téléphone.

   Les bornes sont en jours depuis la dernière opération, pas en
   nombre d'opérations : un quincaillier qui vend trois moteurs par
   mois est un très bon client, et un seuil au volume le classerait
   mourant.
   ───────────────────────────────────────────────────────────────── */
export const ETATS = {
  actif:   { label: "Actif",       aide: "une opération dans les 7 derniers jours" },
  ralenti: { label: "Ralenti",     aide: "rien depuis 8 à 30 jours" },
  decroche:{ label: "Décroché",    aide: "rien depuis plus de 30 jours" },
  jamais:  { label: "Jamais servi", aide: "inscrit, aucune opération" },
};

/* ON COMPTE DES JOURS DE CALENDRIER, PAS DES HEURES.

   Première version : la date était lue à midi et comparée à l'heure
   courante. Vu à l'écran le 27 décembre 2026 — « il y a -1 j » sous
   une boutique qui avait vendu le matin même. Avant midi, la
   soustraction passait sous zéro.

   Les tests ne l'avaient pas attrapé : ils figent l'heure à midi, la
   seule où le défaut ne se voit pas. Les deux dates sont maintenant
   ramenées à minuit — « hier » veut dire la veille au calendrier,
   quelle que soit l'heure qu'il est.

   Math.round et non floor : deux fois par an un jour fait 23 ou 25
   heures, et floor rendrait 0 là où il faut 1. */
export const joursDepuis = (dateISO, maintenant = Date.now()) => {
  if (!dateISO) return null;
  const d = new Date(`${dateISO}T00:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  const minuit = new Date(maintenant);
  minuit.setHours(0, 0, 0, 0);
  /* Une date future vient d'une saisie fautive ou d'une horloge
     décalée. On la ramène à zéro — « aujourd'hui » plutôt qu'un
     nombre négatif, qui n'a aucun sens pour celui qui lit. */
  return Math.max(0, Math.round((minuit.getTime() - d.getTime()) / 86400000));
};

export const etatDe = (boutique, maintenant = Date.now()) => {
  const j = joursDepuis(boutique?.derniere_op, maintenant);
  if (j === null) return "jamais";
  if (j <= 7) return "actif";
  if (j <= 30) return "ralenti";
  return "decroche";
};

/* ─────────────────────────────────────────────────────────────────
   DEPUIS QUAND, ET PAS SEULEMENT « JAMAIS »

   Première version, 27 décembre 2026 : « Jamais servi » s'affichait
   pareil pour un inscrit d'hier et pour un inscrit d'il y a trois
   mois. Deux situations opposées, en gris toutes les deux — l'une est
   normale, l'autre est un client perdu. Le panneau poussait à
   téléphoner au mauvais.

   L'ancienneté ne change pas l'état (le silence seul le décide), elle
   le QUALIFIE. Un inscrit de la semaine à qui on n'a rien à reprocher
   ne doit pas porter le même rouge qu'un dossier mort.
   ───────────────────────────────────────────────────────────────── */
export const joursDepuisInscription = (creeeLe, maintenant = Date.now()) => {
  if (!creeeLe) return null;
  const d = new Date(creeeLe);
  if (Number.isNaN(d.getTime())) return null;
  return Math.max(0, Math.floor((maintenant - d.getTime()) / 86400000));
};

/* Ce qu'on écrit sous un « Jamais servi ». La phrase doit se lire sans
   calcul : « inscrit il y a 3 jours » dit tout de suite s'il faut
   s'inquiéter. */
export const resumeAnciennete = (jours) => {
  if (jours === null || jours === undefined) return "";
  if (jours === 0) return "inscrit aujourd'hui";
  if (jours === 1) return "inscrit hier";
  if (jours < 30) return `inscrit il y a ${jours} j`;
  const mois = Math.round(jours / 30);
  return `inscrit il y a ${mois} mois`;
};

/* UN NOUVEAU N'EST PAS UN PERDU. Sous une semaine, personne ne s'est
   encore fait d'avis sur l'outil : ne pas avoir saisi est attendu. */
export const NEUF_JOURS = 7;
export const estNouveau = (b) => (b?.joursInscrit ?? 9999) <= NEUF_JOURS;

/* ─────────────────────────────────────────────────────────────────
   LES QUATRE CASES DES TUILES

   L'état répond à « que se passe-t-il ? ». La catégorie répond à
   « qu'est-ce que j'en fais ? », et c'est elle qu'on compte dans les
   tuiles. Un décroché et un inscrit de trois mois qui n'a jamais rien
   saisi appellent le même geste : décrocher le téléphone. Ils vont
   donc dans la même case.

   ELLES COUVRENT TOUT ET NE SE CHEVAUCHENT PAS. Première version du
   27 décembre 2026 : quatre tuiles dont la somme faisait 12 sur 14 —
   deux boutiques n'étaient comptées nulle part. Un tableau dont les
   chiffres ne s'additionnent pas ne mérite aucune confiance, et
   celui-ci sert à décider qui on rappelle.
   ───────────────────────────────────────────────────────────────── */
export const CATEGORIES = {
  actif:    { label: "ACTIFS" },
  ralenti:  { label: "RALENTIS" },
  rappeler: { label: "À RAPPELER" },
  nouveau:  { label: "NOUVEAUX" },
};

export const categorieDe = (b) => {
  if (b?.etat === "actif") return "actif";
  if (b?.etat === "ralenti") return "ralenti";
  /* Un inscrit de la semaine qui n'a rien saisi n'a rien à se
     reprocher : il n'est pas à rappeler, il est à accueillir. */
  if (b?.etat === "jamais" && b?.nouveau) return "nouveau";
  return "rappeler";
};

/* Qui on peut joindre, et comment. Un numéro vide et un numéro absent
   doivent se comporter pareil, sinon un bouton « Appeler » s'affiche
   et ne fait rien quand on le touche. */
export const contactDe = (b) => {
  const tel = String(b?.telephone || "").trim();
  const mail = String(b?.email || "").trim();
  return { tel: tel || null, mail: mail || null, joignable: !!(tel || mail) };
};

/* Les lignes brutes deviennent des lignes affichables, une seule fois,
   pour que la liste et la carte parlent des mêmes objets. Deux calculs
   séparés finiraient par donner 12 actifs d'un côté et 11 de l'autre. */
export const preparerBoutiques = (lignes = [], maintenant = Date.now()) =>
  (lignes || []).map((b) => {
    const coord = coordonneesDe(b.ville);
    const joursInscrit = joursDepuisInscription(b.creee_le, maintenant);
    const ligne = {
      ...b,
      etat: etatDe(b, maintenant),
      jours: joursDepuis(b.derniere_op, maintenant),
      joursInscrit,
      anciennete: resumeAnciennete(joursInscrit),
      coord,
      situee: !!coord,
      ops30: Number(b.ops_30j) || 0,
      equipe: Number(b.membres) || 0,
      ...contactDe(b),
    };
    ligne.nouveau = estNouveau(ligne);
    ligne.categorie = categorieDe(ligne);
    return ligne;
  });

export const resumeParc = (preparees = []) => {
  const r = { total: preparees.length, actif: 0, ralenti: 0, decroche: 0, jamais: 0,
              situees: 0, nonSituees: 0, villes: 0, ops30: 0, joignables: 0,
              /* Les quatre cases des tuiles. Leur somme DOIT faire le
                 total : un test le vérifie à chaque passage. */
              cat: { actif: 0, ralenti: 0, rappeler: 0, nouveau: 0 } };
  const villes = new Set();
  for (const b of preparees) {
    r[b.etat] += 1;
    r.ops30 += b.ops30;
    if (b.joignable) r.joignables += 1;
    r.cat[b.categorie] += 1;
    if (b.situee) { r.situees += 1; villes.add(normaliserVille(b.ville)); }
    else r.nonSituees += 1;
  }
  r.villes = villes.size;
  return r;
};

/* Plusieurs boutiques dans la même ville doivent faire UN point qui
   grossit, pas trois points superposés dont on ne voit que le dernier. */
export const grouperParVille = (preparees = []) => {
  const parVille = new Map();
  for (const b of preparees) {
    if (!b.situee) continue;
    const cle = normaliserVille(b.ville);
    if (!parVille.has(cle)) {
      parVille.set(cle, { cle, nom: b.ville, coord: b.coord, boutiques: [] });
    }
    parVille.get(cle).boutiques.push(b);
  }
  return [...parVille.values()].map((v) => ({
    ...v,
    nombre: v.boutiques.length,
    actifs: v.boutiques.filter((b) => b.etat === "actif").length,
  })).sort((a, b) => b.nombre - a.nombre);
};

/* ─────────────────────────────────────────────────────────────────
   DE LA TERRE VERS L'ÉCRAN

   Projection équirectangulaire — la plus simple, et honnête à cette
   échelle : sur une fenêtre de quelques degrés, la déformation ne se
   voit pas. Le cadre s'ajuste aux villes présentes plutôt que de
   figer la Côte d'Ivoire : le jour où un client s'installe à Bamako,
   la carte s'ouvre toute seule au lieu de le pousser hors du cadre.
   ───────────────────────────────────────────────────────────────── */
/* ─────────────────────────────────────────────────────────────────
   LES ÉTIQUETTES QUI SE MANGENT

   Vu à l'écran le 27 décembre 2026, dès le premier aperçu : « Daloa »
   et « Issia » sont à quarante kilomètres l'une de l'autre, et leurs
   deux noms s'écrivaient l'un sur l'autre. On lisait un mot illisible
   à la place de deux clients.

   Rien d'automatique ne règle ça en SVG : le texte ne pousse pas ses
   voisins. On place donc les étiquettes une par une, de haut en bas,
   et celle qui tomberait sur une déjà posée passe SOUS son point. Si
   les deux places sont prises, on l'éloigne un peu plus.

   Au-dessus d'abord, parce que le point doit rester visible : un nom
   posé dessous cache le disque quand ils sont nombreux.
   ───────────────────────────────────────────────────────────────── */
const largeurTexte = (texte, taille = 11) => String(texte).length * taille * 0.52;

export const placerEtiquettes = (points = [], { taille = 11 } = {}) => {
  /* LES DISQUES SONT DES OBSTACLES, PAS SEULEMENT LES NOMS.

     Vu à l'écran le 27 décembre 2026 : « Yamoussoukro » s'écrivait
     sous le point de Bouaké, deux villes voisines. La première version
     ne connaissait que les collisions entre étiquettes — un nom posé
     sur un disque restait invisible, et la ville semblait sans nom.

     On part donc avec tous les points déjà dans la liste des places
     prises, boîte carrée autour de chaque disque. */
  const poses = points.map((p) => {
    const r = p.rayon ?? 8;
    return { x1: p.x - r, x2: p.x + r, y1: p.y - r, y2: p.y + r };
  });
  /* De haut en bas : l'ordre doit être stable, sinon deux rendus de la
     même carte placeraient les noms différemment. */
  const ordonnes = [...points].sort((a, b) => a.y - b.y || a.x - b.x);

  return ordonnes.map((p) => {
    const l = largeurTexte(p.etiquette ?? p.nom ?? "", taille);
    const r = p.rayon ?? 8;
    const demi = l / 2;

    /* HUIT PLACES, PAS QUATRE. Avec seulement « dessus » et
       « dessous », les villes serrées de l'intérieur ivoirien —
       Yamoussoukro, Issia, Gagnoa, à moins d'un degré l'une de
       l'autre — finissaient toutes en repli, l'une sur l'autre.

       On essaie d'abord au-dessus et dessous, centré : c'est là que
       l'œil relie sans effort un nom à son point. Puis sur les côtés,
       à hauteur du point. Le décalage latéral est le dernier recours,
       parce qu'un nom posé à droite d'un point peut se lire comme
       appartenant au point suivant. */
    const essais = [
      { y: p.y - r - 4,                  ancre: "middle", dx: 0 },
      { y: p.y + r + taille + 1,         ancre: "middle", dx: 0 },
      { y: p.y + taille * 0.35,          ancre: "start",  dx: r + 4 },
      { y: p.y + taille * 0.35,          ancre: "end",    dx: -(r + 4) },
      { y: p.y - r - 4 - taille - 2,     ancre: "middle", dx: 0 },
      { y: p.y + r + taille * 2 + 3,     ancre: "middle", dx: 0 },
      { y: p.y - r - taille,             ancre: "start",  dx: r + 4 },
      { y: p.y + r + taille,             ancre: "end",    dx: -(r + 4) },
    ];

    for (const essai of essais) {
      const cx = p.x + essai.dx;
      /* La boîte dépend de l'ancrage : un texte ancré à gauche part
         du point vers la droite, pas de part et d'autre. */
      const x1 = essai.ancre === "middle" ? cx - demi : essai.ancre === "start" ? cx : cx - l;
      const boite = { x1, x2: x1 + (essai.ancre === "middle" ? l : l), y1: essai.y - taille, y2: essai.y + 2 };
      const cogne = poses.some((q) =>
        boite.x1 < q.x2 && boite.x2 > q.x1 && boite.y1 < q.y2 && boite.y2 > q.y1);
      if (!cogne) {
        poses.push(boite);
        return { ...p, labelX: cx, labelY: essai.y, labelAncre: essai.ancre,
                 labelDessous: essai.y > p.y };
      }
    }

    /* Les quatre places sont prises. On pose quand même, en dessous :
       une étiquette un peu serrée vaut mieux qu'un client sans nom. */
    const repli = p.y + r + taille + 1;
    poses.push({ x1: p.x - demi, x2: p.x + demi, y1: repli - taille, y2: repli + 2 });
    return { ...p, labelX: p.x, labelY: repli, labelAncre: "middle",
             labelDessous: true, labelSerree: true };
  });
};

/* Les bornes du continent, calculées une fois depuis le fond de carte
   plutôt qu'écrites à la main : si un pays est ajouté un jour, la vue
   « toute l'Afrique » s'ouvre toute seule pour le contenir. */
export const CADRE_AFRIQUE = (() => {
  let latMin = 90, latMax = -90, lonMin = 180, lonMax = -180;
  for (const { contour } of Object.values(PAYS)) {
    for (const [lat, lon] of contour) {
      if (lat < latMin) latMin = lat;
      if (lat > latMax) latMax = lat;
      if (lon < lonMin) lonMin = lon;
      if (lon > lonMax) lonMax = lon;
    }
  }
  return { latMin, latMax, lonMin, lonMax };
})();

/* ─────────────────────────────────────────────────────────────────
   LA PROJECTION — MERCATOR, ET LE CADRE SUIT LA TERRE

   Première version : projection plate (équirectangulaire) et hauteur
   d'écran imposée à 220 pixels. Deux fautes qui se voyaient sans
   qu'on sache les nommer — les pays sortaient écrasés, et la Côte
   d'Ivoire n'avait pas sa forme.

   · LA HAUTEUR SE CALCULE, elle ne se décide pas. Un cadre
     géographique a un rapport largeur/hauteur ; lui en imposer un
     autre étire le dessin. C'est la cause principale du « ça fait
     amateur » : l'œil reconnaît un pays mal proportionné avant de
     pouvoir dire pourquoi.

   · MERCATOR plutôt que plat. Un degré de longitude est plus court
     qu'un degré de latitude dès qu'on s'éloigne de l'équateur —
     d'un facteur cos(latitude). La projection plate l'ignore et
     aplatit tout le nord du continent. Mercator est la projection
     des cartes qu'on a tous déjà vues ; entre 37° nord et 35° sud,
     l'Afrique entière, elle est excellente.

   On projette la latitude une fois pour toutes dans l'espace de
   Mercator, et tout le reste — cadre, villes, frontières — travaille
   dedans.
   ───────────────────────────────────────────────────────────────── */
const RAD = Math.PI / 180;

/* y de Mercator. Borné à ±85° : la formule part à l'infini aux pôles,
   et aucun client n'y tient boutique. */
export const mercatorY = (lat) => {
  const l = Math.max(-85, Math.min(85, lat)) * RAD;
  return Math.log(Math.tan(Math.PI / 4 + l / 2));
};

export const projeter = (points = [], { largeur = 330, marge = 24, cadreForce = null, hauteurMax = 420 } = {}) => {
  if (points.length === 0 && !cadreForce) return { points: [], cadre: null, hauteur: 0 };

  let latMin, latMax, lonMin, lonMax;
  if (cadreForce) {
    ({ latMin, latMax, lonMin, lonMax } = cadreForce);
  } else {
    const lats = points.map((p) => p.coord[0]);
    const lons = points.map((p) => p.coord[1]);
    latMin = Math.min(...lats); latMax = Math.max(...lats);
    lonMin = Math.min(...lons); lonMax = Math.max(...lons);

    /* Un seul point, ou tous dans la même ville : l'étendue est nulle
       et la division exploserait. On ouvre une fenêtre d'un degré. */
    if (latMax - latMin < 0.5) { const c = (latMax + latMin) / 2; latMin = c - 0.5; latMax = c + 0.5; }
    if (lonMax - lonMin < 0.5) { const c = (lonMax + lonMin) / 2; lonMin = c - 0.5; lonMax = c + 0.5; }

    /* Une marge en degrés, pour qu'un point au bord ne soit pas coupé
       et que son nom reste lisible. */
    const souffleLat = (latMax - latMin) * 0.18;
    const souffleLon = (lonMax - lonMin) * 0.18;
    latMin -= souffleLat; latMax += souffleLat;
    lonMin -= souffleLon; lonMax += souffleLon;
  }

  /* Mercator CROÎT vers le nord, l'écran descend. On garde les deux
     bornes sous leur vrai nom pour que le retournement se lise, plutôt
     qu'un yMin/yMax dont le sens se perd — première version écrite à
     l'envers, et tous les points sortaient du cadre par le haut. */
  const yNord = mercatorY(latMax);
  const ySud = mercatorY(latMin);
  const etendueX = (lonMax - lonMin) * RAD;
  const etendueY = yNord - ySud;

  const dispoL = largeur - marge * 2;
  /* LA HAUTEUR SORT DU RAPPORT GÉOGRAPHIQUE. C'est tout le point. */
  let dispoH = dispoL * (etendueY / etendueX);
  let hauteur = dispoH + marge * 2;

  /* Un cadre très haut et étroit — toutes les boutiques sur un même
     méridien — donnerait une carte en colonne qui remplirait l'écran.
     On plafonne, et on élargit alors le cadre en longitude plutôt que
     d'écraser le dessin : la forme reste juste, on voit juste plus
     large. */
  if (hauteur > hauteurMax) {
    hauteur = hauteurMax;
    dispoH = hauteur - marge * 2;
    const etendueXvoulue = etendueY * (dispoL / dispoH);
    const centre = (lonMin + lonMax) / 2;
    const demi = etendueXvoulue / RAD / 2;
    lonMin = centre - demi; lonMax = centre + demi;
  }
  const etendueXfinale = (lonMax - lonMin) * RAD;

  /* Une seule formule, rendue avec le résultat. Les villes ET les
     frontières passent par elle : deux projections séparées
     décaleraient les points du pays qui les contient, et Abidjan
     finirait dans la mer. */
  const versEcran = ([lat, lon]) => [
    marge + ((lon - lonMin) * RAD / etendueXfinale) * dispoL,
    marge + ((yNord - mercatorY(lat)) / etendueY) * dispoH,
  ];

  return {
    cadre: { latMin, latMax, lonMin, lonMax },
    hauteur: Math.round(hauteur),
    versEcran,
    points: points.map((p) => {
      const [x, y] = versEcran(p.coord);
      return { ...p, x, y };
    }),
  };
};

/* ─────────────────────────────────────────────────────────────────
   LES PAYS, DESSINÉS ET TEINTÉS

   Une carte qui ne dit pas quel pays on regarde est un dessin. Les
   pays où il y a des boutiques sont donc teintés et nommés ; les
   autres restent en fond neutre — ils servent de repère, pas de
   sujet.

   Le pays d'une ville sort du répertoire plutôt que d'un calcul
   géométrique : savoir si un point est DANS un polygone est faisable,
   mais une frontière simplifiée à un kilomètre près rangerait un jour
   une ville frontalière du mauvais côté. Le répertoire, lui, ne se
   trompe jamais.
   ───────────────────────────────────────────────────────────────── */
const boite = (contour) => {
  let latMin = 90, latMax = -90, lonMin = 180, lonMax = -180;
  for (const [lat, lon] of contour) {
    if (lat < latMin) latMin = lat;
    if (lat > latMax) latMax = lat;
    if (lon < lonMin) lonMin = lon;
    if (lon > lonMax) lonMax = lon;
  }
  return { latMin, latMax, lonMin, lonMax };
};

export const contoursVisibles = (cadre, versEcran, parPays = {}) => {
  if (!cadre || !versEcran) return [];
  const { latMin, latMax, lonMin, lonMax } = cadre;

  return Object.entries(PAYS).map(([code, { nom, contour }]) => {
    const b = boite(contour);
    /* Le pays touche-t-il le cadre ? Comparaison des boîtes
       englobantes : grossier, mais une frontière qui dépasse un peu
       ne gêne pas — le SVG la coupe au bord. */
    if (b.latMax < latMin || b.latMin > latMax || b.lonMax < lonMin || b.lonMin > lonMax) return null;

    const ecran = contour.map((pt) => versEcran(pt));
    const d = ecran
      .map((xy, i) => `${i === 0 ? "M" : "L"}${xy.map((n) => Math.round(n * 10) / 10).join(",")}`)
      .join(" ") + " Z";

    /* Le point où écrire le nom : le centre de la boîte, ramené à
       l'écran. Suffisant pour des pays d'un seul tenant, et sans le
       coût d'un vrai centroïde. */
    const [cx, cy] = versEcran([(b.latMin + b.latMax) / 2, (b.lonMin + b.lonMax) / 2]);

    return {
      code, nom, d, cx, cy,
      boutiques: parPays[code] || 0,
      /* Largeur à l'écran : sous un certain seuil, écrire le nom du
         pays le rendrait illisible et salirait la carte. */
      largeurEcran: Math.abs(versEcran([b.latMin, b.lonMax])[0] - versEcran([b.latMin, b.lonMin])[0]),
    };
  }).filter(Boolean);
};

/* Dans quel pays est chaque ville. Le répertoire porte le code, pour
   que la teinte d'un pays et le point d'une ville ne puissent pas se
   contredire. */
export const compterParPays = (preparees = []) => {
  const parPays = {};
  for (const b of preparees) {
    const code = b.situee ? PAYS_DE_VILLE[normaliserVille(b.ville)] : null;
    if (!code) continue;
    parPays[code] = (parPays[code] || 0) + 1;
  }
  return parPays;
};
/* LA RECHERCHE. À 21 clients on fait défiler ; à 60, on ne retrouve
   plus personne. Elle cherche dans le nom ET dans la ville : « Bouaké »
   doit sortir les boutiques de Bouaké, pas seulement celle qui
   s'appellerait ainsi. Accents et casse ignorés, comme partout. */
export const filtrerRecherche = (boutiques = [], texte = "") => {
  const q = normaliserVille(texte);
  if (!q) return boutiques;
  return boutiques.filter((b) =>
    normaliserVille(b.nom).includes(q) || normaliserVille(b.ville).includes(q));
};

/* ─────────────────────────────────────────────────────────────────
   LE ZOOM

   Verdict du patron le 27 décembre 2026 : « quand on zoome, les
   points doivent être zoomés aussi, c'est-à-dire diminuer de volume.
   Et le zoom doit être efficace. »

   Il a mis le doigt sur une tricherie. Il n'y avait pas de zoom : il
   y avait DEUX PROJECTIONS FIGÉES — « mes boutiques » et « toute
   l'Afrique » — et deux rayons de points écrits en dur, un pour
   chaque. Entre les deux, rien. Et surtout, un disque de 6 pixels
   posé sur l'Afrique entière couvre un pays : vu de loin, les points
   ne rapetissaient pas, ils écrasaient la carte.

   Ici, un seul réglage continu : `k`, le facteur de zoom. Tout en
   découle — le cadre géographique, la taille des points, l'affichage
   ou non des noms de villes. Les deux boutons d'avant ne sont plus
   des vues séparées, juste deux valeurs de `k`.

   CE QUI NE SE DÉFORME JAMAIS : le cadre est divisé par `k` en
   longitude ET dans l'espace de Mercator, du même facteur. Son
   rapport largeur/hauteur ne bouge donc pas d'un zoom à l'autre —
   la carte garde sa hauteur à l'écran, et les pays leur forme. Un
   zoom qui n'agirait que sur une des deux dimensions étirerait le
   continent à chaque pression.
   ───────────────────────────────────────────────────────────────── */

/* `k = 1` montre l'Afrique entière, large de 88 degrés.

   LA BUTÉE ÉTAIT À 12, ET C'ÉTAIT TROP COURT. Le patron, le 27
   décembre 2026 : « ça doit pouvoir zoomer jusqu'à la ville d'un
   client ». À 12, la fenêtre fait encore 7 degrés — environ 800
   kilomètres de large. Ce n'est pas une ville, c'est un quart de
   pays. J'avais choisi 12 sans calculer ce que ça donnait au sol.

   À 400, elle fait 0,22 degré, soit une vingtaine de kilomètres :
   l'étendue d'une ville. C'est la nouvelle butée.

   CE QU'IL FAUT SAVOIR, ET QUE LA CARTE NE DIRA PAS TOUTE SEULE : au
   fond du zoom, il n'y a ni rues, ni quartiers, ni l'emplacement réel
   de la boutique. Le répertoire ne connaît qu'un point par ville, et
   le fond de carte que des frontières de pays. On approche donc d'un
   repère, pas d'une adresse. Pousser la butée plus loin agrandirait
   du vide — et donnerait à croire à une précision qui n'existe pas. */
export const ZOOM_MIN = 1;
export const ZOOM_MAX = 400;
/* Le zoom auquel on arrive en touchant une ville.

   PAS LA BUTÉE, ET C'EST DÉLIBÉRÉ. Essayé à 120 : l'écran devenait un
   rectangle vert uni avec un seul point au milieu. Techniquement on
   était bien « sur la ville » ; en pratique on ne voyait plus rien, ni
   la forme du pays, ni les villes voisines, ni où l'on se trouvait.
   Le fond de carte n'a pas de quoi remplir cette échelle.

   À 60, la fenêtre fait un degré et demi — environ 160 kilomètres :
   la ville est au centre, bien seule, mais on garde de quoi se
   repérer. Qui veut descendre plus bas a toujours le bouton +. */
export const ZOOM_VILLE = 60;

/* Au-delà de ce zoom, on prévient : il n'y a plus rien à découvrir.
   Sans ce mot, un écran vert vide passe pour une carte cassée. */
export const ZOOM_VIDE = 60;
/* Un pas multiplicatif, pas additif : +1 passe de 1 à 2 (on double)
   puis de 11 à 12 (on ne bouge plus). Un facteur fixe donne le même
   saut ressenti à chaque pression, partout sur l'échelle. */
export const PAS_ZOOM = 1.6;
export const bornerZoom = (k) =>
  Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Number.isFinite(k) ? k : 1));

/* L'inverse de `mercatorY`. Sans elle, on sait descendre une latitude
   dans l'espace de Mercator mais pas en remonter — or c'est là que
   le zoom et le déplacement travaillent. */
export const latDepuisMercator = (y) =>
  (2 * Math.atan(Math.exp(y)) - Math.PI / 2) / RAD;

/* Le centre d'un cadre. La latitude se prend AU MILIEU DE MERCATOR,
   pas au milieu des degrés : les deux ne sont pas le même point dès
   qu'on s'éloigne de l'équateur, et un zoom centré sur le mauvais
   milieu dérive vers le nord à chaque pression. */
export const centreDe = (cadre) => ({
  lon: (cadre.lonMin + cadre.lonMax) / 2,
  lat: latDepuisMercator((mercatorY(cadre.latMax) + mercatorY(cadre.latMin)) / 2),
});

/* Le cadre à montrer, pour un zoom et un centre donnés.

   LE CENTRE EST BORNÉ : sans cela, on tire la carte jusqu'à ce que
   l'Afrique sorte de l'écran et qu'il ne reste qu'un rectangle vide,
   sans aucun moyen de comprendre comment revenir. La fenêtre reste
   donc toujours à l'intérieur du continent. */
export const cadreZoom = (base, centre, k) => {
  const kk = bornerZoom(k);
  const demiLon = (base.lonMax - base.lonMin) / 2 / kk;
  const yHaut = mercatorY(base.latMax);
  const yBas = mercatorY(base.latMin);
  const demiY = (yHaut - yBas) / 2 / kk;

  const lon = Math.min(base.lonMax - demiLon,
    Math.max(base.lonMin + demiLon, centre?.lon ?? 0));
  const y = Math.min(yHaut - demiY,
    Math.max(yBas + demiY, mercatorY(centre?.lat ?? 0)));

  return {
    lonMin: lon - demiLon, lonMax: lon + demiLon,
    latMin: latDepuisMercator(y - demiY), latMax: latDepuisMercator(y + demiY),
  };
};

/* LE ZOOM QUI CADRE LES BOUTIQUES. C'est ce que montrait l'ancien
   bouton « Mes boutiques », mais calculé au lieu d'être une seconde
   projection : on cherche le `k` le plus grand qui les contienne
   toutes, et le centre qui va avec. */
export const vueBoutiques = (points = [], base = CADRE_AFRIQUE) => {
  const coords = points.map((p) => p?.coord).filter(Boolean);
  if (coords.length === 0) return { k: 1, centre: centreDe(base) };

  let latMin = 90, latMax = -90, lonMin = 180, lonMax = -180;
  for (const [lat, lon] of coords) {
    if (lat < latMin) latMin = lat;
    if (lat > latMax) latMax = lat;
    if (lon < lonMin) lonMin = lon;
    if (lon > lonMax) lonMax = lon;
  }
  /* Une seule ville : il n'y a pas d'étendue à cadrer. On ouvre une
     fenêtre d'un degré plutôt que de diviser par zéro. */
  if (lonMax - lonMin < 0.5) { const c = (lonMin + lonMax) / 2; lonMin = c - 0.5; lonMax = c + 0.5; }
  if (latMax - latMin < 0.5) { const c = (latMin + latMax) / 2; latMin = c - 0.5; latMax = c + 0.5; }

  /* Du souffle : une ville pile au bord est à moitié coupée, et son
     nom entièrement. */
  const etendueLon = (lonMax - lonMin) * 1.5;
  const etendueY = (mercatorY(latMax) - mercatorY(latMin)) * 1.5;

  const k = bornerZoom(Math.min(
    (base.lonMax - base.lonMin) / etendueLon,
    (mercatorY(base.latMax) - mercatorY(base.latMin)) / etendueY));

  return {
    k,
    centre: {
      lon: (lonMin + lonMax) / 2,
      lat: latDepuisMercator((mercatorY(latMax) + mercatorY(latMin)) / 2),
    },
  };
};

/* LE RAYON D'UN POINT SUIT LE ZOOM. C'est la demande exacte du
   patron, et elle est juste : un point est un repère posé sur un
   lieu. Vu de loin il doit redevenir un grain, sinon il ne montre
   plus un lieu — il couvre un pays.

   En racine carrée, deux fois : du nombre de boutiques (deux fois
   plus de boutiques ne fait pas un disque deux fois plus large, mais
   deux fois plus de SURFACE — c'est ainsi que l'œil compare des
   disques) et du zoom.

   LE PLAFOND ÉTAIT À 2,6 ET IL TUAIT L'EFFET. Verdict du patron sur
   la première version : « elles zooment pas même ». Il avait raison,
   et c'était arithmétique : le facteur butait à 2,6, c'est-à-dire
   dès le zoom 6,8. Entre ×7 et ×12 — toute la moitié haute de
   l'échelle — le point ne bougeait plus d'un pixel. J'avais serré ce
   plafond pour empêcher un disque énorme, et j'avais du même coup
   supprimé ce qu'on venait regarder.

   Il reste un plafond, parce qu'un disque sans limite finirait par
   couvrir l'écran entier, mais il est placé là où il ne gêne plus :
   on grossit tout le long du zoom utile. */
export const rayonVille = (nombre = 1, k = 1) => {
  const base = 1.4 + Math.sqrt(Math.max(1, nombre || 1));
  const facteur = Math.min(Math.sqrt(bornerZoom(k)), 12);
  return Math.round(base * facteur * 10) / 10;
};

/* Au-dessous de ce zoom, les noms de villes ne s'écrivent pas. Sur
   l'Afrique entière, vingt noms se chevauchent en une tache : le
   placeur d'étiquettes ne peut rien pour eux, il n'y a pas la place.
   On les retrouve dès qu'on approche. */
export const ZOOM_NOMS = 2.2;

/* DÉPLACER LA CARTE AU DOIGT. Reçoit un déplacement en unités de
   dessin (celles du viewBox) et rend le nouveau centre.

   Le signe est inversé exprès : tirer vers la droite fait glisser la
   carte vers la droite, donc le regard se porte plus à l'OUEST. Une
   carte qui part dans l'autre sens donne le mal de mer. */
export const deplacerCentre = (cadre, dx, dy, { largeur = 330, marge = 24, hauteur = 0 } = {}) => {
  const dispoL = largeur - marge * 2;
  const dispoH = hauteur - marge * 2;
  const c = centreDe(cadre);
  if (dispoL <= 0 || dispoH <= 0) return c;
  const lonParUnite = (cadre.lonMax - cadre.lonMin) / dispoL;
  const yParUnite = (mercatorY(cadre.latMax) - mercatorY(cadre.latMin)) / dispoH;
  return {
    lon: c.lon - dx * lonParUnite,
    lat: latDepuisMercator(mercatorY(c.lat) + dy * yParUnite),
  };
};
