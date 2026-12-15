// Construction du symbole Gollam : un G qui est aussi un camembert.
// Couleurs = celles de l'application (src/theme.js), pas celles de la planche.
/* Couleurs RELEVÉES sur la planche d'origine (médiane sur de larges
   zones, pour ne pas se faire piéger par la compression de l'image).
   Ce sont celles du LOGO, pas celles de l'application : le vert et l'or
   de l'interface (src/theme.js) ne bougent pas d'un pixel. */
export const VERT = "#0B3A31";   // vert de la marque
export const OR   = "#BAA501";   // or de la marque
export const BLANC = "#FFFFFF";

/* Repère : carré 100x100, centre (50,50).

   Proportions RELEVÉES AU PIXEL sur la planche d'origine, pas estimées à
   l'œil — mes deux premiers essais étaient faux dans les deux sens, une
   fois trop fin, une fois trop épais. Sur l'image d'origine ramenée à un
   diamètre de 84 : anneau 15,4 d'épaisseur, barre 14, part d'or reculée
   de 8,6 sur ses deux côtés droits et d'arc 40,4. C'est ce retrait de 8,6
   qui donne les larges respirations sombres autour de l'or ; avec 2 ou 3,
   l'or vient coller au blanc et le symbole se referme. */
const R = 42;                    // rayon extérieur
const r = 26.6;                  // rayon intérieur (anneau de 15,4)
const BAR_H = 14;                // épaisseur de la barre du G
const JEU = 8.6;                 // retrait de la part d'or sur les axes
const RO = 40.4;                 // rayon de l'arc de la part d'or

// L'anneau : complet SAUF le quart haut-droit, laissé à l'or.
// Sens anti-horaire à l'écran : haut -> gauche -> bas -> droite.
const anneau = `
  M 50 ${50 - R}
  A ${R} ${R} 0 1 0 ${50 + R} 50
  L ${50 + r} 50
  A ${r} ${r} 0 1 1 50 ${50 - r}
  Z`;

/* La barre du G : part du bord droit, s'arrête à l'axe central. Découpée
   sur le cercle extérieur, sinon son coin inférieur droit dépasse de
   l'anneau et fait une bavure carrée, très visible en petit. */
const barre = `M 50 50 H ${50 + R} V ${50 + BAR_H} H 50 Z`;
const CLIP = `<clipPath id="dansLeRond"><circle cx="50" cy="50" r="${R}"/></clipPath>`;

// La part d'or : quart de camembert, pointe au centre, reculée de JEU.
const B = Math.sqrt(RO * RO - JEU * JEU);
const or = `
  M ${50 + JEU} ${50 - JEU}
  H ${50 + B}
  A ${RO} ${RO} 0 0 0 ${50 + JEU} ${50 - B}
  Z`;

const marque = (couleurG) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <defs>${CLIP}</defs>
  <path d="${anneau}" fill="${couleurG}"/>
  <path d="${barre}" fill="${couleurG}" clip-path="url(#dansLeRond)"/>
  <path d="${or}" fill="${OR}"/>
</svg>`;

export const marqueVerte = marque(VERT);
export const marqueBlanche = marque(BLANC);

// Icône : fond plein + symbole centré dans la zone sûre (80 %).
export const icone = (fond, couleurG, rayon = 22) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <defs>${CLIP}</defs>
  <rect width="100" height="100" rx="${rayon}" fill="${fond}"/>
  <g transform="translate(50 50) scale(0.70) translate(-50 -50)">
    <path d="${anneau}" fill="${couleurG}"/>
    <path d="${barre}" fill="${couleurG}" clip-path="url(#dansLeRond)"/>
    <path d="${or}" fill="${OR}"/>
  </g>
</svg>`;

export const TRACES = { anneau, barre, clip: CLIP, or };
