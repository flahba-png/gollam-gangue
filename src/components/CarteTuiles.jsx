/* LA CARTE, EN VRAIES TUILES.

   Remplace la carte que j'avais dessinée à la main : 50 contours de
   pays figés dans le code, un répertoire de 68 villes, ma propre
   projection, mon propre placeur d'étiquettes. Elle était honnête
   mais bornée — un client à Odienné n'y apparaissait nulle part, et
   sous le niveau du pays il n'y avait rien à voir.

   Le patron a montré Snap Map. C'est la même technique qui est
   employée ici : des tuiles vectorielles, un moteur de rendu, et une
   feuille de style maison. MapLibre est le code de Mapbox, libre,
   repris par la communauté — même moteur que Snapchat, sans clé,
   sans compte et sans facture à la consultation.

   CHARGÉ À PART, ET C'EST ESSENTIEL. Ce fichier est importé par
   `React.lazy` depuis le panneau Admin. MapLibre pèse lourd, et cet
   écran ne sert qu'à une seule personne : les 21 commerçants ne
   doivent pas en télécharger une ligne pour tenir leur caisse. */
import { useEffect, useRef, useState } from "react";
/* MapLibre 6 N'A PAS D'EXPORT PAR DÉFAUT. On nomme ce qu'on prend —
   et le paquet n'entre dans le lot téléchargé que par ces noms-là. */
import { Map as CarteGL, NavigationControl, addProtocol } from "maplibre-gl";
import { Protocol } from "pmtiles";
import "maplibre-gl/dist/maplibre-gl.css";
import { C, R, TAILLES, ESP } from "../theme";
import { URL_MONDE, URL_AFRIQUE, URL_DETAIL, styleGollam } from "../carteStyle";

/* LE PROTOCOLE `pmtiles://` S'ENREGISTRE UNE SEULE FOIS POUR TOUTE LA
   PAGE. MapLibre le garde dans une table globale ; l'enregistrer à
   chaque montage du composant empilerait les gestionnaires, et
   rouvrir la carte une deuxième fois lèverait une erreur de
   protocole déjà pris. */
let protocoleInscrit = false;
const inscrireProtocole = () => {
  if (protocoleInscrit) return;
  const p = new Protocol();
  addProtocol("pmtiles", p.tile);
  protocoleInscrit = true;
};

/* ─── LES PASTILLES NE SONT PLUS DU HTML ───

   Première version : un bouton HTML par ville, posé par MapLibre.
   Simple, et joli — mais incapable de REGROUPER.

   Vu à l'écran le 27 décembre 2026, en vue « Toute l'Afrique » :
   Abidjan, Bouaké, Issia, Daloa et Yamoussoukro tiennent dans
   l'épaisseur d'un doigt. Les cinq pastilles se recouvraient et il
   ne restait qu'un « 1 » posé sur une pile. On ne lisait rien, et
   surtout on ne pouvait plus en toucher aucune.

   Le regroupement doit se refaire à CHAQUE cran de zoom, pendant le
   geste. Seul le moteur de la carte peut suivre : il tient déjà les
   points, il sait lesquels se chevauchent à l'écran. On lui confie
   donc les pastilles, et on dessine à sa manière.

   C'est ce que fait Snapchat : de loin une grosse pastille avec le
   total, qui se sépare en villes dès qu'on approche. */

const SOURCE_PTS = "boutiques";
const COUCHE_AMAS = "amas";
const COUCHE_AMAS_NB = "amas-nombre";
const COUCHE_VILLE = "ville";
const COUCHE_VILLE_NB = "ville-nombre";
const COUCHE_VILLE_NOM = "ville-nom";

/* Au-delà de ce zoom, plus aucun regroupement : chaque ville reprend
   sa place. 10 cadre une région — à partir de là deux villes ne se
   recouvrent plus jamais. */
const ZOOM_FIN_AMAS = 10;
/* La distance, en pixels d'écran, en dessous de laquelle deux points
   sont réunis. 45 ≈ la largeur d'un doigt : c'est la vraie mesure,
   puisque le but est qu'on puisse en toucher un seul. */
const RAYON_AMAS = 45;

/* LA TAILLE DU NOM DE VILLE.

   11 px, jamais moins : c'est la règle de lisibilité de l'application,
   et elle a raison — un commerçant de cinquante ans ne lit pas du 9 px
   sur un téléphone en plein soleil. */
const TAILLE_NOM = 11.5;

/* La police doit exister dans le jeu de glyphes de Protomaps. Un nom
   inexact ne lève AUCUNE erreur : les nombres disparaissent, tout
   simplement, et on cherche longtemps. Vérifié dans le paquet. */
const POLICE = ["Noto Sans Medium"];

const versGeoJSON = (points) => ({
  type: "FeatureCollection",
  features: (points || [])
    .filter((p) => p && p.lat != null && p.lon != null)
    .map((p) => ({
      type: "Feature",
      /* Les propriétés sont le SEUL bagage qui revient au clic : ce
         qui n'est pas dedans est perdu. D'où lat/lon recopiés. */
      properties: {
        cle: String(p.cle ?? ""), ville: String(p.ville ?? ""),
        texte: String(p.texte ?? ""), couleur: p.couleur || C.green,
        lat: p.lat, lon: p.lon,
        /* `nombre` sert à additionner dans les amas : un amas de deux
           villes de 3 et 5 boutiques doit afficher 8, pas 2. */
        nombre: Number(p.texte) || 1,
      },
      geometry: { type: "Point", coordinates: [p.lon, p.lat] },
    })),
});

/* ─── CADRER SUR UN ENSEMBLE DE POINTS ───

   `cadre` vaut [[lonMin, latMin], [lonMax, latMax]]. MapLibre calcule
   lui-même le zoom le plus serré qui contienne tout — c'est ce que
   faisait l'ancienne carte à la main, en moins bien.

   `maxZoom` empêche un piège : avec UNE SEULE boutique, le cadre est
   un point, et sans butée MapLibre descendrait au ras du sol sur une
   position qu'on ne connaît qu'à la ville près. On promettrait une
   précision qu'on n'a pas.

   Les marges laissent les pastilles à l'intérieur : sans elles, une
   boutique au bord du cadre se retrouve à moitié coupée. */
const MARGES = { top: 40, bottom: 28, left: 28, right: 28 };
const ZOOM_MAX_CADRE = 12;

const poserLesCouches = (m, derniersPoints, dernierChoisir, pret) => {
  if (!m || m.getSource(SOURCE_PTS)) return;
  m.addSource(SOURCE_PTS, {
    type: "geojson",
    data: versGeoJSON(derniersPoints.current),
    cluster: true,
    clusterMaxZoom: ZOOM_FIN_AMAS,
    clusterRadius: RAYON_AMAS,
    /* Un amas doit afficher le nombre de BOUTIQUES, pas le nombre
       de villes réunies. Sans cette somme, deux villes de 3 et 5
       boutiques annonceraient « 2 ». */
    clusterProperties: { total: ["+", ["get", "nombre"]] },
  });

  /* L'AMAS. Un disque blanc cerclé de vert, comme une pastille —
     en plus gros, et le gros vient du nombre : un amas de vingt
     boutiques doit sauter aux yeux plus qu'un amas de deux. */
  m.addLayer({
    id: COUCHE_AMAS, type: "circle", source: SOURCE_PTS,
    filter: ["has", "point_count"],
    paint: {
      "circle-color": C.surface,
      "circle-stroke-color": C.green,
      "circle-stroke-width": 2.5,
      "circle-radius": ["interpolate", ["linear"], ["get", "total"],
        2, 19, 10, 24, 40, 30],
      "circle-opacity": 0.96,
    },
  });
  m.addLayer({
    id: COUCHE_AMAS_NB, type: "symbol", source: SOURCE_PTS,
    filter: ["has", "point_count"],
    layout: {
      "text-field": ["to-string", ["get", "total"]],
      "text-font": POLICE, "text-size": 14,
      "text-allow-overlap": true,
    },
    paint: { "text-color": C.green },
  });

  /* LA VILLE SEULE. Même dessin, bordure à la couleur de son état :
     verte si au moins une boutique y est active, grise sinon. */
  m.addLayer({
    id: COUCHE_VILLE, type: "circle", source: SOURCE_PTS,
    filter: ["!", ["has", "point_count"]],
    paint: {
      "circle-color": C.surface,
      "circle-stroke-color": ["get", "couleur"],
      "circle-stroke-width": 2.5,
      "circle-radius": 16,
      "circle-opacity": 0.96,
    },
  });
  m.addLayer({
    id: COUCHE_VILLE_NB, type: "symbol", source: SOURCE_PTS,
    filter: ["!", ["has", "point_count"]],
    layout: {
      "text-field": ["get", "texte"],
      "text-font": POLICE, "text-size": 13,
      "text-allow-overlap": true,
    },
    paint: { "text-color": ["get", "couleur"] },
  });

  /* ─── LE NOM DE LA VILLE, SOUS SA PASTILLE ───

     Demandé par le patron le 27 décembre 2026 : « je veux leurs noms
     sur le point ». L'ancienne carte dessinée à la main les avait ; je
     les avais perdus en confiant les pastilles au moteur de carte.

     Sans le nom, une pastille « 3 » posée quelque part en Côte
     d'Ivoire ne dit rien : il faut reconnaître le pays de mémoire. Le
     chiffre répond à « combien », le nom à « où » — et c'est « où »
     qu'on vient chercher sur une carte.

     SEULEMENT SUR LES VILLES SEULES. Un amas réunit plusieurs villes :
     lui coller un nom serait un mensonge, on ne saurait pas lequel
     choisir.

     Pas de `text-allow-overlap` ici, contrairement aux chiffres : si
     deux noms se recouvrent, MapLibre en cache un. C'est voulu — un
     chiffre dans une pastille a sa place réservée, un nom posé à côté
     n'en a pas, et deux noms l'un sur l'autre ne se lisent ni l'un ni
     l'autre. Mieux vaut un nom de moins qu'une bouillie.

     Le halo est ce qui rend le nom lisible par-dessus n'importe quoi —
     une route, une forêt, un fleuve. Sans lui le texte se noie dès
     qu'on approche. */
  m.addLayer({
    id: COUCHE_VILLE_NOM, type: "symbol", source: SOURCE_PTS,
    filter: ["!", ["has", "point_count"]],
    layout: {
      "text-field": ["get", "ville"],
      "text-font": POLICE, "text-size": TAILLE_NOM,
      /* Posé SOUS la pastille, pas dessus : au-dessus il se glisse
         entre le doigt et le point qu'on vise. */
      "text-anchor": "top",
      "text-offset": [0, 1.5],
      "text-padding": 4,
      "text-optional": true,
    },
    paint: {
      "text-color": C.text,
      "text-halo-color": C.surface,
      "text-halo-width": 1.6,
    },
  });

  /* TOUCHER UN AMAS L'OUVRE. MapLibre sait à quel zoom il se
     sépare : on y va, plutôt que de deviner un pas de zoom qui
     laisserait parfois l'amas entier. */
  m.on("click", COUCHE_AMAS, (e) => {
    const f = e.features?.[0];
    if (!f) return;
    const src = m.getSource(SOURCE_PTS);
    Promise.resolve(src.getClusterExpansionZoom(f.properties.cluster_id))
      .then((z) => m.easeTo({ center: f.geometry.coordinates, zoom: z, duration: 700 }))
      .catch(() => { /* l'amas a disparu entre-temps : rien à ouvrir */ });
  });

  m.on("click", COUCHE_VILLE, (e) => {
    const f = e.features?.[0];
    if (!f || !dernierChoisir.current) return;
    const p = f.properties;
    dernierChoisir.current({ cle: p.cle, ville: p.ville, texte: p.texte,
      lat: p.lat, lon: p.lon, couleur: p.couleur });
  });

  /* Le doigt ne voit pas le curseur, mais la souris si : sans ça,
     rien ne dit qu'une pastille se touche. */
  [COUCHE_AMAS, COUCHE_VILLE].forEach((couche) => {
    m.on("mouseenter", couche, () => { m.getCanvas().style.cursor = "pointer"; });
    m.on("mouseleave", couche, () => { m.getCanvas().style.cursor = ""; });
  });

  pret.current = true;
};

export default function CarteTuiles({
  points = [], centre = null, zoom = 5, cadre = null, sombre = false,
  onChoisir = null, hauteur = 320,
}) {
  const boite = useRef(null);
  const carte = useRef(null);
  /* Les points et le gestionnaire de clic sont lus DANS des
     fonctions posées une seule fois sur la carte. Sans ces deux
     références, ces fonctions garderaient à jamais les valeurs du
     premier rendu — on toucherait une ville et il ne se passerait
     rien après le premier rafraîchissement. */
  const derniersPoints = useRef(points);
  const dernierChoisir = useRef(onChoisir);
  const pret = useRef(false);
  const oeil = useRef(null);
  const [erreur, setErreur] = useState("");
  /* CONNU DÈS LE RENDU, donc décidé au rendu. Le mettre dans un effet
     obligerait à régler l'état depuis l'effet — un aller-retour de
     rendu pour une information qui n'a jamais changé. */
  /* Le fichier mondial suffit à faire une carte. Celui du détail
     n'ajoute que les rues : son absence ne doit pas tout éteindre. */
  const configuree = Boolean(URL_MONDE || URL_AFRIQUE || URL_DETAIL);

  /* ─── LA CARTE, CRÉÉE UNE FOIS ───
     Elle n'est PAS recréée quand les boutiques changent : détruire et
     refabriquer une carte à chaque rafraîchissement ferait repartir
     la vue au point de départ et retélécharger les tuiles. Seuls les
     données des pastilles sont remplacées, plus bas. */
  useEffect(() => {
    if (!boite.current || carte.current || !configuree) return;
    inscrireProtocole();
    try {
      carte.current = new CarteGL({
        container: boite.current,
        style: styleGollam({ sombre }),
        ...(cadre
          ? { bounds: cadre, fitBoundsOptions: { padding: MARGES, maxZoom: ZOOM_MAX_CADRE } }
          : { center: centre ? [centre.lon, centre.lat] : [-5, 8], zoom }),
        /* Le pivot et l'inclinaison n'apportent rien pour retrouver
           une boutique, et ils se déclenchent tout seuls à deux
           doigts — on croit zoomer, la carte part de travers. */
        pitchWithRotate: false, dragRotate: false, touchZoomRotate: true,
        attributionControl: { compact: true },

        /* ─── LA CARTE NE DOIT PAS CONFISQUER LE DOIGT ───

           Signalé par le patron le 27 décembre 2026 : « le défilement
           de la carte ».

           Une carte pleine largeur posée au milieu d'une liste est un
           piège. Le doigt qui veut faire DÉFILER LA PAGE tombe dessus
           et déplace la carte à la place. On se retrouve bloqué : la
           liste des boutiques est juste en dessous et on ne peut plus
           l'atteindre. C'est insupportable, et c'est exactement ce qui
           arrive sur tous les sites qui oublient ce réglage.

           `cooperativeGestures` partage le geste : UN doigt fait
           défiler la page, DEUX doigts déplacent et zooment la carte.
           À la souris, la molette fait défiler la page et Ctrl +
           molette zoome.

           Ce n'est pas une gêne : c'est la convention de Google Maps
           intégré, et personne n'a besoin qu'on la lui explique. */
        cooperativeGestures: true,

        /* MapLibre affiche l'explication EN ANGLAIS par défaut. Elle
           apparaît pile au moment où quelqu'un est bloqué — c'est le
           pire moment pour ne pas comprendre ce qu'on lit. */
        locale: {
          "CooperativeGesturesHandler.WindowsHelpText": "Ctrl + molette pour zoomer",
          "CooperativeGesturesHandler.MacHelpText": "⌘ + molette pour zoomer",
          "CooperativeGesturesHandler.MobileHelpText": "Deux doigts pour déplacer la carte",
          "NavigationControl.ZoomIn": "Approcher",
          "NavigationControl.ZoomOut": "Reculer",
          "AttributionControl.ToggleAttribution": "Afficher les sources",
          "Map.Title": "Carte",
          "ScaleControl.Meters": "m",
          "ScaleControl.Kilometers": "km",
        },
      });
      carte.current.touchZoomRotate.disableRotation();

      /* ─── LA CARTE DOIT SUIVRE SON CADRE ───

         MapLibre mesure son conteneur UNE SEULE FOIS, au démarrage, et
         fixe la taille de sa toile. Si le cadre grandit après — le
         volet qu'on ouvre, la fenêtre qu'on élargit, un téléphone
         qu'on tourne, le clavier qui se referme — la toile garde
         l'ancienne taille et le reste demeure BLANC.

         Signalé par le patron le 27 décembre 2026 : « le haut je
         vois, mais du milieu en bas je vois pas ». La carte n'était
         pas cassée, elle était restée à la taille qu'elle avait au
         moment où elle est née.

         Un ResizeObserver plutôt que l'événement `resize` de la
         fenêtre : ici c'est le CADRE qui change, souvent sans que la
         fenêtre bouge d'un pixel. */
      if (typeof ResizeObserver !== "undefined") {
        oeil.current = new ResizeObserver(() => {
          if (carte.current) carte.current.resize();
        });
        oeil.current.observe(boite.current);
      }
      carte.current.addControl(new NavigationControl({ showCompass: false }), "top-right");
      /* UNE MESURE DE PLUS, UNE FOIS LA CARTE PRÊTE.

         Le ResizeObserver rattrape les changements qui viennent
         APRÈS. Mais le cadre bouge aussi pendant le tout premier
         affichage — les polices qui arrivent, la mise en page qui se
         pose, une barre d'outils du navigateur qui se replie. Si
         MapLibre a mesuré pendant cette seconde-là, il a mesuré une
         taille qui n'existe déjà plus.

         Deux mesures gratuites valent mieux qu'une moitié d'écran
         blanche. */
      carte.current.on("load", () => {
        carte.current?.resize();
        poserLesCouches(carte.current, derniersPoints, dernierChoisir, pret);
      });

      carte.current.on("error", (e) => {
        /* On dit ce qui ne va pas. Une carte grise et muette envoie
           chercher la panne pendant une heure. */
        setErreur(e?.error?.message || "La carte n'a pas pu se charger.");
      });
    } catch (e) {
      /* MapLibre a besoin de WebGL. Sur un téléphone trop ancien, le
         constructeur lève tout de suite, et il faut le dire plutôt
         que de laisser un rectangle vide. C'est le seul cas où l'on
         règle l'état depuis l'effet, faute de pouvoir savoir avant
         d'essayer — le reste des pannes arrive par `on("error")`,
         qui est déjà asynchrone. */
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setErreur(e?.message || "La carte n'a pas pu démarrer sur cet appareil.");
    }

    return () => {
      if (oeil.current) { oeil.current.disconnect(); oeil.current = null; }
      if (carte.current) { carte.current.remove(); carte.current = null; }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [configuree]);

  /* ─── LES PASTILLES, LEURS AMAS, ET LE CLIC ───
     Posées une seule fois, quand la carte est prête. Elles lisent
     leurs données d'une source qu'on remplace ensuite sans rien
     redessiner. */
  /* `poserLesCouches` vit au niveau du module, juste au-dessus :
     elle ne dépend d'aucun état, seulement des références qu'on lui
     passe. Déclarée ici, elle aurait été utilisée avant d'exister. */

  /* Les données changent, le dessin ne bouge pas : on remplace le
     contenu de la source. Recréer les couches à chaque
     rafraîchissement ferait clignoter la carte. */
  useEffect(() => {
    derniersPoints.current = points;
    dernierChoisir.current = onChoisir;
    const m = carte.current;
    if (!m || !pret.current) return;
    const src = m.getSource(SOURCE_PTS);
    if (src) src.setData(versGeoJSON(points));
  }, [points, onChoisir]);

  /* ─── LA VUE SUIT CE QU'ON LUI DEMANDE ───
     `flyTo` plutôt qu'un saut : voir la carte se déplacer dit d'où
     l'on vient. Un saut sec laisse à se demander si c'est encore la
     même carte. */
  useEffect(() => {
    if (!carte.current || !centre) return;
    carte.current.flyTo({ center: [centre.lon, centre.lat], zoom, duration: 900 });
  }, [centre, zoom]);

  /* Le cadre est un tableau fabriqué à chaque rendu du parent : comparé
     par identité, il serait toujours « nouveau » et la carte se
     recadrerait sans arrêt, interdisant tout déplacement à la main.
     On le compare donc par sa VALEUR. */
  const cleCadre = cadre ? JSON.stringify(cadre) : "";
  useEffect(() => {
    if (!carte.current || !cleCadre) return;
    carte.current.fitBounds(JSON.parse(cleCadre),
      { padding: MARGES, maxZoom: ZOOM_MAX_CADRE, duration: 900 });
  }, [cleCadre]);

  if (!configuree || erreur) {
    return (
      <div style={{ height: hauteur, borderRadius: R.petit, background: C.surface2,
        display: "flex", alignItems: "center", justifyContent: "center",
        padding: ESP.lg, textAlign: "center" }}>
        <div style={{ fontSize: TAILLES.texte, color: C.muted, lineHeight: 1.5 }}>
          {erreur || "La carte n'est pas encore configurée : l'adresse du fichier de tuiles manque."}
        </div>
      </div>
    );
  }

  return (
    <div ref={boite} style={{ height: hauteur, borderRadius: R.petit, overflow: "hidden" }} />
  );
}
