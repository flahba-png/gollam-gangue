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

const carteRecto = svg(CARTE_W, CARTE_H, VERT, `
  ${verrou(BLANC, 300, 210, 1.5, 118)}
  <rect x="300" y="430" width="404" height="3" fill="${OR}"/>
  <text x="502" y="482" text-anchor="middle" font-family="${P}" font-size="26"
        font-weight="600" letter-spacing="7" fill="${OR}">GESTION COMMERCIALE</text>`);

const carteVerso = svg(CARTE_W, CARTE_H, "#FFFFFF", `
  ${sym(VERT, 72, 62, 0.62)}
  <text x="72" y="250" font-family="${P}" font-size="40" font-weight="700" fill="${VERT}">Votre nom</text>
  <text x="72" y="292" font-family="${P}" font-size="25" font-weight="600" fill="${OR}">VOTRE FONCTION</text>
  <rect x="72" y="330" width="120" height="3" fill="${OR}"/>
  <text x="72" y="400" font-family="${P}" font-size="24" fill="#3A4541">+225 00 00 00 00 00</text>
  <text x="72" y="444" font-family="${P}" font-size="24" fill="#3A4541">votre@email.com</text>
  <text x="72" y="488" font-family="${P}" font-size="24" fill="#3A4541">gollam-gangue.flahba.workers.dev</text>
  <text x="72" y="560" font-family="${P}" font-size="21" fill="#8A8F8C">Tenez votre boutique sur votre téléphone.</text>`);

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

fs.mkdirSync("marque", { recursive: true });
await ecrire(carteRecto, CARTE_W, CARTE_H, "marque/carte-recto.png");
await ecrire(carteVerso, CARTE_W, CARTE_H, "marque/carte-verso.png");
await ecrire(tshirt(VERT, BLANC, false), 800, 800, "marque/tshirt-vert-devant.png");
await ecrire(tshirt(VERT, BLANC, true), 800, 800, "marque/tshirt-vert-dos.png");
await ecrire(tshirt("#FFFFFF", VERT, false), 800, 800, "marque/tshirt-blanc-devant.png");
await ecrire(campagneCarre, 1080, 1080, "marque/campagne-carre.png");
await ecrire(campagneStatut, 1080, 1920, "marque/campagne-statut.png");
