import sharp from "sharp";
import fs from "node:fs";
import { marqueVerte, marqueBlanche, icone, TRACES, VERT, OR } from "./marque.mjs";

const OR_SOMBRE = OR;          // l'or de la marque, partout le même
const POLICE = "Segoe UI, Inter, Arial, sans-serif";

// Verrou : un symbole, le nom, la ligne de métier. Comme la planche.
const verrou = (couleurMarque, couleurNom, couleurLigne) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 440 300">
  <defs>${TRACES.clip}</defs>
  <g transform="translate(150 20) scale(1.4)">
    <path d="${TRACES.anneau}" fill="${couleurMarque}"/>
    <path d="${TRACES.barre}" fill="${couleurMarque}" clip-path="url(#dansLeRond)"/>
    <path d="${TRACES.or}" fill="${OR}"/>
  </g>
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

  // --- Verrous (écran de connexion)
  await ecrire(verrou(VERT, VERT, OR), 440, 300, "public/logo-gollam.png");
  await ecrire(verrou("#FFFFFF", "#FFFFFF", OR_SOMBRE), 440, 300, "public/logo-gollam-dark.png");

  // --- Splash (base64 dans index.html) : fond vert, donc version blanche
  const splash = await sharp(Buffer.from(verrou("#FFFFFF", "#FFFFFF", OR_SOMBRE)))
    .resize(440, 300, { fit: "contain", background: { r:0,g:0,b:0,alpha:0 } }).png().toBuffer();
  fs.writeFileSync("outils/splash.b64", splash.toString("base64"));
  console.log("splash base64 prêt :", splash.length, "octets");
};
run();
