/* QUI UTILISE GOLLAM, ET OÙ.

   Demandé par le patron le 27 décembre 2026, avec 21 clients en
   gratuit : « une carte où se trouvent les utilisateurs ».

   L'écran Admin ne lisait jusqu'ici que `abonnements` : il montrait
   qui paie quoi, jamais qui se sert de l'application. Un commerçant
   inscrit sans abonnement n'y apparaissait pas du tout.

   CE QUE CE PANNEAU NE MONTRE PAS, ET C'EST LE POINT : aucun montant,
   aucun nom de client, aucun article. Les fonctions qui l'alimentent
   (migrations 69 et 70) ne les rendent pas. Ces 21 commerçants n'ont
   pas confié leur livre de comptes — ils ont accepté d'essayer un
   outil.

   TROISIÈME PASSE, le 27 décembre 2026. Verdict du patron sur la
   version précédente : « c'est moche ». Il avait raison, et la cause
   n'était pas le goût :

   · DES CADRES DANS DES CADRES. Une carte blanche, dedans la carte à
     bordure des compteurs, dedans des lignes à bordure. Trois niveaux
     de gris emboîtés, alors que `BandeCompteurs` est dessinée pour
     poser SUR le fond de page, pas dans une autre carte. Ce panneau
     n'est donc plus un bloc unique : c'est une suite de cartes, comme
     tous les autres écrans de l'application.
   · SIX ARRONDIS DIFFÉRENTS (7, 8, 9, 10, 16) sur le même écran, tous
     inventés ici. `theme.js` en publie une échelle — `R` — et toute
     l'application s'en sert. Plus une seule valeur en dur.
   · QUATRE BOUTONS DE QUATRE COULEURS sur une même ligne. Une couleur
     doit vouloir dire quelque chose ; quand tout est coloré, plus rien
     n'est signalé. Un seul bouton plein (celui qu'on va toucher), les
     autres discrets.
   · AUCUNE HIÉRARCHIE. Tout était écrit en 11, 12 ou 13 px. L'œil ne
     savait pas par où commencer.

   Ce qui est montré n'a pas bougé d'un chiffre. C'est la peau qui
   change. */
import { useState, useMemo, useCallback, useRef, lazy, Suspense } from "react";
import { morceau } from "../morceau";
import { C, styleCarte as carte, DEGRADE, R, TAILLES, ESP, OMBRE,
         themeActuel, appeler, envoyerWhatsApp } from "../theme";
import { BandeCompteurs } from "./Compteurs";
import { ETATS, CATEGORIES, preparerBoutiques, resumeParc, grouperParVille,
         filtrerRecherche, CADRE_AFRIQUE } from "../adminCarte";
import { positionDe, resumePrecision, LIBELLE_SOURCE, obtenirPosition,
         SOURCES } from "../position";
import { grouperEnAmas } from "../amas";
import { etalerVille } from "../etaler";

/* ─── LA CARTE ARRIVE À PART, ET SEULEMENT SI ON L'OUVRE ───

   MapLibre et son fond de carte pèsent près d'un mégaoctet. Cet écran
   n'est visible que par l'administrateur ; les 21 commerçants n'ont
   aucune raison de le télécharger pour s'en servir à la caisse.

   `lazy` garantit que ce poids part dans un fichier séparé, demandé
   au moment où l'on déplie la carte et pas avant. C'est la moitié du
   garde-fou ; l'autre moitié est dans `vite.config.js`, qui tient ce
   morceau hors du téléchargement hors-ligne. */
const CarteTuiles = lazy(morceau(() => import("./CarteTuiles"), "CarteTuiles"));

/* Un rectangle de la bonne hauteur pendant que le fichier arrive.
   Sans lui, la page saute au moment où la carte apparaît. */
const HAUTEUR_CARTE = 340;

/* LE ZOOM N'EST PLUS LE MÊME NOMBRE.

   L'ancienne carte avait son échelle à elle : 1 pour le continent,
   400 au plus serré, et c'était un facteur d'agrandissement. MapLibre
   compte autrement — de 0 à 22, et chaque cran DOUBLE la taille.
   Reprendre l'ancienne valeur (60) donnerait un zoom impossible, que
   MapLibre ramènerait silencieusement à sa butée.

   11 cadre une ville entière avec ses quartiers. Plus serré
   mentirait : on ne connaît la boutique qu'à la ville près tant que
   sa position n'a pas été marquée. */
const ZOOM_VILLE = 11;

const COULEUR_ETAT = {
  actif: C.positif, ralenti: C.yellow, decroche: C.red, jamais: C.muted,
};

/* Les teintes de la mer et de la terre ne sont plus ici : c'est le
   fond de carte OpenStreetMap qui les porte, dans `carteStyle.js`. */

/* LE MESSAGE N'EST PAS LE MÊME SELON QUI LE REÇOIT.

   Écrit ici une fois plutôt que tapé à chaque appel : un patron pressé
   écrirait « pourquoi tu n'utilises plus ? », qui met les gens sur la
   défensive. Celui-ci demande ce qui bloque.

   ET SURTOUT, deux versions. Vu à l'écran le 27 décembre 2026 : un
   commerçant inscrit depuis deux jours aurait reçu « je vois que tu
   n'as pas utilisé l'application ces derniers temps » — un reproche,
   pour quelqu'un qui vient à peine d'arriver. On ne relance pas un
   nouveau, on l'accueille. */
const motDeRelance = (b) => {
  const nom = b?.nom || "";
  if (b?.nouveau) {
    return `Bonjour ${nom}, c'est Amadou de Gollam. Bienvenue ! Je voulais juste `
      + `savoir si tu as pu commencer, et si tu as besoin d'un coup de main pour `
      + `démarrer. N'hésite pas.`;
  }
  return `Bonjour ${nom}, c'est Amadou de Gollam. Je vois que tu n'as pas utilisé `
    + `l'application ces derniers temps. Est-ce qu'il y a quelque chose qui te bloque `
    + `ou qui ne marche pas ? Dis-moi, je peux t'aider.`;
};

/* La première lettre, pour la pastille de gauche. Une boutique dont le
   nom commence par un chiffre ou un emoji garde son caractère plutôt
   que d'afficher un carré vide. */
const initiale = (nom) => (String(nom || "?").trim()[0] || "?").toUpperCase();

/* ─── LES TROIS GABARITS DE BOUTON ───

   UN SEUL bouton plein par ligne : celui qu'on va toucher. Les autres
   s'effacent. Avant, quatre boutons de quatre couleurs se disputaient
   l'œil sur la même ligne et aucun ne ressortait.

   44 px de haut, pas 30. C'est la taille minimale d'une cible au doigt ;
   en dessous, on vise à côté — et cet écran sert debout, dehors, une
   main sur le guidon. */
const BOUTON_BASE = {
  fontSize: TAILLES.texte, fontWeight: 600, borderRadius: R.bouton,
  cursor: "pointer", whiteSpace: "nowrap", minHeight: 40,
  padding: "9px 14px", lineHeight: 1.2,
  /* `fontFamily`, PAS le raccourci `font`. `font` repose aussi
     `font-weight`, et React avertit — à juste titre — qu'un raccourci
     et une propriété détaillée posés ensemble se disputent la valeur
     au re-rendu. Le gras des boutons actifs sautait donc par
     intermittence. */
  fontFamily: "inherit",
};
const boutonPlein = (couleur) => ({
  ...BOUTON_BASE, fontSize: TAILLES.texte, fontWeight: 700,
  background: couleur, color: "#FFFFFF", border: `1px solid ${couleur}`,
});
const boutonDiscret = () => ({
  ...BOUTON_BASE, fontSize: TAILLES.texte,
  background: "transparent", color: C.text, border: `1px solid ${C.border}`,
});
/* Sans cadre du tout : pour ce qui n'est pas une action, juste un
   réglage (rafraîchir, revenir à toutes les villes). */
const boutonFantome = (couleur) => ({
  ...BOUTON_BASE, fontSize: TAILLES.petit, fontWeight: 600, minHeight: 34,
  padding: "6px 10px", background: "transparent", color: couleur, border: "none",
});

export default function AdminBoutiques({ lignes = [], erreur = "", onRafraichir = null,
  onMarquer = null, onRetirer = null }) {
  const [filtre, setFiltre] = useState("tous");
  const [villeVue, setVilleVue] = useState(null);
  const [recherche, setRecherche] = useState("");
  /* La carte se replie : sur un téléphone, elle poussait la liste hors
     de l'écran. Elle s'ouvre quand on la demande. */
  const [carteOuverte, setCarteOuverte] = useState(false);
  /* CE QU'ON REGARDE, EN UN SEUL MOT.

     Avant, il fallait tenir un zoom et un centre à la main, plus tout
     le code qui les déplaçait au doigt. MapLibre fait tout ça
     lui-même : pincer, tirer, zoomer. Il ne reste donc à décider que
     le cadrage de DÉPART, et il n'y en a que trois.

     Dès qu'on touche la carte, MapLibre prend la main et ce réglage
     ne bouge plus — on ne se bat pas avec le doigt de l'utilisateur. */
  const [vue, setVue] = useState("boutiques");
  const [centreVille, setCentreVille] = useState(null);

  /* ─── MARQUER UNE POSITION ───
     `marquage` est la boutique dont on a ouvert le choix ; `visee`
     celle qu'on est en train de placer à la main sur la carte. Deux
     états séparés parce qu'ils ne vivent pas au même endroit de
     l'écran : l'un dans la ligne de la liste, l'autre sur la carte. */
  const [marquage, setMarquage] = useState(null);
  const [visee, setVisee] = useState(null);
  const [viseePos, setViseePos] = useState(null);
  /* CE QUE LA CARTE REGARDE EN CE MOMENT. Le zoom décide du
     regroupement des pastilles : sans le suivre, les amas resteraient
     figés sur leur état de départ pendant qu'on approche. */
  const [zoomVu, setZoomVu] = useState(4);
  /* OÙ L'ON DEMANDE À LA CARTE D'ALLER, qui n'est pas où elle est.
     `zoomVu` est constaté, `zoomCible` est voulu — les confondre
     ferait qu'ouvrir un amas ne déplacerait rien du tout. */
  const [zoomCible, setZoomCible] = useState(ZOOM_VILLE);
  const [occupe, setOccupe] = useState(false);
  const [messagePos, setMessagePos] = useState("");
  /* Pour amener la carte sous les yeux au moment où l'on passe en
     visée. Sans ça, on appuie sur « La placer sur la carte » depuis le
     bas de la liste et il ne se passe apparemment RIEN : la carte est
     un écran plus haut, et c'est elle qui a changé. */
  const blocCarte = useRef(null);

  const boutiques = useMemo(() => preparerBoutiques(lignes), [lignes]);
  const resume = useMemo(() => resumeParc(boutiques), [boutiques]);
  /* ─── DEUX SORTES DE POINTS ───

     Une boutique dont la position a été relevée se pose À SA PLACE, et
     non plus sur le centre de sa ville. C'est tout l'objet du
     marquage : tant qu'il n'a pas eu lieu, « à Bouaké » veut dire
     quelque part dans une ville de plusieurs centaines de milliers
     d'habitants.

     Les autres restent groupées par ville, comme avant. Les deux
     sortes cohabitent sur la même carte, et le regroupement
     automatique s'occupe de celles qui se chevauchent. */
  const villes = useMemo(
    () => grouperParVille(boutiques.filter((b) => !positionDe(b))), [boutiques]);
  const exactes = useMemo(() => boutiques
    .map((b) => ({ b, p: positionDe(b) }))
    .filter((x) => x.p), [boutiques]);
  /* Une ville hors répertoire n'a pas de coordonnées : elle reste
     dans la liste, mais elle ne peut pas se poser sur une carte. */
  const situees = useMemo(() => villes.filter((v) => v.coord), [villes]);

  const cadreAfrique = useMemo(() => [
    [CADRE_AFRIQUE.lonMin, CADRE_AFRIQUE.latMin],
    [CADRE_AFRIQUE.lonMax, CADRE_AFRIQUE.latMax],
  ], []);

  /* LE CADRE LE PLUS SERRÉ QUI CONTIENNE TOUTES LES BOUTIQUES.
     Calculé, jamais écrit à la main : il suit les clients où qu'ils
     soient. Le demi-degré de marge sert au cas limite d'UNE SEULE
     ville — sans lui le cadre serait un point sans largeur, que
     MapLibre ne sait pas cadrer. */
  const cadreBoutiques = useMemo(() => {
    const tout = [...situees.map((v) => ({ lat: v.coord[0], lon: v.coord[1] })),
                  ...exactes.map((x) => ({ lat: x.p.lat, lon: x.p.lon }))];
    if (tout.length === 0) return cadreAfrique;
    const lons = tout.map((c) => c.lon);
    const lats = tout.map((c) => c.lat);
    const m = 0.5;
    return [[Math.min(...lons) - m, Math.min(...lats) - m],
            [Math.max(...lons) + m, Math.max(...lats) + m]];
  }, [situees, exactes, cadreAfrique]);

  const cadre = vue === "afrique" ? cadreAfrique
    : vue === "boutiques" ? cadreBoutiques : null;

  /* Les pastilles posées sur la carte : une par ville, le nombre de
     boutiques écrit dedans, verte si au moins une est active. La même
     lecture que dans la liste en dessous. */
  /* Un seul passage pour les deux usages : le viseur veut le centre,
     le regroupement veut le zoom. */
  const suivreLaVue = useCallback((v) => {
    setViseePos({ lat: v.lat, lon: v.lon });
    setZoomVu(v.zoom);
  }, []);

  const pointsBruts = useMemo(() => [
    ...exactes.map(({ b, p }) => ({
      cle: `b:${b.boutique_id}`,
      ville: b.ville,
      /* Son propre nom, pas celui de sa ville : on sait où elle est. */
      etiquette: b.nom,
      texte: "1",
      lat: p.lat, lon: p.lon,
      couleur: b.etat === "actif" ? C.positif : C.muted,
      vif: b.etat === "actif",
      taille: 32,
    })),
    /* UNE BOUTIQUE DONT ON NE CONNAÎT QUE LA VILLE A QUAND MÊME SON
       POINT ET SON NOM — demandé le 28 décembre 2026.

       Avant, ces boutiques étaient réunies en une pastille portant
       leur nombre : « Bouaké 14 ». On ne pouvait pas en désigner une.
       L'éventail leur donne à chacune une place autour du centre-ville,
       à 400 m — une VRAIE distance, pas un écart à l'écran. Vu du pays
       ces 400 m font moins d'un pixel, donc elles restent groupées et
       la carte ne prétend rien ; on approche sur la ville et elles
       s'ouvrent, chacune avec son nom.

       Toutes marquées `approx` : la carte les dessine en rond creux.
       Voir etaler.js, où le calcul est prouvé à part. */
    ...situees.flatMap((v) => etalerVille(v, {
      nommer: (b) => b.nom,
      couleurDe: (b) => (b.etat === "actif" ? C.positif : C.muted),
    })),
  ], [situees, exactes]);

  /* ─── LE REGROUPEMENT, ET SES NOMS ───

     Demandé par le patron le 27 décembre 2026 : « je ne vois pas les
     noms sur la carte ». Il avait raison, et c'était ma faute : je
     laissais MapLibre regrouper, et MapLibre ne sait pas nommer un
     amas — seulement le compter. Au cadrage d'ouverture presque tout
     est regroupé, donc la carte ne portait presque aucun nom.

     Le calcul est maintenant dans `amas.js`, prouvé à part, et chaque
     pastille porte son étiquette : « Bouaké » quand elle est seule,
     « Bouaké + 3 » quand elle en réunit d'autres. */
  const points = useMemo(
    () => grouperEnAmas(pointsBruts, zoomVu), [pointsBruts, zoomVu]);

  /* DESCENDRE SUR LA VILLE D'UN CLIENT. La demande du patron, mot
     pour mot. Toucher une pastille fait deux choses d'un coup : la
     liste ne garde que cette ville, et la carte y descend. Toucher à
     nouveau remonte au cadrage de départ — sinon on se retrouve serré
     sur un village sans savoir comment revenir.

     `useCallback` n'est pas une coquetterie : cette fonction est
     posée sur chaque pastille. Refabriquée à chaque rendu, elle
     ferait détruire et reconstruire tous les marqueurs en boucle. */
  const allerSurLaVille = useCallback((p) => {
    /* UN AMAS NE FILTRE RIEN, IL S'OUVRE. Garder « Bouaké + 3 » comme
       filtre de liste n'aurait aucun sens : on ne saurait pas quelles
       villes on garde. On approche, l'amas se sépare, et c'est la
       pastille suivante qui filtre. */
    const seul = p.membres ? p.membres.length === 1 : true;
    if (!seul) {
      setCentreVille({ lat: p.lat, lon: p.lon });
      setVue("ville");
      /* Deux crans : un seul laisse souvent l'amas entier, et on
         toucherait deux fois pour voir la même chose. Plafonné, parce
         qu'ouvrir un amas ne doit jamais descendre plus bas que le
         niveau où l'on montre une ville — on ne sait pas où est la
         boutique tant que sa position n'a pas été marquée. */
      setZoomCible((z) => Math.min(ZOOM_VILLE + 3, Math.max(z, zoomVu) + 2));
      return;
    }
    const ville = p.membres ? p.membres[0].ville : p.ville;
    setVilleVue((actuelle) => {
      if (actuelle === ville) { setVue("boutiques"); setCentreVille(null); return null; }
      setFiltre("tous");
      setVue("ville");
      setCentreVille({ lat: p.lat, lon: p.lon });
      setZoomCible(ZOOM_VILLE);
      return ville;
    });
  }, [zoomVu]);

  /* ─── LES DEUX FAÇONS DE MARQUER ───

     « Je suis devant » demande sa position au téléphone. C'est le cas
     courant : on est dans la boutique, on relève, on repart.

     « La placer sur la carte » sert pour une boutique où l'on n'est
     pas — on vise sous la croix et on valide. Jamais en touchant la
     carte du doigt : le doigt masque le point qu'on vise et porte à
     plusieurs dizaines de mètres près. */
  const marquerIci = async (b) => {
    if (!onMarquer) return;
    setOccupe(true); setMessagePos("");
    try {
      const pos = await obtenirPosition(navigator?.geolocation);
      const erreurRpc = await onMarquer(b.boutique_id,
        { lat: pos.lat, lon: pos.lon, source: SOURCES.gps, precision: pos.precision });
      if (erreurRpc) { setMessagePos(erreurRpc); return; }
      setMarquage(null);
    } catch (e) {
      /* Le message vient déjà traduit de `position.js` : refus,
         appareil sans GPS, recherche trop longue. Chacun dit quoi
         faire ensuite. */
      setMessagePos(e?.message || "La position n'a pas pu être lue.");
    } finally { setOccupe(false); }
  };

  const ouvrirLaVisee = (b) => {
    setMessagePos("");
    setMarquage(null);
    setVisee(b);
    /* La carte s'ouvre et descend sur sa ville : viser depuis le
       continent entier demanderait dix gestes avant d'approcher. */
    setCarteOuverte(true);
    const v = villes.find((x) => x.boutiques.some((o) => o.boutique_id === b.boutique_id));
    const dep = positionDe(b) || (v && v.coord ? { lat: v.coord[0], lon: v.coord[1] } : null);
    if (dep) { setVue("ville"); setCentreVille({ lat: dep.lat, lon: dep.lon }); }
    setViseePos(dep ? { lat: dep.lat, lon: dep.lon } : null);
    /* Le temps d'un rendu : la carte vient peut-être d'être dépliée,
       et on ne peut pas faire défiler vers un bloc qui n'existe pas
       encore. */
    setTimeout(() => blocCarte.current?.scrollIntoView(
      { behavior: "smooth", block: "start" }), 80);
  };

  const validerLaVisee = async () => {
    if (!onMarquer || !visee || !viseePos) return;
    setOccupe(true); setMessagePos("");
    const erreurRpc = await onMarquer(visee.boutique_id,
      { lat: viseePos.lat, lon: viseePos.lon, source: SOURCES.main, precision: null });
    setOccupe(false);
    if (erreurRpc) { setMessagePos(erreurRpc); return; }
    setVisee(null); setViseePos(null); setCentreVille(null); setVue("boutiques");
  };

  const effacerLaPosition = async (b) => {
    if (!onRetirer) return;
    setOccupe(true); setMessagePos("");
    const erreurRpc = await onRetirer(b.boutique_id);
    setOccupe(false);
    if (erreurRpc) { setMessagePos(erreurRpc); return; }
    setMarquage(null);
  };

  const cadrerBoutiques = () => { setVue("boutiques"); setCentreVille(null); };
  const voirLAfrique = () => { setVue("afrique"); setCentreVille(null); };

  const liste = useMemo(() => {
    let r = boutiques;
    if (filtre !== "tous") r = r.filter((b) => b.categorie === filtre);
    if (villeVue) r = r.filter((b) => b.ville === villeVue);
    r = filtrerRecherche(r, recherche);
    /* Les décrochés d'abord : ce sont eux qu'il faut rappeler. À état
       égal, le plus silencieux en tête. */
    const rang = { decroche: 0, ralenti: 1, jamais: 2, actif: 3 };
    return [...r].sort((a, b) =>
      (rang[a.etat] - rang[b.etat]) || ((b.jours ?? -1) - (a.jours ?? -1)));
  }, [boutiques, filtre, villeVue, recherche]);

  const basculer = (cle) => { setFiltre(filtre === cle ? "tous" : cle); setVilleVue(null); };

  if (erreur) {
    return (
      <div style={{ ...carte(), padding: ESP.lg, marginBottom: ESP.md }}>
        <div style={{ fontSize: TAILLES.petit, color: C.muted, fontWeight: 700,
          letterSpacing: 0.5, marginBottom: ESP.sm }}>
          MES UTILISATEURS
        </div>
        {/* On dit pourquoi c'est vide. « Aucun utilisateur » serait un
            mensonge quand c'est la migration qui manque. */}
        <div style={{ fontSize: TAILLES.texte, color: C.red }}>{erreur}</div>
      </div>
    );
  }

  return (
    /* PLUS DE CARTE ENVELOPPANTE. Le panneau est une suite de blocs
       posés sur le fond de page, exactement comme les autres écrans —
       c'est ce qui enlève l'effet « cadre dans un cadre » et laisse les
       compteurs partagés respirer. */
    <div style={{ display: "flex", flexDirection: "column", gap: ESP.md, marginBottom: ESP.md }}>

      {/* ─── L'EN-TÊTE ───
          Le dégradé de la marque, comme tous les en-têtes de
          l'application. Le nombre d'abord et en grand : c'est la seule
          chose qu'on vient chercher quand on ouvre l'onglet. */}
      <div style={{ background: DEGRADE, borderRadius: R.carte, boxShadow: OMBRE.header,
        padding: `${ESP.lg}px ${ESP.lg}px ${ESP.md}px`, color: "#FFFFFF" }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between" }}>
          <div>
            <div style={{ fontSize: TAILLES.petit, fontWeight: 700, letterSpacing: 1,
              opacity: 0.75 }}>
              MES UTILISATEURS
            </div>
            <div style={{ fontSize: TAILLES.hero, fontWeight: 800, lineHeight: 1.05,
              marginTop: ESP.xs }}>
              {resume.total}
            </div>
            <div style={{ fontSize: TAILLES.texte, opacity: 0.85, marginTop: 2 }}>
              {resume.villes > 0
                ? `${resume.situees} située(s) dans ${resume.villes} ville(s)`
                : "aucune ville reconnue"}
            </div>
          </div>
          {onRafraichir && (
            <button type="button" onClick={onRafraichir}
              style={{ ...boutonFantome("#FFFFFF"), opacity: 0.85 }}>
              Rafraîchir
            </button>
          )}
        </div>
      </div>

      {/* QUATRE TUILES DONT LA SOMME FAIT LE TOTAL.

          Deux erreurs corrigées le même jour. Cinq tuiles tombaient en
          2+2+1, la dernière orpheline — et surtout, en les ramenant à
          quatre, 7 + 3 + 2 faisait 12 sur 14 : deux boutiques n'étaient
          comptées nulle part. Un tableau dont les chiffres ne
          s'additionnent pas ne mérite aucune confiance.

          Elles posent maintenant sur le fond de page, dans leur propre
          carte — c'est ainsi qu'elles sont dessinées, et c'est ainsi
          qu'elles apparaissent sur les six autres écrans. */}
      <BandeCompteurs largeurMin={122} tuiles={[
        { libelle: CATEGORIES.actif.label, valeur: resume.cat.actif, couleur: C.positif,
          onClick: () => basculer("actif"), actif: filtre === "actif" },
        { libelle: CATEGORIES.ralenti.label, valeur: resume.cat.ralenti, couleur: C.yellow,
          onClick: () => basculer("ralenti"), actif: filtre === "ralenti" },
        { libelle: CATEGORIES.rappeler.label, valeur: resume.cat.rappeler, couleur: C.red,
          onClick: () => basculer("rappeler"), actif: filtre === "rappeler" },
        { libelle: CATEGORIES.nouveau.label, valeur: resume.cat.nouveau, couleur: C.muted,
          onClick: () => basculer("nouveau"), actif: filtre === "nouveau" },
      ]} />

      {/* ─── LA CARTE, REPLIÉE PAR DÉFAUT ─── */}
      {/* ─── LA CARTE, REPLIÉE PAR DÉFAUT ───

          Elle reste repliée : sur un téléphone, ouverte, elle poussait
          la liste hors de l'écran. Et tant qu'elle est repliée, le
          fichier de MapLibre n'est même pas demandé. */}
      {points.length > 0 && (
        <div ref={blocCarte} style={{ ...carte(), padding: ESP.md, scrollMarginTop: ESP.md }}>
          {/* Une ligne qu'on touche, pas un bouton à bordure qui
              ressemblait à un champ de saisie vide. */}
          <button type="button" onClick={() => setCarteOuverte(!carteOuverte)}
            aria-expanded={carteOuverte}
            style={{ ...BOUTON_BASE, width: "100%", background: "transparent",
              border: "none", padding: 0, minHeight: 36, textAlign: "left",
              display: "flex", alignItems: "center", justifyContent: "space-between",
              color: C.text }}>
            <span style={{ fontSize: TAILLES.moyen, fontWeight: 700 }}>Carte</span>
            <span style={{ fontSize: TAILLES.texte, color: C.muted, fontWeight: 400 }}>
              {resume.nonSituees > 0 ? `${resume.nonSituees} non située(s) · ` : ""}
              {carteOuverte ? "masquer ▾" : "voir ▸"}
            </span>
          </button>

          {carteOuverte && (<>
            {/* LES DEUX CADRAGES DE DÉPART, en interrupteur à glissière :
                on voit d'un coup lequel est actif. Ce ne sont plus deux
                vues séparées — juste deux points de départ du même
                mouvement, puisque la carte se déplace librement. */}
            <div style={{ display: "flex", gap: 2, marginTop: ESP.md, padding: 3,
              background: C.surface2, borderRadius: R.pastille }}>
              {[["Mes boutiques", cadrerBoutiques, vue === "boutiques"],
                ["Toute l'Afrique", voirLAfrique, vue === "afrique"]].map(([nom, aller, actif]) => (
                <button key={nom} type="button" onClick={aller} aria-pressed={actif}
                  style={{ ...BOUTON_BASE, flex: 1, minHeight: 36, padding: "7px 10px",
                    borderRadius: R.pastille, border: "none",
                    background: actif ? C.surface : "transparent",
                    boxShadow: actif ? OMBRE.douce : "none",
                    color: actif ? C.green : C.muted,
                    fontWeight: actif ? 700 : 500 }}>
                  {nom}
                </button>
              ))}
            </div>

            {/* ─── LA BARRE DE VISÉE ───
                Posée AU-DESSUS de la carte : on doit savoir ce qu'on
                est en train de faire avant de regarder la carte, pas
                après. Et elle nomme la boutique — on en marque
                plusieurs à la suite, et se tromper de ligne est vite
                arrivé. */}
            {visee && (
              <div style={{ marginTop: ESP.md, padding: ESP.md, borderRadius: R.petit,
                background: C.green + "14", border: `1px solid ${C.green}55` }}>
                <div style={{ fontSize: TAILLES.texte, color: C.text, lineHeight: 1.45 }}>
                  Déplace la carte pour mettre la croix sur <strong>{visee.nom}</strong>,
                  puis valide.
                </div>
                <div style={{ display: "flex", gap: ESP.sm, marginTop: ESP.sm, flexWrap: "wrap" }}>
                  <button type="button" onClick={validerLaVisee}
                    disabled={occupe || !viseePos}
                    style={{ ...boutonPlein(C.green), flex: "1 1 140px",
                      opacity: occupe || !viseePos ? 0.5 : 1 }}>
                    {occupe ? "Enregistrement…" : "Valider ici"}
                  </button>
                  <button type="button" disabled={occupe}
                    onClick={() => { setVisee(null); setViseePos(null); setMessagePos(""); }}
                    style={{ ...boutonDiscret(), flex: "0 1 auto" }}>
                    Annuler
                  </button>
                </div>
                {messagePos && (
                  <div style={{ fontSize: TAILLES.petit, color: C.red, marginTop: ESP.sm,
                    lineHeight: 1.45 }}>
                    {messagePos}
                  </div>
                )}
              </div>
            )}

            {/* LA VRAIE CARTE.

                Tout ce qui suivait ici — la projection, les frontières
                dessinées une par une, le placement des étiquettes, le
                suivi des doigts, les boutons de zoom — a disparu.
                MapLibre pince, tire et zoome lui-même, et le fond vient
                d'OpenStreetMap : des rues et des quartiers, là où il
                n'y avait que des contours de pays.

                Le rectangle d'attente a EXACTEMENT la hauteur de la
                carte : sans lui, la page sauterait au moment où le
                fichier arrive. */}
            <div style={{ marginTop: ESP.md }}>
              <Suspense fallback={
                <div style={{ height: HAUTEUR_CARTE, borderRadius: R.petit,
                  background: C.surface2, display: "flex", alignItems: "center",
                  justifyContent: "center", fontSize: TAILLES.texte, color: C.muted }}>
                  Chargement de la carte…
                </div>
              }>
                <CarteTuiles points={points} cadre={cadre} centre={centreVille}
                  zoom={zoomCible} hauteur={HAUTEUR_CARTE}
                  onChoisir={visee ? null : allerSurLaVille}
                  viseur={Boolean(visee)} onVue={suivreLaVue}
                  sombre={themeActuel() === "sombre"} />
              </Suspense>
            </div>

            {/* UNE LÉGENDE, parce qu'une couleur qu'il faut deviner ne
                dit rien. Deux repères et une phrase.

                Le troisième repère d'avant — « pays où tu es » — est
                parti avec les pays teintés : le fond de carte montre
                maintenant les vrais pays, et les colorier par-dessus
                ne ferait que salir une carte déjà lisible. */}
            <div style={{ display: "flex", gap: ESP.md, flexWrap: "wrap", marginTop: ESP.sm,
              fontSize: TAILLES.petit, color: C.muted, alignItems: "center" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <span style={{ width: 11, height: 11, borderRadius: R.pastille,
                  border: `2px solid ${C.positif}`, background: C.surface }} />
                ville active
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <span style={{ width: 11, height: 11, borderRadius: R.pastille,
                  border: `2px solid ${C.muted}`, background: C.surface }} />
                ville sans activité
              </span>
            </div>
            <div style={{ fontSize: TAILLES.petit, color: C.muted, marginTop: ESP.xs,
              lineHeight: 1.45 }}>
              {/* CE QUE LA CARTE NE SAIT PAS, ON LE DIT.

                  La carte descend maintenant jusqu'aux rues, et c'est
                  précisément ce qui rend cette phrase nécessaire :
                  voir la rue d'une ville ne veut PAS dire qu'on voit la
                  boutique. Tant que sa position n'a pas été marquée,
                  la pastille est posée sur le centre de la ville. Sans
                  cette phrase, une carte très précise ferait croire à
                  une précision qu'elle n'a pas. */}
              Touche une pastille pour descendre sur cette ville et n'y voir que ses
              boutiques ; touche-la encore pour revenir. La pastille est posée sur le
              centre de la ville, pas sur la boutique — tant que sa position n'a pas
              été marquée.
              {resume.nonSituees > 0 && ` ${resume.nonSituees} boutique(s) ont une ville hors répertoire : elles restent dans la liste.`}
            </div>
          </>)}
        </div>
      )}

      {/* ─── LA LISTE, AVEC SA RECHERCHE ───
          Recherche et liste dans la MÊME carte : ce sont deux morceaux
          d'une seule chose. Séparées, elles faisaient deux blocs gris
          de plus. */}
      <div style={{ ...carte(), padding: ESP.md, overflow: "hidden" }}>
        <input type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)}
          placeholder="Chercher un nom ou une ville…" aria-label="Chercher un nom ou une ville"
          style={{ width: "100%", boxSizing: "border-box", padding: "11px 13px",
            fontSize: TAILLES.moyen, borderRadius: R.champ, border: `1px solid ${C.border}`,
            background: C.surface2, color: C.text, minHeight: 44, outline: "none" }} />

        {villeVue && (
          <button type="button" onClick={() => setVilleVue(null)}
            style={{ ...boutonFantome(C.green), marginTop: ESP.sm, padding: "6px 0" }}>
            ← Toutes les villes (actuellement : {villeVue})
          </button>
        )}

        {liste.length === 0 ? (
          <div style={{ fontSize: TAILLES.texte, color: C.muted, fontStyle: "italic",
            padding: `${ESP.lg}px 0 ${ESP.sm}px`, textAlign: "center" }}>
            {recherche ? `Rien ne correspond à « ${recherche} ».` : "Aucune boutique dans ce filtre."}
          </div>
        ) : (
          /* DES LIGNES, PLUS DES BOÎTES. Chaque boutique était un
             rectangle gris à bordure dans une carte blanche : vingt
             rectangles empilés donnent une grille d'administration, pas
             une liste qu'on lit. Un simple filet les sépare maintenant,
             et la pastille de couleur à gauche porte le signal. */
          <div style={{ marginTop: ESP.sm }}>
            {liste.map((b, i) => {
              const couleur = COULEUR_ETAT[b.etat];
              const etat = b.etat === "jamais" && b.nouveau ? "Nouveau" : ETATS[b.etat].label;
              return (
                <div key={b.boutique_id}
                  style={{ padding: `${ESP.md}px 0`,
                    borderTop: i === 0 ? "none" : `1px solid ${C.border}` }}>
                  <div style={{ display: "flex", alignItems: "center", gap: ESP.md }}>
                    {/* L'initiale dans un disque aux couleurs de son
                        état : on repère une boutique dans la liste par
                        sa forme avant de lire son nom. Le point de 9 px
                        d'avant ne se voyait pas. */}
                    <div aria-hidden="true" style={{ width: 40, height: 40, flexShrink: 0,
                      borderRadius: R.pastille, background: couleur + "1F",
                      border: `1.5px solid ${couleur}66`, color: couleur,
                      display: "flex", alignItems: "center", justifyContent: "center",
                      fontSize: TAILLES.moyen, fontWeight: 800 }}>
                      {initiale(b.nom)}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: TAILLES.moyen, fontWeight: 700, color: C.text,
                        overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {b.nom}
                      </div>
                      <div style={{ fontSize: TAILLES.petit, color: C.muted, marginTop: 2 }}>
                        {b.ville || "ville non renseignée"}
                        {b.equipe > 0 && ` · ${b.equipe} vendeur(s)`}
                        {` · ${b.ops30} op. / 30 j`}
                      </div>
                    </div>
                    <div style={{ textAlign: "right", flexShrink: 0 }}>
                      {/* L'état en pastille pleine plutôt qu'en texte
                          coloré : « Décroché » en rouge sur fond blanc
                          se lisait comme une erreur de l'application. */}
                      <div style={{ display: "inline-block", fontSize: TAILLES.petit,
                        fontWeight: 700, color: couleur, background: couleur + "1A",
                        padding: "3px 9px", borderRadius: R.pastille }}>
                        {/* UN NOUVEAU N'EST PAS UN PERDU. Sous une
                            semaine, ne pas avoir saisi est attendu : le
                            dire en toutes lettres évite un coup de
                            téléphone inutile — et maladroit. */}
                        {etat}
                      </div>
                      <div style={{ fontSize: TAILLES.petit, color: C.muted, marginTop: 3 }}>
                        {b.jours === null ? (b.anciennete || "—")
                          : b.jours === 0 ? "aujourd'hui"
                          : b.jours === 1 ? "hier"
                          : `il y a ${b.jours} j`}
                      </div>
                    </div>
                  </div>

                  {/* ─── OÙ EST CETTE BOUTIQUE ───

                      Tant qu'elle n'est pas marquée, la carte la pose
                      sur le centre de sa ville. Il faut le DIRE : une
                      carte qui descend jusqu'aux rues laisse croire à
                      une précision qu'on n'a pas encore.

                      Une seule ligne discrète, pas un bloc : cette
                      liste sert d'abord à rappeler les clients qui
                      décrochent, et le marquage ne doit pas lui passer
                      devant. */}
                  {onMarquer && (() => {
                    const pos = positionDe(b);
                    const marque = marquage?.boutique_id === b.boutique_id;
                    const enCours = visee?.boutique_id === b.boutique_id;
                    return (
                      <div style={{ marginTop: ESP.sm, paddingLeft: 40 + ESP.md }}>
                        <div style={{ display: "flex", alignItems: "center", gap: ESP.sm,
                          flexWrap: "wrap", fontSize: TAILLES.petit, color: C.muted }}>
                          <span>
                            {pos ? `Située — ${LIBELLE_SOURCE[pos.source]}` : "Position non marquée"}
                            {pos && pos.precision ? ` · ${resumePrecision(pos.precision)}` : ""}
                          </span>
                          {enCours ? (
                            /* SANS CETTE PHRASE, LA LIGNE N'A PLUS DE
                               BOUTON ET ÇA RESSEMBLE À UNE PANNE. Vu à
                               l'écran le 27 décembre 2026 : on passe en
                               visée, on revient sur la liste, et la
                               ligne concernée est la seule à n'avoir
                               aucune commande. C'est justement celle
                               dont il faut parler. */
                            <span style={{ color: C.green, fontWeight: 700 }}>
                              ↑ placement en cours sur la carte
                            </span>
                          ) : (
                            <button type="button" disabled={occupe}
                              onClick={() => { setMessagePos(""); setMarquage(marque ? null : b); }}
                              aria-expanded={marque}
                              style={{ ...boutonFantome(C.green), padding: "2px 6px",
                                minHeight: 26, opacity: occupe ? 0.5 : 1 }}>
                              {marque ? "Fermer" : pos ? "Changer" : "Marquer"}
                            </button>
                          )}
                        </div>

                        {marque && (
                          <div style={{ display: "flex", gap: ESP.sm, marginTop: ESP.sm,
                            flexWrap: "wrap" }}>
                            <button type="button" disabled={occupe}
                              onClick={() => marquerIci(b)}
                              style={{ ...boutonPlein(C.green), flex: "1 1 150px",
                                opacity: occupe ? 0.5 : 1 }}>
                              {occupe ? "Recherche…" : "Je suis devant"}
                            </button>
                            <button type="button" disabled={occupe}
                              onClick={() => ouvrirLaVisee(b)}
                              style={{ ...boutonDiscret(), flex: "1 1 150px",
                                opacity: occupe ? 0.5 : 1 }}>
                              La placer sur la carte
                            </button>
                            {pos && onRetirer && (
                              <button type="button" disabled={occupe}
                                onClick={() => effacerLaPosition(b)}
                                style={{ ...boutonFantome(C.red), flex: "0 1 auto",
                                  opacity: occupe ? 0.5 : 1 }}>
                                Retirer la position
                              </button>
                            )}
                          </div>
                        )}

                        {/* LE MESSAGE SOUS LE BOUTON QUI L'A PRODUIT.
                            En haut de l'écran, on ne saurait pas de
                            quelle boutique il parle. */}
                        {marque && messagePos && (
                          <div style={{ fontSize: TAILLES.petit, color: C.red,
                            marginTop: ESP.sm, lineHeight: 1.45 }}>
                            {messagePos}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* LES BOUTONS, SEULEMENT OÙ ILS SERVENT. Sur une ligne
                      verte, ils n'ont rien à faire : on ne relance pas un
                      client qui travaille. Et un bouton sans numéro
                      derrière ne s'affiche pas plutôt que de ne rien faire
                      quand on le touche.

                      UN SEUL EST PLEIN : WhatsApp, parce que c'est par là
                      que la relance part réellement. Appeler reste
                      disponible, en retrait. */}
                  {b.etat !== "actif" && b.joignable && (
                    <div style={{ display: "flex", gap: ESP.sm, marginTop: ESP.md,
                      flexWrap: "wrap", paddingLeft: 40 + ESP.md }}>
                      {b.tel && (
                        <button type="button" onClick={() => envoyerWhatsApp(b.tel, motDeRelance(b))}
                          style={{ ...boutonPlein(C.positif), flex: "1 1 120px" }}>
                          WhatsApp
                        </button>
                      )}
                      {b.tel && (
                        <button type="button" onClick={() => appeler(b.tel)}
                          style={{ ...boutonDiscret(), flex: "0 1 auto" }}>
                          Appeler
                        </button>
                      )}
                      {/* UN BOUTON, PAS UN LIEN. Le <a> ne suivait pas le
                          gabarit des deux autres : il sortait deux fois
                          plus haut, et les trois boutons d'une même ligne
                          n'avaient pas la même taille. */}
                      {!b.tel && b.mail && (
                        <button type="button" onClick={() => { window.location.href = `mailto:${b.mail}`; }}
                          style={{ ...boutonDiscret(), flex: "1 1 120px" }}>
                          Écrire un e-mail
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
