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
import { enClair } from "../cartePannes";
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
const COUCHE_VILLE = "ville";
const COUCHE_VILLE_NB = "ville-nombre";
const COUCHE_VILLE_NOM = "ville-nom";

/* LA TAILLE DU NOM DE VILLE.

   11 px, jamais moins : c'est la règle de lisibilité de l'application,
   et elle a raison — un commerçant de cinquante ans ne lit pas du 9 px
   sur un téléphone en plein soleil. */
const TAILLE_NOM = 11.5;

/* Le regroupement, son rayon et le nom des amas vivent dans
   `amas.js` : c'est du calcul, ça se prouve, et ça n'a rien à faire
   dans un composant d'affichage. */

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
        /* Ce qui est ÉCRIT sous la pastille, qui n'est pas toujours la
           ville : une boutique dont la position a été relevée porte
           son propre nom, puisqu'on sait précisément où elle est. */
        etiquette: String(p.etiquette ?? p.ville ?? ""),
        texte: String(p.texte ?? ""), couleur: p.couleur || C.green,
        lat: p.lat, lon: p.lon,
        /* `nombre` sert à additionner dans les amas : un amas de deux
           villes de 3 et 5 boutiques doit afficher 8, pas 2. */
        nombre: Number(p.texte) || 1,
        /* POSITION RELEVÉE, OU SEULEMENT LA VILLE ? Un point plein dit
           « elle est là » ; un rond creux dit « quelque part par ici ».
           Sans cette différence, un emplacement inventé autour du
           centre-ville serait indiscernable d'une position marquée au
           viseur — et marquer une position ne servirait plus à rien. */
        approx: Boolean(p.approx),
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
/* LA MARGE DU BAS EST LA PLUS GRANDE, et ce n'est pas une coquetterie :
   le nom s'écrit SOUS la pastille, et la barre des sources occupe déjà
   ce coin. Vu à l'écran le 27 décembre 2026 — Abidjan était la seule
   pastille sans nom, non par manque de place sur la carte mais parce
   que son nom passait derrière « OpenStreetMap · Protomaps ».
   La marge du haut tient compte des boutons de zoom. */
const MARGES = { top: 44, bottom: 56, left: 32, right: 32 };
const ZOOM_MAX_CADRE = 12;

const poserLesCouches = (m, derniersPoints, dernierChoisir, pret) => {
  if (!m || m.getSource(SOURCE_PTS)) return;
  /* PAS DE `cluster: true` ICI, ET C'EST LE POINT.

     MapLibre sait regrouper et il compte juste — mais il ne sait pas
     NOMMER un amas. On n'obtenait donc que des ronds numérotés, et au
     cadrage d'ouverture presque tout est regroupé : la carte ne
     portait plus un seul nom.

     Le regroupement se fait maintenant dans `amas.js`, avant d'arriver
     ici, et chaque pastille — seule ou groupée — porte son étiquette. */
  m.addSource(SOURCE_PTS, { type: "geojson", data: versGeoJSON(derniersPoints.current) });

  /* LA VILLE SEULE. Même dessin, bordure à la couleur de son état :
     verte si au moins une boutique y est active, grise sinon. */
  m.addLayer({
    id: COUCHE_VILLE, type: "circle", source: SOURCE_PTS,
    paint: {
      "circle-color": C.surface,
      "circle-stroke-color": ["get", "couleur"],
      /* Creux et plus petit quand l'emplacement est approximatif : on
         voit la carte à travers, et l'œil fait la différence sans
         qu'on ait à l'expliquer. */
      "circle-stroke-width": ["case", ["get", "approx"], 1.6, 2.5],
      "circle-radius": ["case", ["get", "approx"], 11, 16],
      "circle-opacity": ["case", ["get", "approx"], 0.12, 0.96],
    },
  });
  m.addLayer({
    id: COUCHE_VILLE_NB, type: "symbol", source: SOURCE_PTS,
    layout: {
      /* Le nombre ne s'écrit que dans une pastille qui en réunit
         plusieurs. Un « 1 » dans chaque rond creux n'apprendrait rien
         et brouillerait l'éventail d'une ville. */
      "text-field": ["case", ["get", "approx"], "", ["get", "texte"]],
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
    layout: {
      "text-field": ["get", "etiquette"],
      "text-font": POLICE, "text-size": TAILLE_NOM,
      /* Posé SOUS la pastille, pas dessus : au-dessus il se glisse
         entre le doigt et le point qu'on vise. */
      "text-anchor": "top",
      "text-offset": [0, 1.4],
      /* NOS NOMS PASSENT DEVANT CEUX DU FOND DE CARTE.

         MapLibre place les étiquettes par ordre de couche, et les
         nôtres arrivent après celles d'OpenStreetMap : elles perdaient
         donc la place et disparaissaient. Vu à l'écran le 27 décembre
         2026 — deux pastilles sur quatre restaient muettes, effacées
         par un nom de pays et par la barre des sources.

         Le premier essai interdisait le chevauchement, pour éviter deux
         noms l'un sur l'autre. Ce risque a disparu avec le
         regroupement : deux pastilles sont désormais toujours séparées
         d'au moins un doigt, donc leurs noms aussi. Reste le seul
         chevauchement possible, avec le fond de carte — et entre le nom
         d'une ville où le patron a un client et celui d'un pays qu'il
         connaît par cœur, le choix est fait.

         Le halo rend le nom lisible même posé sur un autre texte. */
      "text-allow-overlap": true,
      "text-ignore-placement": true,
    },
    paint: {
      "text-color": C.text,
      "text-halo-color": C.surface,
      "text-halo-width": 2,
    },
  });

  m.on("click", COUCHE_VILLE, (e) => {
    const f = e.features?.[0];
    if (!f || !dernierChoisir.current) return;
    const p = f.properties;
    dernierChoisir.current({ cle: p.cle, ville: p.ville, texte: p.texte,
      etiquette: p.etiquette, lat: p.lat, lon: p.lon, couleur: p.couleur });
  });

  /* Le doigt ne voit pas le curseur, mais la souris si : sans ça,
     rien ne dit qu'une pastille se touche. */
  [COUCHE_VILLE].forEach((couche) => {
    m.on("mouseenter", couche, () => { m.getCanvas().style.cursor = "pointer"; });
    m.on("mouseleave", couche, () => { m.getCanvas().style.cursor = ""; });
  });

  pret.current = true;
};

export default function CarteTuiles({
  points = [], centre = null, zoom = 5, cadre = null, sombre = false,
  onChoisir = null, hauteur = 320, viseur = false, onVue = null,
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
  const derniereVue = useRef(onVue);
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

      /* ─── LE VISEUR SUIT LE CENTRE ───

         Placer une boutique « à la main » ne se fait PAS en touchant
         la carte du doigt : le doigt masque justement le point qu'on
         vise, et sur un téléphone il porte à plusieurs dizaines de
         mètres près. On déplace la carte sous une croix fixe, et on
         valide. C'est ainsi que font toutes les applications de
         livraison, et pour cette raison-là.

         `moveend` et non `move` : prévenir à chaque pixel ferait
         refaire un rendu au parent pendant tout le geste. */
      carte.current.on("moveend", () => {
        const m = carte.current;
        if (!m || !derniereVue.current) return;
        const c = m.getCenter();
        /* Le ZOOM part avec le centre : c'est lui qui décide du
           regroupement des pastilles, calculé par le parent. Sans
           lui, les amas resteraient figés sur leur état de départ
           pendant qu'on approche. */
        derniereVue.current({ lat: c.lat, lon: c.lng, zoom: m.getZoom() });
      });

      carte.current.on("error", (e) => {
        /* On dit ce qui ne va pas. Une carte grise et muette envoie
           chercher la panne pendant une heure. Mais on le dit en
           français : « bad response code: 503 » n'apprend rien à
           personne. */
        setErreur(enClair(e?.error?.message));
      });
    } catch (e) {
      /* MapLibre a besoin de WebGL. Sur un téléphone trop ancien, le
         constructeur lève tout de suite, et il faut le dire plutôt
         que de laisser un rectangle vide. C'est le seul cas où l'on
         règle l'état depuis l'effet, faute de pouvoir savoir avant
         d'essayer — le reste des pannes arrive par `on("error")`,
         qui est déjà asynchrone. */
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setErreur(enClair(e?.message, "La carte n'a pas pu démarrer sur cet appareil."));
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
    derniereVue.current = onVue;
    const m = carte.current;
    if (!m || !pret.current) return;
    const src = m.getSource(SOURCE_PTS);
    if (src) src.setData(versGeoJSON(points));
  }, [points, onChoisir, onVue]);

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
    <div style={{ position: "relative", height: hauteur }}>
      <div ref={boite} style={{ height: "100%", borderRadius: R.petit, overflow: "hidden" }} />
      {viseur && (
        /* La croix est DESSINÉE PAR-DESSUS, pas posée sur la carte :
           un marqueur de carte se déplacerait avec elle, alors que le
           viseur doit rester immobile pendant qu'on vise.

           `pointerEvents: none` est indispensable — sans lui, la croix
           avalerait le geste et la carte deviendrait impossible à
           déplacer, c'est-à-dire exactement le contraire du but. */
        <div aria-hidden="true" style={{ position: "absolute", inset: 0,
          pointerEvents: "none", display: "flex", alignItems: "center",
          justifyContent: "center" }}>
          <div style={{ width: 30, height: 30, borderRadius: R.pastille,
            border: `3px solid ${C.green}`, background: "transparent",
            boxShadow: `0 0 0 2px ${C.surface}, 0 2px 8px rgba(0,0,0,0.35)` }} />
          {/* Le point central : sans lui, on vise le milieu d'un cercle
              vide et on ne sait pas exactement où tombera la boutique. */}
          <div style={{ position: "absolute", width: 5, height: 5,
            borderRadius: R.pastille, background: C.green }} />
        </div>
      )}
    </div>
  );
}
