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

/* LE CADRE DE L'AFRIQUE.

   Il se calculait autrefois en parcourant les contours des 50 pays
   que portait `fondCarte.js`. Ce fichier n'existe plus : le fond de
   carte vient maintenant d'OpenStreetMap, et personne n'a besoin de
   contours dessinés à la main pour connaître les bornes d'un
   continent.

   Ce sont les mêmes bornes que le découpage des tuiles d'Afrique, et
   c'est voulu : la vue « Toute l'Afrique » ne doit jamais montrer de
   terre que le fichier ne couvre pas. */
export const CADRE_AFRIQUE = { latMin: -36, latMax: 38, lonMin: -26, lonMax: 64 };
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
