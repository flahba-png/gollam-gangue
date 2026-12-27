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
import { useState, useMemo, useRef } from "react";
import { C, styleCarte as carte, DEGRADE, R, TAILLES, ESP, OMBRE,
         appeler, envoyerWhatsApp } from "../theme";
import { BandeCompteurs } from "./Compteurs";
import { ETATS, CATEGORIES, preparerBoutiques, resumeParc, grouperParVille,
         projeter, placerEtiquettes, filtrerRecherche, contoursVisibles,
         compterParPays, CADRE_AFRIQUE, cadreZoom, vueBoutiques, rayonVille,
         deplacerCentre, bornerZoom, PAS_ZOOM, ZOOM_MIN, ZOOM_MAX,
         ZOOM_NOMS, ZOOM_VILLE, ZOOM_VIDE } from "../adminCarte";

const COULEUR_ETAT = {
  actif: C.positif, ralenti: C.yellow, decroche: C.red, jamais: C.muted,
};

/* LA MER ET LA TERRE. Sans ces deux teintes, les pays flottaient sur
   le même gris que le fond et la côte ne se lisait pas — or la côte
   est le repère le plus fort d'une carte d'Afrique de l'Ouest.

   Elles ne sont plus en dur : `surface2` est le conteneur neutre de
   l'application et `surface` son blanc de carte. La carte suit donc le
   thème sombre comme le reste, au lieu de rester un rectangle bleu
   pâle allumé au milieu d'un écran noir. */
const MER = C.surface2;
const TERRE = C.surface;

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

export default function AdminBoutiques({ lignes = [], erreur = "", onRafraichir = null }) {
  const [filtre, setFiltre] = useState("tous");
  const [villeVue, setVilleVue] = useState(null);
  const [recherche, setRecherche] = useState("");
  /* La carte se replie : sur un téléphone, elle poussait la liste hors
     de l'écran. Elle s'ouvre quand on la demande. */
  const [carteOuverte, setCarteOuverte] = useState(false);
  /* UN SEUL RÉGLAGE : le zoom, et le point qu'on regarde.

     Avant, deux vues figées — « mes boutiques » et « toute l'Afrique » —
     et rien entre les deux. Ce n'était pas un zoom, c'était un
     interrupteur. Les deux boutons sont restés, mais ce ne sont plus
     que deux valeurs de ce même réglage.

     `null` veut dire « je n'ai rien touché » : la carte se cadre alors
     toute seule sur les boutiques. Dès qu'on zoome ou qu'on tire, ces
     deux états prennent la main. Sans ce `null`, il faudrait choisir un
     zoom de départ avant même de savoir où sont les boutiques. */
  const [zoomLibre, setZoomLibre] = useState(null);
  const [centreLibre, setCentreLibre] = useState(null);

  const boutiques = useMemo(() => preparerBoutiques(lignes), [lignes]);
  const resume = useMemo(() => resumeParc(boutiques), [boutiques]);
  const villes = useMemo(() => grouperParVille(boutiques), [boutiques]);

  const LARGEUR = 330;
  const MARGE = 24;
  const parPays = useMemo(() => compterParPays(boutiques), [boutiques]);

  /* Le cadrage par défaut : le zoom le plus serré qui contienne
     toutes les boutiques situées. Calculé, pas écrit à la main — il
     suit les clients, où qu'ils soient. */
  const vueDefaut = useMemo(() => vueBoutiques(villes, CADRE_AFRIQUE), [villes]);
  const zoom = zoomLibre ?? vueDefaut.k;
  const centre = centreLibre ?? vueDefaut.centre;

  const carteProjetee = useMemo(() => {
    /* LE FOND EST TOUJOURS L'AFRIQUE ENTIÈRE, et c'est la fenêtre
       qu'on déplace dedans. Avant, chaque vue recalculait sa propre
       projection : zoomer changeait de carte au lieu d'approcher la
       même. On ne pouvait rien conserver d'un niveau à l'autre, ni le
       centre, ni la taille des points.

       LA HAUTEUR N'EST PAS DÉCIDÉE ICI. Elle sort du rapport
       géographique du cadre — et comme le zoom divise la longitude et
       la latitude du MÊME facteur, ce rapport ne bouge pas : la carte
       garde la même hauteur à l'écran du premier au dernier niveau.
       Une carte qui change de hauteur à chaque pression fait sauter
       toute la page sous le doigt. */
    const cadre = cadreZoom(CADRE_AFRIQUE, centre, zoom);
    const brut = projeter(villes, { largeur: LARGEUR, marge: MARGE,
      cadreForce: cadre, hauteurMax: 400 });

    /* LE RAYON SUIT LE ZOOM. La demande du patron, mot pour mot :
       « quand on zoome, les points doivent être zoomés aussi ». De
       loin, un point redevient un grain ; sinon il ne désigne plus un
       lieu, il recouvre un pays. */
    const avecRayon = brut.points.map((v) => ({
      ...v,
      rayon: rayonVille(v.nombre, zoom),
      /* Et pas de nom de ville tant qu'on est loin : vingt noms sur
         l'Afrique entière font une tache. Ils reviennent dès qu'on
         approche. */
      etiquette: zoom >= ZOOM_NOMS
        ? `${v.nom}${v.nombre > 1 ? ` (${v.nombre})` : ""}` : "",
    }));
    return {
      ...brut,
      points: placerEtiquettes(avecRayon),
      /* Les frontières passent par la MÊME projection que les villes.
         Deux calculs séparés décaleraient les points du pays qui les
         contient, et Abidjan finirait dans la mer. */
      contours: contoursVisibles(brut.cadre, brut.versEcran, parPays),
    };
  }, [villes, zoom, centre, parPays]);

  /* ─── LE GLISSER ───
     Deux boutons suffisent à zoomer, pas à se déplacer : une fois
     serré sur Abidjan, aller voir Bamako demanderait de dézoomer puis
     de rezoomer. On tire la carte au doigt, comme partout ailleurs. */
  /* On suit CHAQUE doigt posé, pas un seul. Un doigt tire la carte,
     deux doigts la pincent — le geste que tout le monde fait sans y
     penser sur une carte, et qui ne faisait rien du tout dans la
     version précédente : il n'y avait que les boutons. */
  const pointeurs = useRef(new Map());
  const pince = useRef(null);
  const aBouge = useRef(false);
  /* La ville sur laquelle le doigt s'est posé.

     POURQUOI ON NE PEUT PAS SE CONTENTER D'UN `onClick` SUR LE POINT :
     la carte capture le pointeur (`setPointerCapture`) pour que le
     glissement continue même quand le doigt sort du cadre. Or une
     capture REDIRIGE tous les événements suivants vers l'élément qui
     capture — le clic compris. Le `onClick` posé sur la ville ne
     partait donc jamais : toucher un point ne faisait rien du tout.
     Constaté à l'écran le 27 décembre 2026, après l'avoir écrit.

     On retient donc où le doigt s'est posé, et on décide au
     relâchement : pas de glissement = c'était un geste de toucher. */
  const villePressee = useRef(null);

  const prendre = (e) => {
    aBouge.current = false;
    pointeurs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointeurs.current.size === 2) {
      const [a, b] = [...pointeurs.current.values()];
      pince.current = { ecart: Math.hypot(a.x - b.x, a.y - b.y), depart: zoom };
    }
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  };

  const tirer = (e) => {
    const avant = pointeurs.current.get(e.pointerId);
    if (!avant) return;
    pointeurs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    /* DEUX DOIGTS : on pince. Le zoom suit le rapport des écarts —
       éloigner les doigts de moitié agrandit de moitié. On repart
       toujours de l'écart du DÉBUT du geste, jamais du précédent :
       cumuler les petits rapports fait dériver le zoom pendant qu'on
       tient les doigts posés. */
    if (pointeurs.current.size >= 2) {
      const [a, b] = [...pointeurs.current.values()];
      const ecart = Math.hypot(a.x - b.x, a.y - b.y);
      const p = pince.current;
      if (p && p.ecart > 0 && ecart > 0) {
        aBouge.current = true;
        setCentreLibre(centre);
        setZoomLibre(bornerZoom(p.depart * (ecart / p.ecart)));
      }
      return;
    }

    /* UN SEUL DOIGT : on déplace. */
    const r = e.currentTarget.getBoundingClientRect();
    if (!r.width) return;
    /* L'écran et le dessin n'ont pas la même échelle : le viewBox fait
       330 de large, la carte à l'écran fait la largeur du téléphone.
       Sans cette conversion, le doigt et la carte avancent à des
       vitesses différentes — et ça se sent tout de suite. */
    const u = LARGEUR / r.width;
    const dx = (e.clientX - avant.x) * u;
    const dy = (e.clientY - avant.y) * u;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
    aBouge.current = true;
    setCentreLibre(deplacerCentre(carteProjetee.cadre, dx, dy,
      { largeur: LARGEUR, marge: MARGE, hauteur: carteProjetee.hauteur }));
  };

  const lacher = (e) => {
    pointeurs.current.delete(e?.pointerId);
    if (pointeurs.current.size < 2) pince.current = null;
    if (pointeurs.current.size > 0) return;
    const pressee = villePressee.current;
    villePressee.current = null;
    /* UN GLISSEMENT N'EST PAS UN TOUCHER. Sans ce garde-fou, tirer la
       carte en partant d'une ville y descendrait au relâchement : on
       voulait se déplacer, on se retrouve serré sur un village. */
    if (pressee && !aBouge.current) allerSurLaVille(pressee.v, pressee.choisie);
  };

  /* Le pincement d'un pavé tactile d'ordinateur n'envoie pas deux
     doigts : il envoie une molette avec la touche Contrôle enfoncée.
     C'est la convention de tous les navigateurs. Sans `ctrlKey`, on
     confisquerait le défilement de la page à qui passe simplement la
     molette au-dessus de la carte. */
  const molette = (e) => {
    if (!e.ctrlKey) return;
    setCentreLibre(centre);
    setZoomLibre(bornerZoom(zoom * (e.deltaY < 0 ? PAS_ZOOM : 1 / PAS_ZOOM)));
  };

  /* DESCENDRE SUR LA VILLE D'UN CLIENT. La demande du patron, mot
     pour mot. Toucher un point fait deux choses d'un coup : la liste
     ne garde que cette ville, et la carte y descend. Toucher à
     nouveau remonte au cadrage de départ — sinon on se retrouve serré
     sur un village sans savoir comment revenir. */
  const allerSurLaVille = (v, choisie) => {
    if (choisie) { setVilleVue(null); setZoomLibre(null); setCentreLibre(null); return; }
    setVilleVue(v.boutiques[0].ville);
    setFiltre("tous");
    if (v.coord) {
      setCentreLibre({ lat: v.coord[0], lon: v.coord[1] });
      setZoomLibre(ZOOM_VILLE);
    }
  };

  /* Le zoom garde le centre courant : on approche de ce qu'on
     regarde, pas du milieu de l'Afrique. */
  const zoomer = (facteur) => {
    setCentreLibre(centre);
    setZoomLibre(bornerZoom(zoom * facteur));
  };
  const cadrerBoutiques = () => { setZoomLibre(null); setCentreLibre(null); };
  const voirLAfrique = () => { setZoomLibre(ZOOM_MIN); setCentreLibre(null); };
  /* « Serré sur mes boutiques » n'est pas un zoom en particulier :
     c'est l'absence de réglage manuel. */
  const surBoutiques = zoomLibre === null && centreLibre === null;
  const surAfrique = Math.abs(zoom - ZOOM_MIN) < 0.01;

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
      {carteProjetee.points.length > 0 && (
        <div style={{ ...carte(), padding: ESP.md }}>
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
            {/* LES DEUX CADRAGES COURANTS, en interrupteur à glissière :
                on voit d'un coup lequel est actif. Ce ne sont plus deux
                vues séparées — juste deux réglages du même zoom. */}
            <div style={{ display: "flex", gap: 2, marginTop: ESP.md, padding: 3,
              background: C.surface2, borderRadius: R.pastille }}>
              {[["Mes boutiques", cadrerBoutiques, surBoutiques],
                ["Toute l'Afrique", voirLAfrique, surAfrique]].map(([nom, aller, actif]) => (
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

            <svg viewBox={`0 0 ${LARGEUR} ${carteProjetee.hauteur}`} width="100%"
              role="img" aria-label={`Carte de ${resume.situees} boutique(s) dans ${resume.villes} ville(s)`}
              onPointerDown={prendre} onPointerMove={tirer}
              onPointerUp={lacher} onPointerCancel={lacher}
              onWheel={molette}
              style={{ background: MER, borderRadius: R.petit,
                display: "block", marginTop: ESP.md,
                /* Sans cette ligne, tirer la carte fait défiler la page
                   sous elle au lieu de la déplacer. */
                touchAction: "none", cursor: "grab" }}>
              {/* LES PAYS D'ABORD, pour qu'ils passent SOUS les points.
                  Dessinés après, ils les recouvriraient. */}
              {/* LES PAYS OÙ IL Y A DES CLIENTS SONT TEINTÉS, les autres
                  restent neutres : ils servent de repère, pas de sujet.
                  La teinte monte avec le nombre de boutiques, plafonnée
                  à six — au-delà, l'œil ne distingue plus les nuances
                  et un dégradé infini ne dirait rien de plus. */}
              {carteProjetee.contours.map((c) => {
                const part = Math.min(c.boutiques, 6) / 6;
                return (
                  <path key={c.code} d={c.d}
                    fill={c.boutiques > 0 ? C.positif : TERRE}
                    fillOpacity={c.boutiques > 0 ? 0.12 + part * 0.3 : 1}
                    stroke={c.boutiques > 0 ? C.positif : C.muted}
                    strokeWidth={c.boutiques > 0 ? 1.1 : 0.7}
                    strokeOpacity={c.boutiques > 0 ? 0.8 : 0.35}
                    strokeLinejoin="round">
                    <title>{c.nom}{c.boutiques > 0 ? ` — ${c.boutiques} boutique(s)` : ""}</title>
                  </path>
                );
              })}

              {/* Le nom du pays, seulement là où il y a des clients et
                  seulement tant qu'on est loin — exactement là où
                  les noms de VILLES, eux, s'effacent. Les deux ne se
                  croisent jamais, et la carte n'est jamais muette :
                  de loin elle nomme les pays, de près les villes.

                  VU À L'ÉCRAN le 27 décembre 2026 : en vue serrée,
                  « CÔTE D'IVOIRE » s'écrivait au centre du pays, pile
                  là où se pressent Man, Bouaké et Yamoussoukro. Les
                  points le coupaient en morceaux — « TE D IVOIRE ». Et
                  le nom n'apprenait rien : quand on a serré sur ses
                  propres boutiques, on sait dans quel pays on est. Il
                  ne sert que de loin, sur le continent.

                  Et seulement s'il y a la place : un nom plus large que
                  son pays déborde sur les voisins et salit tout.

                  11 PIXELS, PAS 9. La règle de lisibilité de
                  l'application interdit tout texte en dessous, et elle
                  a raison — un commerçant de cinquante ans ne lit pas
                  du 9 px sur un téléphone en plein soleil. Écrit plus
                  grand, le nom tient dans moins de pays : c'est le prix,
                  et il est juste. Un nom qu'on ne peut pas lire ne
                  valait rien de toute façon. */}
              {carteProjetee.contours
                .filter((c) => zoom < ZOOM_NOMS && c.boutiques > 0 && c.largeurEcran > c.nom.length * 6.2)
                .map((c) => (
                  <text key={`n${c.code}`} x={c.cx} y={c.cy} textAnchor="middle"
                    style={{ fontSize: TAILLES.petit, fill: C.muted, letterSpacing: 0.4,
                      textTransform: "uppercase", pointerEvents: "none",
                      paintOrder: "stroke", stroke: TERRE, strokeWidth: 3,
                      strokeLinejoin: "round" }}>
                    {c.nom}
                  </text>
                ))}
              {carteProjetee.points.map((v) => {
                const r = v.rayon;
                const vif = v.actifs > 0;
                const choisie = villeVue && v.boutiques.some((b) => b.ville === villeVue);
                return (
                  <g key={v.cle} style={{ cursor: "pointer" }}
                    onPointerDown={() => { villePressee.current = { v, choisie }; }}>
                    {/* Un halo sous le point : sans lui, un disque vert
                        posé sur un pays vert teinté se confondait avec
                        son propre pays. */}
                    <circle cx={v.x} cy={v.y} r={r + 3}
                      fill={C.surface} fillOpacity={0.75} />
                    <circle cx={v.x} cy={v.y} r={r}
                      fill={vif ? C.positif : C.muted} fillOpacity={choisie ? 0.95 : 0.7}
                      stroke={choisie ? C.text : (vif ? C.positif : C.muted)}
                      strokeWidth={choisie ? 2 : 1} />
                    {/* L'étiquette passe sous son point quand la place
                        au-dessus est prise par une ville voisine. */}
                    {v.etiquette && (
                      <text x={v.labelX} y={v.labelY} textAnchor={v.labelAncre}
                        style={{ fontSize: TAILLES.petit, fill: C.text, fontWeight: choisie ? 700 : 600,
                          paintOrder: "stroke", stroke: C.surface, strokeWidth: 3.5,
                          strokeLinejoin: "round" }}>
                        {v.etiquette}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>

            {/* ─── LES COMMANDES ───
                Posées sous la carte et non dessus : par-dessus, elles
                couvriraient un pays, et le pouce qui zoome masquerait
                justement ce qu'on cherche à voir.

                Le niveau est écrit en toutes lettres (« ×4 ») plutôt
                que suggéré par une barre : on sait où l'on en est et
                combien il reste avant la butée. */}
            <div style={{ display: "flex", alignItems: "center", gap: ESP.sm,
              marginTop: ESP.sm }}>
              <button type="button" onClick={() => zoomer(1 / PAS_ZOOM)}
                disabled={zoom <= ZOOM_MIN + 0.01} aria-label="Reculer"
                style={{ ...boutonDiscret(), minWidth: 48, fontSize: TAILLES.moyen,
                  fontWeight: 700, opacity: zoom <= ZOOM_MIN + 0.01 ? 0.35 : 1 }}>
                −
              </button>
              <button type="button" onClick={() => zoomer(PAS_ZOOM)}
                disabled={zoom >= ZOOM_MAX - 0.01} aria-label="Approcher"
                style={{ ...boutonDiscret(), minWidth: 48, fontSize: TAILLES.moyen,
                  fontWeight: 700, opacity: zoom >= ZOOM_MAX - 0.01 ? 0.35 : 1 }}>
                +
              </button>
              <div style={{ flex: 1, fontSize: TAILLES.petit, color: C.muted,
                textAlign: "right" }}>
                ×{zoom < 10 ? Math.round(zoom * 10) / 10 : Math.round(zoom)}
                {" · pince pour zoomer, tire pour te déplacer"}
              </div>
            </div>

            {/* UNE LÉGENDE, parce qu'une couleur qu'il faut deviner ne
                dit rien. Trois repères et une phrase, pas six lignes de
                texte comme dans la première version. */}
            <div style={{ display: "flex", gap: ESP.md, flexWrap: "wrap", marginTop: ESP.sm,
              fontSize: TAILLES.petit, color: C.muted, alignItems: "center" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <span style={{ width: 9, height: 9, borderRadius: R.pastille, background: C.positif }} />
                ville active
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <span style={{ width: 9, height: 9, borderRadius: R.pastille, background: C.muted }} />
                ville sans activité
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <span style={{ width: 12, height: 9, borderRadius: 2, background: C.positif,
                  opacity: 0.35, border: `1px solid ${C.positif}` }} />
                pays où tu es
              </span>
            </div>
            <div style={{ fontSize: TAILLES.petit, color: C.muted, marginTop: ESP.xs,
              lineHeight: 1.45 }}>
              {zoom >= ZOOM_VIDE ? (
                /* CE QUE LA CARTE NE PEUT PAS MONTRER, ON LE DIT.
                   À ce zoom l'écran est une étendue unie avec un
                   point : sans cette phrase, il a l'air cassé. Et
                   surtout, laisser croire qu'on approche de la
                   boutique serait un mensonge — le répertoire ne
                   connaît qu'un point par ville, posé sur son centre,
                   et le fond de carte n'a que des frontières de
                   pays. */
                <>Au-delà d'ici, il n'y a plus rien à voir : pas de rues, pas de quartiers,
                  et pas l'emplacement de la boutique. Le point est posé sur le centre de
                  la ville, c'est tout ce que l'application sait.</>
              ) : (
                <>Touche un point pour descendre sur cette ville et n'y voir que ses boutiques ;
                  touche-le encore pour revenir. Le point grossit avec le nombre de boutiques.</>
              )}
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
