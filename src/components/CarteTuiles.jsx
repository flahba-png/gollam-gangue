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
import { Map as CarteGL, Marker, NavigationControl, addProtocol } from "maplibre-gl";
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

/* La pastille d'une boutique : la même que dans la liste, pour qu'on
   reconnaisse sur la carte ce qu'on vient de lire en dessous. */
const pastille = (texte, couleur, taille = 34) => {
  const el = document.createElement("button");
  el.type = "button";
  el.textContent = texte;
  el.setAttribute("aria-label", texte);
  Object.assign(el.style, {
    width: `${taille}px`, height: `${taille}px`, borderRadius: "999px",
    background: C.surface, color: couleur,
    border: `2px solid ${couleur}`,
    boxShadow: "0 2px 6px rgba(0,0,0,0.25)",
    fontSize: `${Math.max(11, Math.round(taille * 0.42))}px`,
    fontWeight: "800", cursor: "pointer", fontFamily: "inherit",
    display: "flex", alignItems: "center", justifyContent: "center",
    padding: "0", lineHeight: "1",
  });
  return el;
};

export default function CarteTuiles({
  points = [], centre = null, zoom = 5, sombre = false,
  onChoisir = null, hauteur = 320,
}) {
  const boite = useRef(null);
  const carte = useRef(null);
  const marqueurs = useRef([]);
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
     marqueurs sont remplacés, plus bas. */
  useEffect(() => {
    if (!boite.current || carte.current || !configuree) return;
    inscrireProtocole();
    try {
      carte.current = new CarteGL({
        container: boite.current,
        style: styleGollam({ sombre }),
        center: centre ? [centre.lon, centre.lat] : [-5, 8],
        zoom,
        /* Le pivot et l'inclinaison n'apportent rien pour retrouver
           une boutique, et ils se déclenchent tout seuls à deux
           doigts — on croit zoomer, la carte part de travers. */
        pitchWithRotate: false, dragRotate: false, touchZoomRotate: true,
        attributionControl: { compact: true },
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
      carte.current.on("load", () => { carte.current?.resize(); });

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
      marqueurs.current.forEach((m) => m.remove());
      marqueurs.current = [];
      if (carte.current) { carte.current.remove(); carte.current = null; }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [configuree]);

  /* ─── LES MARQUEURS ─── */
  useEffect(() => {
    const m = carte.current;
    if (!m) return;
    marqueurs.current.forEach((x) => x.remove());
    marqueurs.current = points.filter((p) => p && p.lat != null && p.lon != null).map((p) => {
      const el = pastille(p.texte || "?", p.couleur || C.green, p.taille || 34);
      if (onChoisir) el.addEventListener("click", (ev) => { ev.stopPropagation(); onChoisir(p); });
      return new Marker({ element: el }).setLngLat([p.lon, p.lat]).addTo(m);
    });
  }, [points, onChoisir]);

  /* ─── LA VUE SUIT CE QU'ON LUI DEMANDE ───
     `flyTo` plutôt qu'un saut : voir la carte se déplacer dit d'où
     l'on vient. Un saut sec laisse à se demander si c'est encore la
     même carte. */
  useEffect(() => {
    if (!carte.current || !centre) return;
    carte.current.flyTo({ center: [centre.lon, centre.lat], zoom, duration: 900 });
  }, [centre, zoom]);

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
