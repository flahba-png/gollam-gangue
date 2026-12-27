/* LA CARTE AUX COULEURS DE GOLLAM.

   Les tuiles vectorielles ne contiennent aucune couleur : elles ne
   disent que « ici une route, là un fleuve, là un bâtiment ». C'est
   la feuille de style qui décide à quoi ça ressemble. C'est
   exactement ce que fait Snapchat avec Snap Map — même technique,
   mêmes outils — et c'est pour ça qu'une carte peut être reconnue
   comme étant la sienne.

   On part du thème clair de Protomaps et on le repeint. On ne
   réécrit PAS les couches une à une : il y en a plus de cent, elles
   changent à chaque version du schéma de tuiles, et les maintenir à
   la main serait repartir pour 750 lignes de dessin — exactement ce
   qu'on vient de supprimer.

   RÈGLE DE TEINTE, la même que partout dans l'application : le vert
   est un SIGNAL, jamais un fond. Un fond de carte entièrement vert
   rendrait les pastilles des boutiques — qui sont vertes — invisibles
   sur lui. La terre reste donc presque blanche, la végétation à
   peine teintée, et le vert profond de la marque est réservé à ce
   qu'on vient chercher : les boutiques. */
import { namedFlavor, layers } from "@protomaps/basemaps";

/* L'adresse du fichier de tuiles, lue dans l'environnement comme la
   clé Supabase. Jamais en dur : le fichier vit sur le compte
   Cloudflare du patron, et cette adresse change si le compte change.
   Vide = la carte ne s'affiche pas et le dit, plutôt que de rester
   grise sans explication. */
/* ─── LES TROIS FICHIERS DE CARTE ───

   Une carte du monde entier jusqu'aux rues pèserait 131 Go. Hors de
   portée. On la découpe donc en trois tranches, de la plus large à la
   plus fine, et chacune ne garde que le détail qu'elle sait porter :

     monde    tous les continents, les pays, les grandes villes   44 Mo
     afrique  les villes et les grandes routes d'Afrique         343 Mo
     detail   les rues nommées, là où il y a des clients         318 Mo

   CHACUNE EST FACULTATIVE. Avec le seul fichier mondial la carte vit
   très bien : elle s'arrête simplement avant les rues. C'est une
   carte diminuée, pas une carte cassée — et c'est exactement son état
   tant que les gros fichiers ne sont pas posés chez Cloudflare. */
/* ─── OÙ SONT LES FICHIERS, EN PRODUCTION ───

   À la même adresse que l'application, servis par son propre Worker
   depuis le stockage R2 de Cloudflare. Voir `worker/index.js`.

   Écrit ICI et pas dans un `.env` : les fichiers `.env` ne sont pas
   versionnés (ils portent les clés Supabase). Une adresse de fond de
   carte n'est pas un secret — c'est une adresse publique du site. Dans
   un `.env`, elle manquerait au moment de la construction et la carte
   dirait « pas encore configurée » en production, alors qu'elle marche
   parfaitement sur la machine du développeur. Le genre de panne qui ne
   se voit qu'une fois en ligne.

   La variable d'environnement reste prioritaire : c'est elle qui
   permet de travailler sur un serveur de tuiles local. */
/* ─── DEUX FICHIERS, PAS QUATRE — 27 décembre 2026 ───

   On avait découpé toute l'Afrique (327 Mio) et un niveau de détail
   Côte d'Ivoire / Mali (317 Mio). Deux obstacles au moment de les
   poser chez Cloudflare :

   1. wrangler REFUSE tout fichier de plus de 300 Mio
      (MAX_UPLOAD_SIZE_BYTES = 314572800, lu dans son code). Les deux
      gros dépassent de peu — mais ils dépassent.
   2. 700 Mio à envoyer depuis une connexion ivoirienne, c'est des
      heures, et ça se paie.

   Or cette carte montre OÙ SONT LES UTILISATEURS de Gollam, et ils
   sont tous en Côte d'Ivoire et au Mali. `ouest-afrique-z10` couvre
   exactement cela, pèse 74 Mio, et passe sans discussion. Décision du
   patron : monde + Ouest-Afrique seulement.

   `detail` est laissé VIDE, et c'est volontaire : `styleGollam` saute
   les fichiers absents, et le dernier niveau présent est étendu
   jusqu'au zoom 24. En approchant au-delà du zoom 10, la carte
   s'épaissit au lieu de s'arrêter — une carte diminuée, pas une carte
   cassée.

   Le jour où un client s'installe hors d'Afrique de l'Ouest, on
   remettra un fichier plus large ici. */
const PAR_DEFAUT = {
  monde: "/tuiles/monde-z6.pmtiles",
  afrique: "/tuiles/ouest-afrique-z10.pmtiles",
  detail: "",
};

export const URL_MONDE = import.meta.env.VITE_TUILES_MONDE || PAR_DEFAUT.monde;
export const URL_AFRIQUE = import.meta.env.VITE_TUILES_AFRIQUE || PAR_DEFAUT.afrique;
export const URL_DETAIL = import.meta.env.VITE_TUILES_DETAIL || PAR_DEFAUT.detail;
/* Gardé pour ne rien casser pendant la bascule : l'ancien réglage à
   une seule adresse vaut le fichier « monde ». */
export const URL_TUILES = URL_MONDE || import.meta.env.VITE_TUILES_URL || "";

/* Les teintes, tirées de theme.js. Elles sont recopiées ici plutôt
   qu'importées : `C` est un objet VIVANT que le changement de thème
   mute, alors que la feuille de style est construite une fois et
   passée à MapLibre. Lire `C` au moment de la construction figerait
   le thème de ce moment-là sans qu'on le voie. */
const TEINTES = {
  clair: {
    terre: "#FBFBF9",        // presque blanc : le fond ne doit rien réclamer
    eau: "#DCE8EE",          // un bleu lavé, assez distinct pour lire la côte
    vegetation: "#E9F2EB",
    bati: "#EFF1EF",
    route: "#FFFFFF",
    bordRoute: "#E2E6E3",
    texte: "#1A1A1A",
    halo: "#FFFFFF",
    discret: "#8A8F8C",
  },
  sombre: {
    terre: "#17201C",
    eau: "#111B22",
    vegetation: "#1B2A22",
    bati: "#222824",
    route: "#2A322D",
    bordRoute: "#1A221D",
    texte: "#EAF0ED",
    halo: "#0E1512",
    discret: "#8A9691",
  },
};

/* On repeint le thème de Protomaps clé par clé. Les clés absentes de
   cette table gardent la valeur d'origine : une nouvelle version du
   paquet peut en ajouter sans que la carte casse. */
export const drapeauGollam = (sombre = false) => {
  const t = TEINTES[sombre ? "sombre" : "clair"];
  const base = namedFlavor(sombre ? "dark" : "light");

  return {
    ...base,
    background: t.terre,
    earth: t.terre,
    park_a: t.vegetation, park_b: t.vegetation,
    wood_a: t.vegetation, wood_b: t.vegetation,
    scrub_a: t.vegetation, scrub_b: t.vegetation,
    zoo: t.vegetation,
    water: t.eau, beach: t.eau, glacier: t.eau,
    sand: t.terre,
    buildings: t.bati,
    industrial: t.bati, hospital: t.bati, school: t.bati,
    pedestrian: t.bati, military: t.bati, aerodrome: t.bati,

    /* Les routes en blanc sur une terre presque blanche, séparées
       par leur seul liseré. Une route colorée tirerait l'œil vers
       elle, alors qu'ici elle n'est qu'un repère pour retrouver une
       boutique. */
    other: t.route, minor: t.route, minor_a: t.route, minor_b: t.route,
    minor_service: t.route, link: t.route,
    major: t.route, highway: t.route,
    minor_casing: t.bordRoute, minor_service_casing: t.bordRoute,
    link_casing: t.bordRoute, major_casing_late: t.bordRoute,
    highway_casing_late: t.bordRoute, major_casing_early: t.bordRoute,
    highway_casing_early: t.bordRoute,

    /* Les noms de lieux : lisibles, avec un halo, et jamais en vert.
       Le vert reste aux boutiques. */
    city_label: t.texte, city_label_halo: t.halo,
    state_label: t.discret, state_label_halo: t.halo,
    country_label: t.discret,
    subplace_label: t.discret, subplace_label_halo: t.halo,
    other_label: t.discret, other_label_halo: t.halo,
  };
};

/* LE NOM DE LA SOURCE. Les couches de Protomaps référencent la
   source par ce nom exact : le changer ici sans le changer là
   donnerait une carte vide, sans la moindre erreur affichée — le
   pire genre de panne. */
export const SOURCE = "protomaps";
/* Deux sources, donc deux noms. Les couches de Protomaps référencent
   leur source par ce nom exact : se tromper donne une carte vide,
   sans la moindre erreur affichée. */
/* ─── OÙ LES FICHIERS SE PASSENT LE RELAIS ───

   `bas` est le zoom à partir duquel un fichier dessine, `haut` celui
   où il rend la main au suivant.

   Chaque seuil est posé UN CRAN AU-DESSUS du dernier zoom contenu
   dans le fichier : le monde s'arrête au 6 et tient jusqu'au 7,
   l'Afrique s'arrête au 10 et tient jusqu'au 11. Un fichier de tuiles
   sait s'agrandir d'un cran sans devenir flou ; passer la main pile à
   sa limite laisserait une bande où le fichier large a déjà rendu les
   armes et où le fin n'est pas encore arrivé — une carte qui clignote
   au moment précis où l'on approche.

   `nom` sert d'identifiant de source dans la feuille de style. Les
   couches de Protomaps référencent leur source par ce nom exact : se
   tromper donne une carte vide, sans la moindre erreur affichée. */
export const NIVEAUX = [
  { nom: "monde", bas: 0, haut: 7 },
  { nom: "afrique", bas: 7, haut: 11 },
  { nom: "detail", bas: 11, haut: 24 },
];

/* La langue des étiquettes. Le français d'abord : la carte est lue
   par un commerçant ivoirien, pas par un cartographe. */
export const LANGUE = "fr";

/* L'ATTRIBUTION N'EST PAS DÉCORATIVE. Les données viennent
   d'OpenStreetMap, dont la licence EXIGE que la source soit citée
   partout où la carte est montrée. Elle est posée sur la source
   elle-même, et non dans un coin du code où on pourrait l'enlever
   par distraction en nettoyant l'interface. */
const ATTRIBUTION =
  '<a href="https://openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> · ' +
  '<a href="https://protomaps.com" target="_blank" rel="noreferrer">Protomaps</a>';

/* ─── LE RELAIS ENTRE LES DEUX FICHIERS ───

   On demande DEUX FOIS le jeu de couches de Protomaps : une fois
   branché sur le fichier mondial, une fois sur celui du détail. Puis
   on borne chacun en zoom, et on renomme les couches pour qu'aucune
   ne porte le même identifiant que sa jumelle — MapLibre refuse un
   style qui contient deux fois le même nom.

   Certaines couches ont DÉJÀ leurs propres bornes de zoom (les
   numéros d'autoroute n'apparaissent pas avant un certain niveau).
   On croise donc avec l'existant au lieu de l'écraser, et on jette
   celles dont l'intervalle devient vide — une couche qui va de 9 à 7
   ne se dessinerait jamais et encombrerait le style pour rien. */
const borner = (couches, prefixe, zMin, zMax) =>
  couches.map((c) => {
    const bas = Math.max(c.minzoom ?? 0, zMin ?? 0);
    const haut = Math.min(c.maxzoom ?? 24, zMax ?? 24);
    if (bas >= haut) return null;
    const sortie = { ...c, id: `${prefixe}:${c.id}`, minzoom: bas, maxzoom: haut };
    if (bas === 0) delete sortie.minzoom;
    if (haut === 24) delete sortie.maxzoom;
    return sortie;
  }).filter(Boolean);

const sourceTuiles = (url) => ({
  type: "vector",
  url: `pmtiles://${url}`,
  attribution: ATTRIBUTION,
});

/* `monde` est l'adresse du fichier léger, `detail` celle du gros.
   Sans `detail`, la carte vit très bien — elle s'arrête simplement
   avant les rues. */
/* Les fichiers manquants sont SAUTÉS, et le premier présent démarre
   au zoom 0 : sans le fichier mondial, c'est celui d'Afrique qui
   dessine la planète — mal, mais il dessine. Laisser un trou entre le
   zoom 0 et son seuil donnerait un écran blanc, et un écran blanc ne
   dit pas ce qui manque. */
export const styleGollam = ({ urls = null, sombre = false } = {}) => {
  const adresses = urls || { monde: URL_MONDE, afrique: URL_AFRIQUE, detail: URL_DETAIL };
  const drapeau = drapeauGollam(sombre);
  const presents = NIVEAUX.filter((n) => adresses[n.nom]);
  const sources = {};
  const couches = [];

  presents.forEach((niveau, rang) => {
    sources[niveau.nom] = sourceTuiles(adresses[niveau.nom]);
    const bas = rang === 0 ? 0 : niveau.bas;
    const haut = rang === presents.length - 1 ? 24 : niveau.haut;
    couches.push(...borner(
      layers(niveau.nom, drapeau, { lang: LANGUE }), niveau.nom, bas, haut));
  });

  return {
    version: 8,
    /* `glyphs` fournit les polices des étiquettes. Sans lui, la carte
       s'affiche mais AUCUN nom de ville n'apparaît — et rien ne le
       signale, ce qui donne des heures à chercher pourquoi. */
    glyphs: "https://protomaps.github.io/basemaps-assets/fonts/{fontstack}/{range}.pbf",
    sprite: "https://protomaps.github.io/basemaps-assets/sprites/v4/light",
    sources,
    layers: couches,
  };
};
