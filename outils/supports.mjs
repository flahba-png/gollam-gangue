/* Supports de communication Gollam : carte de visite, t-shirt, campagnes.

   Tout part de outils/marque.mjs — mêmes tracés, mêmes couleurs que
   l'application. Rien n'est redessiné à la main, sinon les supports
   dériveraient du logo au fil du temps.

   Sortie dans marque/, JAMAIS dans public/ : ce sont des fichiers
   d'impression et de réseaux sociaux, ils n'ont rien à faire dans le
   dossier servi ni dans le cache hors-ligne des commerçants. */
import sharp from "sharp";
import fs from "fs";
import { VERT, OR, BLANC, TRACES } from "./marque.mjs";

const P = "Segoe UI, Arial, sans-serif";
const sym = (c, x, y, k) => `
  <g transform="translate(${x} ${y}) scale(${k})">
    <path d="${TRACES.anneau}" fill="${c}"/>
    <path d="${TRACES.barre}" fill="${c}" clip-path="url(#dansLeRond)"/>
    <path d="${TRACES.or}" fill="${OR}"/>
  </g>`;
// Le symbole EST le G du mot : « ollam » suit, jamais « Gollam ».
const verrou = (c, x, y, k, taille) => `
  ${sym(c, x, y, k)}
  <text x="${x + 102 * k}" y="${y + 80 * k}" font-family="${P}" font-size="${taille}"
        font-weight="700" letter-spacing="${-taille * 0.026}" fill="${c}">ollam</text>`;

const svg = (w, h, fond, dedans) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">
  <defs>${TRACES.clip}</defs>
  <rect width="${w}" height="${h}" fill="${fond}"/>
  ${dedans}
</svg>`;

const ecrire = async (s, w, h, nom) => {
  await sharp(Buffer.from(s)).resize(w, h).png().toFile(nom);
  console.log("écrit", nom, `${w}x${h}`);
};

// ---------- CARTE DE VISITE (85 x 55 mm, 300 dpi = 1004 x 650) ----------
const CARTE_W = 1004, CARTE_H = 650;

/* Même traitement que le dos du t-shirt : la ligne de métier commence
   sous le « o » de ollam et finit sous le « m ». « ollam » rendu à 118
   fait 288 px — mesuré, pas estimé — et textLength force l'interlettrage
   à remplir exactement cette largeur. Le filet d'or disparaît : il
   séparait le mot de sa ligne alors que le travail de cette ligne est
   justement de le signer. */
const X_OLLAM = 300 + 102 * 1.5;
const carteRecto = svg(CARTE_W, CARTE_H, VERT, `
  ${verrou(BLANC, 300, 210, 1.5, 118)}
  <text x="${X_OLLAM}" y="374" textLength="288" lengthAdjust="spacing"
        font-family="${P}" font-size="24" font-weight="600" fill="${OR}">GESTION COMMERCIALE</text>`);

const carteVerso = svg(CARTE_W, CARTE_H, "#FFFFFF", `
  ${sym(VERT, 72, 62, 0.62)}
  <text x="72" y="252" font-family="${P}" font-size="44" font-weight="700" fill="${VERT}">Amadou Gangue</text>
  <text x="72" y="296" font-family="${P}" font-size="25" font-weight="600" letter-spacing="3" fill="${OR}">FONDATEUR</text>
  <rect x="72" y="336" width="120" height="3" fill="${OR}"/>
  <text x="72" y="412" font-family="${P}" font-size="27" font-weight="600" fill="#3A4541">07 69 69 14 15</text>
  <text x="72" y="462" font-family="${P}" font-size="24" fill="#3A4541">gollam-gangue.flahba.workers.dev</text>
  <text x="72" y="562" font-family="${P}" font-size="21" fill="#8A8F8C">Tenez votre boutique sur votre téléphone.</text>`);

// ---------- T-SHIRT ----------
const tshirt = (fondTissu, marqueCouleur, dos) => {
  /* Coupe raccourcie et épaules élargies : la première version tombait
     comme une robe. Le torse utile va de x=255 à x=545, et TOUT marquage
     doit tenir dedans — au dos, le verrou débordait sur le vide. */
  const T = `M 235 130 L 330 90 Q 400 152 470 90 L 565 130 L 628 232 L 552 278 L 552 640
             Q 400 668 248 640 L 248 278 L 172 232 Z`;
  const col = dos
    ? `<path d="M 330 85 Q 400 128 470 85" fill="none" stroke="rgba(0,0,0,0.20)" stroke-width="7"/>`
    : `<path d="M 330 85 Q 400 170 470 85" fill="none" stroke="rgba(0,0,0,0.20)" stroke-width="7"/>`;
  /* k=0.80 : le verrou fait 240 de large, il tient dans les 290 du torse.

     La ligne de métier est CALÉE SUR LE MOT, pas centrée sur le verrou :
     elle commence sous le « o » de ollam et finit sous le « m ». Sa
     largeur n'est pas devinée, elle est mesurée — « ollam » rendu à 62
     fait 152 px — et `textLength` force l'interlettrage à remplir
     exactement cette largeur. Avant, elle était centrée sous l'ensemble
     symbole+mot, donc décalée à gauche et trop loin en dessous : elle
     flottait au lieu de signer le mot. */
  const xOllam = 282 + 102 * 0.80;   // là où commence « ollam »
  const dedans = dos
    ? `${verrou(marqueCouleur, 282, 300, 0.80, 62)}
       <text x="${xOllam}" y="385" textLength="152" lengthAdjust="spacing"
             font-family="${P}" font-size="13" font-weight="600"
             fill="${OR}">GESTION COMMERCIALE</text>`
    : `${sym(marqueCouleur, 352, 232, 0.96)}`;
  return svg(800, 800, "#EFF2F0", `
    <path d="${T}" fill="${fondTissu}" stroke="rgba(0,0,0,0.12)" stroke-width="3"/>
    ${col}
    <g clip-path="url(#dansLeRond)"></g>
    ${dedans}`);
};

// ---------- CAMPAGNES ----------
const campagneCarre = svg(1080, 1080, VERT, `
  ${verrou(BLANC, 120, 110, 1.5, 118)}
  <text x="120" y="440" font-family="${P}" font-size="76" font-weight="700" fill="${BLANC}">Ton cahier ne</text>
  <text x="120" y="528" font-family="${P}" font-size="76" font-weight="700" fill="${BLANC}">te dira jamais</text>
  <text x="120" y="616" font-family="${P}" font-size="76" font-weight="700" fill="${OR}">ce qui te reste.</text>
  <rect x="120" y="668" width="150" height="5" fill="${OR}"/>
  <text x="120" y="752" font-family="${P}" font-size="34" fill="#CFDAD5">Stock, ventes, crédits clients.</text>
  <text x="120" y="800" font-family="${P}" font-size="34" fill="#CFDAD5">Même quand le réseau coupe.</text>
  <text x="120" y="952" font-family="${P}" font-size="30" font-weight="700" fill="${BLANC}">gollam-gangue.flahba.workers.dev</text>`);

const campagneStatut = svg(1080, 1920, VERT, `
  ${verrou(BLANC, 150, 320, 1.9, 150)}
  <rect x="150" y="620" width="170" height="6" fill="${OR}"/>
  <text x="150" y="790" font-family="${P}" font-size="88" font-weight="700" fill="${BLANC}">Qui te doit</text>
  <text x="150" y="898" font-family="${P}" font-size="88" font-weight="700" fill="${BLANC}">combien ?</text>
  <text x="150" y="1006" font-family="${P}" font-size="88" font-weight="700" fill="${OR}">Tu le sais ?</text>
  <text x="150" y="1140" font-family="${P}" font-size="40" fill="#CFDAD5">Gollam garde chaque crédit,</text>
  <text x="150" y="1200" font-family="${P}" font-size="40" fill="#CFDAD5">chaque avance, chaque client.</text>
  <text x="150" y="1700" font-family="${P}" font-size="34" font-weight="700" fill="${BLANC}">gollam-gangue.flahba.workers.dev</text>`);

// ---------- FONDS D'ÉCRAN ----------
/* Filigrane MONOCHROME, pas le symbole bicolore réduit en opacité : à 10 %,
   l'or vire au kaki sale sur le vert et salit tout le fond. Ici le motif
   est d'une seule couleur, et il reste un motif. */
const symMono = (c, x, y, k, op) => `
  <g transform="translate(${x} ${y}) scale(${k})" opacity="${op}" fill="${c}">
    <path d="${TRACES.anneau}"/>
    <path d="${TRACES.barre}" clip-path="url(#dansLeRond)"/>
    <path d="${TRACES.or}"/>
  </g>`;

/* Le symbole DÉBORDE volontairement des bords : un motif coupé par le cadre
   se lit comme un choix, un motif flottant au milieu se lit comme une tache.
   Il est ancré en bas, donc le haut reste libre pour l'heure, la date et les
   notifications — c'est la seule contrainte non négociable d'un fond d'écran.
   La première version avait le symbole centré, petit, et le nom posé par
   dessus : les deux se chevauchaient. */
const fondTelephone = (avecNom) => svg(1170, 2532, VERT, `
  ${symMono(BLANC, -250, 1430, 15, 0.09)}
  ${avecNom ? verrou(BLANC, 270, 870, 2.1, 162) : ""}`);

const fondBureau = svg(2560, 1440, VERT, `
  ${symMono(BLANC, 1680, -180, 17, 0.07)}
  ${verrou(BLANC, 190, 560, 2.4, 188)}`);

// ---------- PHOTO DE PROFIL ----------
/* WhatsApp, Facebook et les autres RECADRENT EN CERCLE : les quatre coins
   sont perdus d'avance.

   PIÈGE DE GÉOMÉTRIE, dans lequel je suis tombé : le symbole est dessiné
   dans une boîte de 100 unités, mais son DISQUE ne fait que 84 (rayon 42).
   Mettre l'échelle à 0,54 du côté donnait un disque à 91 % du cadre : le
   recadrage circulaire venait mordre l'anneau du logo, et le cercle de la
   photo se confondait avec le cercle du symbole. On calcule donc sur le
   disque visible, pas sur la boîte.

   Et la taille qui décide n'est pas celle du fichier : dans une liste de
   discussions WhatsApp, la photo fait environ 48 px. C'est là qu'elle doit
   tenir. */
const COTE = 1000;
const profil = (fond, couleurG, partDuDisque = 0.56) => {
  const k = (COTE * partDuDisque) / 84;      // 84 = diamètre réel du symbole
  const d = COTE / 2 - 50 * k;               // (50,50) = centre du symbole
  return svg(COTE, COTE, fond, `
    <g transform="translate(${d} ${d}) scale(${k})">
      <path d="${TRACES.anneau}" fill="${couleurG}"/>
      <path d="${TRACES.barre}" fill="${couleurG}" clip-path="url(#dansLeRond)"/>
      <path d="${TRACES.or}" fill="${OR}"/>
    </g>`);
};

fs.mkdirSync("marque", { recursive: true });
await ecrire(carteRecto, CARTE_W, CARTE_H, "marque/carte-recto.png");
await ecrire(carteVerso, CARTE_W, CARTE_H, "marque/carte-verso.png");
await ecrire(tshirt(VERT, BLANC, false), 800, 800, "marque/tshirt-vert-devant.png");
await ecrire(tshirt(VERT, BLANC, true), 800, 800, "marque/tshirt-vert-dos.png");
await ecrire(tshirt("#FFFFFF", VERT, false), 800, 800, "marque/tshirt-blanc-devant.png");
await ecrire(campagneCarre, 1080, 1080, "marque/campagne-carre.png");
await ecrire(campagneStatut, 1080, 1920, "marque/campagne-statut.png");
await ecrire(fondTelephone(false), 1170, 2532, "marque/fond-telephone.png");
await ecrire(fondTelephone(true), 1170, 2532, "marque/fond-telephone-nom.png");
await ecrire(fondBureau, 2560, 1440, "marque/fond-bureau.png");
await ecrire(profil(VERT, BLANC), 1000, 1000, "marque/profil-vert.png");
await ecrire(profil(BLANC, VERT), 1000, 1000, "marque/profil-blanc.png");
