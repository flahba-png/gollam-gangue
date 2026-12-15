import sharp from "sharp";
import fs from "node:fs";
import { marqueVerte, marqueBlanche, icone, TRACES, VERT, OR } from "./marque.mjs";

const OR_SOMBRE = OR;          // l'or de la marque, partout le même
const POLICE = "Segoe UI, Inter, Arial, sans-serif";

/* DEUX VERROUS, PAS UN.

   Le verrou empilé (symbole, nom, ligne de métier) marche sur une carte
   ou une enseigne. Dans l'application, il est affiché à 106x72 pixels :
   à cette taille « GESTION COMMERCIALE » fait 4 pixels de haut — pas
   petit, absent, une bavure grise qui salit le logo — et le symbole
   tombe à 26 pixels, écrasé par le texte.

   D'où un verrou HORIZONTAL pour les écrans : à hauteur égale, le
   symbole passe de 26 à 72 pixels et le nom devient franchement
   lisible. Même encombrement, trois fois plus de présence.
   L'empilé reste fabriqué, pour l'imprimé. */
const symbole = (couleur, tx, ty, k) => `
  <g transform="translate(${tx} ${ty}) scale(${k})">
    <path d="${TRACES.anneau}" fill="${couleur}"/>
    <path d="${TRACES.barre}" fill="${couleur}" clip-path="url(#dansLeRond)"/>
    <path d="${TRACES.or}" fill="${OR}"/>
  </g>`;

/* Pour les écrans : LE SYMBOLE EST LE G.

   Posé simplement à gauche du mot « Gollam », il faisait doublon — on
   lisait « G Gollam », et ça se voit au premier coup d'œil. Ici il ne se
   répète plus, il travaille : il devient la première lettre. Le mot se
   lit d'un seul tenant et le camembert est dedans.

   Contrepartie assumée : le symbole doit rester lisible SEUL, là où
   aucun mot ne l'entoure — l'icône de l'écran d'accueil. Il l'est, et
   c'est exactement ce qui est généré pour les icônes. */
const verrouLarge = (couleurMarque, couleurNom) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 110">
  <defs>${TRACES.clip}</defs>
  ${symbole(couleurMarque, 2, 5, 1.0)}
  <text x="104" y="80" font-family="${POLICE}" font-size="78"
        font-weight="700" letter-spacing="-2" fill="${couleurNom}">ollam</text>
</svg>`;

// Pour l'imprimé : empilé, avec la ligne de métier.
const verrou = (couleurMarque, couleurNom, couleurLigne) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 440 300">
  <defs>${TRACES.clip}</defs>
  ${symbole(couleurMarque, 150, 20, 1.4)}
  <text x="220" y="232" text-anchor="middle" font-family="${POLICE}" font-size="62"
        font-weight="700" letter-spacing="-1.5" fill="${couleurNom}">Gollam</text>
  <text x="220" y="268" text-anchor="middle" font-family="${POLICE}" font-size="16"
        font-weight="600" letter-spacing="4.5" fill="${couleurLigne}">GESTION COMMERCIALE</text>
</svg>`;

const ecrire = async (svg, w, h, chemin) => {
  await sharp(Buffer.from(svg)).resize(w, h, { fit: "contain", background: { r:0,g:0,b:0,alpha:0 } })
    .png().toFile(chemin);
  console.log("écrit", chemin, `${w}x${h}`);
};

const run = async () => {
  // --- Icônes de l'application : fond VERT, G blanc, part en or.
  // Le fond or a été écarté : à 16 px, la part d'or disparaît dans le fond
  // et il ne reste qu'un C vert. L'idée du logo s'évapore à la taille où
  // il est le plus souvent vu.
  const iconeApp = icone(VERT, "#FFFFFF", 22);
  const iconePleine = icone(VERT, "#FFFFFF", 0);          // bord à bord
  const iconeMasquable = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <rect width="100" height="100" fill="${VERT}"/>
  <g transform="translate(50 50) scale(0.52) translate(-50 -50)">${marqueBlanche}</g>
</svg>`;

  fs.writeFileSync("public/icon.svg", iconeApp);
  fs.writeFileSync("public/favicon.svg", iconeApp);
  await ecrire(iconeApp, 48, 48, "public/favicon.png");
  await ecrire(iconeApp, 192, 192, "public/icon-192.png");
  await ecrire(iconeApp, 512, 512, "public/icon-512.png");
  await ecrire(iconeMasquable, 512, 512, "public/icon-maskable-512.png");
  await ecrire(iconePleine, 180, 180, "public/apple-touch-icon.png");

  // --- Verrous des ÉCRANS : horizontaux (connexion, démarrage)
  await ecrire(verrouLarge(VERT, VERT), 600, 220, "public/logo-gollam.png");
  await ecrire(verrouLarge("#FFFFFF", "#FFFFFF"), 600, 220, "public/logo-gollam-dark.png");

  /* --- Verrous de L'IMPRIMÉ : empilés, avec la ligne de métier.

     Écrits dans `marque/`, PAS dans `public/`. Mis dans `public/`, ils
     partaient dans le dossier servi, donc dans le cache hors-ligne du
     service worker : 37 Ko téléchargés chez chaque commerçant à chaque
     mise à jour, pour deux images que l'application n'affiche jamais.
     Elles servent à la carte de visite et à l'enseigne, pas à l'écran. */
  fs.mkdirSync("marque", { recursive: true });
  await ecrire(verrou(VERT, VERT, OR), 880, 600, "marque/logo-gollam-complet.png");
  await ecrire(verrou("#FFFFFF", "#FFFFFF", OR_SOMBRE), 880, 600, "marque/logo-gollam-complet-dark.png");

  // --- Splash (base64 dans index.html) : fond vert, donc version blanche
  const splash = await sharp(Buffer.from(verrouLarge("#FFFFFF", "#FFFFFF")))
    .resize(600, 220, { fit: "contain", background: { r:0,g:0,b:0,alpha:0 } }).png().toBuffer();
  fs.writeFileSync("outils/splash.b64", splash.toString("base64"));
  console.log("splash base64 prêt :", splash.length, "octets");
};
run();
