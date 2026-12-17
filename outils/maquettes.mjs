/* MAQUETTES — des images pour décider, pas du code applicatif.
   Rien ici n'est importé par src/. Données entièrement inventées. */
import sharp from "sharp";

const VERT = "#0B3A31", OR = "#BAA501", DEG = "linear-gradient(135deg,#0B3A31 0%,#14624A 100%)";
const BG = "#F5F7F6", BLANC = "#FFFFFF", TXT = "#1A1A1A", MUET = "#8A8F8C",
      BORD = "#E8EBE9", S2 = "#F0F2F1", VCLAIR = "#E6F4EC", ROUGE = "#D93838";
const P = "Segoe UI, Arial, sans-serif";
const t = (x, y, s, txt, o = {}) =>
  `<text x="${x}" y="${y}" font-family="${P}" font-size="${s}" font-weight="${o.g || 400}"
     fill="${o.c || TXT}" ${o.a ? `text-anchor="${o.a}"` : ""} ${o.ls ? `letter-spacing="${o.ls}"` : ""}>${txt}</text>`;
const carte = (x, y, w, h, r = 16, f = BLANC) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${f}"/>`;

// --- petites illustrations d'articles, lisibles en vignette ---
const ART = {
  casque: (c) => `<circle cx="50" cy="52" r="30" fill="${c}"/><path d="M26 52 Q50 30 76 48 L76 60 Q50 70 26 62 Z" fill="#fff" opacity=".85"/>`,
  pneu:   (c) => `<circle cx="50" cy="50" r="31" fill="${c}"/><circle cx="50" cy="50" r="14" fill="#fff"/><circle cx="50" cy="50" r="7" fill="${c}"/>`,
  huile:  (c) => `<rect x="30" y="28" width="40" height="48" rx="6" fill="${c}"/><rect x="44" y="18" width="12" height="12" rx="3" fill="${c}"/><rect x="36" y="44" width="28" height="16" rx="3" fill="#fff" opacity=".9"/>`,
  batterie:(c)=> `<rect x="24" y="34" width="52" height="38" rx="5" fill="${c}"/><rect x="33" y="26" width="10" height="9" fill="${c}"/><rect x="57" y="26" width="10" height="9" fill="${c}"/><path d="M48 42 L40 56 L48 56 L44 66 L58 50 L50 50 L55 42 Z" fill="#fff"/>`,
  bougie: (c) => `<rect x="42" y="18" width="16" height="30" rx="3" fill="${c}"/><rect x="38" y="46" width="24" height="14" fill="${c}"/><rect x="44" y="60" width="12" height="20" fill="${c}"/>`,
  chaine: (c) => `<g fill="none" stroke="${c}" stroke-width="7">
      <rect x="22" y="40" width="20" height="20" rx="6"/><rect x="42" y="40" width="20" height="20" rx="6"/>
      <rect x="62" y="40" width="20" height="20" rx="6"/></g>`,
};
const vignette = (x, y, s, nom, teinte) => `
  <g transform="translate(${x} ${y}) scale(${s / 100})">
    <rect width="100" height="100" rx="14" fill="${teinte}22"/>
    ${ART[nom](teinte)}
  </g>`;

const ARTICLES = [
  ["casque",  "Casque intégral",   "25 000", 4,  "#C2410C"],
  ["pneu",    "Pneu avant 2.75",   "18 000", 12, "#1F2937"],
  ["huile",   "Bidon huile 1L",     "3 500", 30, "#0F766E"],
  ["batterie","Batterie 12V",      "22 000", 6,  "#4338CA"],
  ["bougie",  "Bougie NGK",         "1 500", 45, "#B45309"],
  ["chaine",  "Chaîne 428H",        "9 000", 8,  "#334155"],
];

const entete = (titre, sous) => `
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0%" stop-color="#0B3A31"/><stop offset="100%" stop-color="#14624A"/></linearGradient></defs>
  <rect width="360" height="86" fill="url(#g)"/>
  ${t(18, 42, 19, titre, { g: 700, c: "#fff" })}
  ${t(18, 65, 12, sous, { c: "#CFDAD5" })}`;

const tel = (dedans) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 740">
  <rect width="360" height="740" fill="${BG}"/>${dedans}</svg>`;

// ---------- ÉCRAN A : la liste d'aujourd'hui (texte) ----------
const ecranTexte = tel(`
  ${entete("Nouvelle vente", "Quincaillerie Issia")}
  ${carte(14, 104, 332, 46, 12, S2)}
  ${t(30, 133, 13, "Chercher un produit…", { c: MUET })}
  ${ARTICLES.map(([, nom, prix, st], i) => `
    ${carte(14, 166 + i * 62, 332, 54)}
    ${t(28, 191 + i * 62, 14, nom, { g: 600 })}
    ${t(28, 210 + i * 62, 11, `Stock ${st} · ${prix} F`, { c: MUET })}
    ${carte(300, 180 + i * 62, 32, 26, 8, VCLAIR)}
    ${t(316, 198 + i * 62, 16, "+", { a: "middle", g: 700, c: VERT })}`).join("")}
  ${t(180, 600, 11, "tout se lit, rien ne se reconnaît", { a: "middle", c: MUET })}`);

// ---------- ÉCRAN B : la grille d'images ----------
const grille = ARTICLES.map(([ic, nom, prix, , teinte], i) => {
  const cx = 14 + (i % 2) * 170, cy = 166 + Math.floor(i / 2) * 184;
  return `
    ${carte(cx, cy, 158, 170)}
    ${vignette(cx + 29, cy + 14, 100, ic, teinte)}
    ${carte(cx + 112, cy + 18, 30, 30, 15, VCLAIR)}
    <path d="M${cx + 121} ${cy + 26} h5 l6 -5 v16 l-6 -5 h-5 z" fill="${VERT}"/>
    <path d="M${cx + 134} ${cy + 28} q4 5 0 10" stroke="${VERT}" stroke-width="2" fill="none"/>
    ${t(cx + 79, cy + 136, 13, nom.length > 16 ? nom.slice(0, 15) + "…" : nom, { a: "middle", g: 600 })}
    ${t(cx + 79, cy + 155, 14, prix + " F", { a: "middle", g: 700, c: VERT })}`;
}).join("");

const ecranPhotos = tel(`
  ${entete("Nouvelle vente", "Quincaillerie Issia")}
  ${carte(14, 104, 332, 46, 12, S2)}
  ${t(46, 133, 13, "Appuie et parle, ou fais défiler", { c: MUET })}
  <circle cx="30" cy="127" r="13" fill="${VERT}"/>
  <path d="M30 121 v8 M26 127 a4 6 0 0 0 8 0" stroke="#fff" stroke-width="2" fill="none"/>
  ${grille}
  ${t(180, 712, 11, "rien à lire : il reconnaît, il touche, il écoute", { a: "middle", c: MUET })}`);

const rendre = async (svg, nom) => {
  await sharp(Buffer.from(svg)).resize(720, 1480).png().toFile(nom);
  console.log("écrit", nom);
};
await rendre(ecranTexte, "maquettes/vente-texte.png");
await rendre(ecranPhotos, "maquettes/vente-photos.png");

// ---------- ÉCRAN C : les crédits, avec un visage ----------
const avatar = (x, y, s, teinte) => `
  <g transform="translate(${x} ${y}) scale(${s / 100})">
    <rect width="100" height="100" rx="50" fill="${teinte}22"/>
    <circle cx="50" cy="38" r="18" fill="${teinte}"/>
    <path d="M18 92 Q50 58 82 92 Z" fill="${teinte}"/>
  </g>`;

const DEBITEURS = [
  ["Awa T.",      "12 000", "#B45309"],
  ["Moussa K.",   "45 500", "#1F2937"],
  ["Fatou D.",     "7 000", "#0F766E"],
  ["Ibrahim S.",  "23 500", "#4338CA"],
  ["Mariam C.",    "3 200", "#9D174D"],
];

const ecranCredits = tel(`
  ${entete("Crédits", "5 clients · 91 200 F dus")}
  ${DEBITEURS.map(([nom, montant, teinte], i) => `
    ${carte(14, 104 + i * 94, 332, 82)}
    ${avatar(28, 116 + i * 94, 58, teinte)}
    ${t(100, 146 + i * 94, 15, nom, { g: 600 })}
    ${t(332, 152 + i * 94, 18, montant + " F", { a: "end", g: 700, c: ROUGE })}
    ${carte(100, 155 + i * 94, 34, 22, 8, VCLAIR)}
    <path d="M110 ${162 + i * 94} h4 l5 -4 v13 l-5 -4 h-4 z" fill="${VERT}"/>
    <path d="M122 ${164 + i * 94} q3 4 0 8" stroke="${VERT}" stroke-width="1.6" fill="none"/>`).join("")}
  ${t(180, 620, 12, "il ne lit pas « Awa T. »", { a: "middle", c: MUET })}
  ${t(180, 640, 12, "il reconnaît son visage", { a: "middle", c: VERT, g: 700 })}`);

// ---------- ÉCRAN D : le reçu, INCHANGÉ ----------
const recu = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 740">
  <rect width="360" height="740" fill="${BG}"/>
  ${carte(40, 60, 280, 500, 6)}
  ${t(180, 108, 17, "QUINCAILLERIE ISSIA", { a: "middle", g: 700 })}
  ${t(180, 130, 11, "Issia — Côte d'Ivoire", { a: "middle", c: MUET })}
  ${t(180, 150, 11, "Reçu N° A47C21 · 17/12/2026", { a: "middle", c: MUET })}
  <line x1="62" y1="168" x2="298" y2="168" stroke="${BORD}" stroke-dasharray="4 4"/>
  ${t(62, 196, 12, "• 1x Casque intégral", { g: 600 })}
  ${t(298, 196, 12, "25 000 F", { a: "end" })}
  ${t(62, 222, 12, "• 2x Bidon huile 1L", { g: 600 })}
  ${t(298, 222, 12, "7 000 F", { a: "end" })}
  ${t(62, 248, 12, "• 1x Bougie NGK", { g: 600 })}
  ${t(298, 248, 12, "1 500 F", { a: "end" })}
  <line x1="62" y1="268" x2="298" y2="268" stroke="${BORD}" stroke-dasharray="4 4"/>
  ${t(298, 296, 16, "TOTAL  33 500 F", { a: "end", g: 700 })}
  ${t(180, 330, 11, "Payé en espèces", { a: "middle", c: MUET })}
  ${t(180, 372, 11, "Merci pour votre confiance !", { a: "middle", c: MUET })}
  ${carte(40, 596, 280, 92, 12, VCLAIR)}
  ${t(180, 626, 13, "RIEN NE CHANGE ICI", { a: "middle", g: 700, c: VERT, ls: 1 })}
  ${t(180, 650, 11, "Le nom écrit reste obligatoire,", { a: "middle", c: VERT })}
  ${t(180, 668, 11, "c'est lui qui s'imprime pour le client.", { a: "middle", c: VERT })}
</svg>`;

await rendre(ecranCredits, "maquettes/credits-photos.png");
await rendre(recu, "maquettes/recu-inchange.png");
