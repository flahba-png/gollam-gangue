/* ─────────────────────────────────────────────────────────────────
   LES BOUTIQUES D'UNE MÊME VILLE, UNE PAR UNE
   ─────────────────────────────────────────────────────────────────

   Demandé le 28 décembre 2026 : « les points un par un avec les noms
   de chaque entreprise ».

   Deux sortes de boutiques sur cette carte. Celles dont la position a
   été relevée au viseur : on sait où elles sont, elles ont toujours eu
   leur propre point et leur propre nom. Et celles dont on ne connaît
   que la ville : elles étaient réunies en une seule pastille portant
   le nombre, parce qu'on ignore où elles se trouvent dedans.

   LES ÉTALER, C'EST LEUR INVENTER UN EMPLACEMENT. On le fait quand
   même, mais à deux conditions, et ce sont elles qui rendent la chose
   honnête :

   1. L'écart est une VRAIE DISTANCE, pas un écart à l'écran. 400 m
      autour du centre-ville. Vu du pays, 400 m font moins d'un pixel :
      les boutiques restent donc groupées, et la carte ne prétend rien.
      Quand on approche sur la ville, elles s'ouvrent en éventail — et
      c'est le seul zoom où une boutique prise isolément veut dire
      quelque chose.

      Un écart mesuré en pixels aurait fait l'inverse : des points bien
      séparés à toutes les échelles, donc une précision affichée qu'on
      n'a pas, et des pastilles qui glissent à chaque cran de zoom.

   2. Elles sont marquées `approx`, et la carte les dessine en rond
      creux. Un point plein veut dire « elle est là ». Un rond creux
      veut dire « quelque part par ici ». La différence doit rester
      lisible, sinon marquer une position au viseur ne servirait plus
      à rien.

   L'ORDRE EST STABLE, par nom. Un éventail qui se redistribue à chaque
   rafraîchissement donnerait l'impression que les boutiques bougent.
   ───────────────────────────────────────────────────────────────── */

/* 400 m : assez pour que deux noms ne se chevauchent pas une fois
   qu'on regarde la ville, assez peu pour rester dans le quartier. */
export const RAYON_METRES = 400;

/* Un degré de latitude fait toujours 111,32 km. En longitude il
   rétrécit avec le cosinus de la latitude — sans quoi l'éventail
   s'étirerait en largeur loin de l'équateur. La Côte d'Ivoire est
   presque sur l'équateur, mais une formule qui ne vaut qu'au Sahel
   n'est pas une formule. */
const METRES_PAR_DEGRE = 111320;
const RAD = Math.PI / 180;

export const decalage = (lat, rayonMetres, angle) => {
  const dLat = (rayonMetres / METRES_PAR_DEGRE) * Math.sin(angle);
  /* Plancher sur le cosinus : au pôle il tend vers zéro et le décalage
     en longitude partirait à l'infini. Aucune boutique là-bas, mais un
     NaN sur la carte ne se rattrape pas. */
  const cos = Math.max(0.01, Math.cos(Math.min(85, Math.abs(lat)) * RAD));
  const dLon = (rayonMetres / (METRES_PAR_DEGRE * cos)) * Math.cos(angle);
  return { dLat, dLon };
};

/* Au-delà de huit, un seul anneau serre trop : on en ouvre un second,
   plus large. Le nombre par anneau croît avec le rayon, comme les
   places autour d'une table. */
const PAR_ANNEAU = 8;

export const positionsAutour = (lat, lon, n, rayonMetres = RAYON_METRES) => {
  if (n <= 0) return [];
  // Une seule boutique : rien à écarter, elle reste au centre.
  if (n === 1) return [{ lat, lon }];

  const sorties = [];
  let reste = n;
  let anneau = 1;
  while (reste > 0) {
    const combien = Math.min(reste, PAR_ANNEAU * anneau);
    for (let i = 0; i < combien; i++) {
      /* On part du haut et on tourne : le premier nom de la liste se
         retrouve au-dessus de la pastille, là où l'œil le cherche. */
      const angle = Math.PI / 2 - (i / combien) * 2 * Math.PI;
      const { dLat, dLon } = decalage(lat, rayonMetres * anneau, angle);
      sorties.push({ lat: lat + dLat, lon: lon + dLon });
    }
    reste -= combien;
    anneau++;
    if (anneau > 12) break; // garde-fou : jamais de boucle sans fin
  }
  return sorties.slice(0, n);
};

/* Prend une ville et ses boutiques, rend un point PAR BOUTIQUE.
   `nommer` et `couleurDe` restent à l'appelant : ce module ne connaît
   ni la palette ni la forme des fiches. */
export const etalerVille = (ville, { nommer, couleurDe, rayonMetres = RAYON_METRES } = {}) => {
  const liste = [...(ville?.boutiques || [])].sort((a, b) =>
    String(a?.nom || "").localeCompare(String(b?.nom || "")));
  if (liste.length === 0) return [];
  const [lat, lon] = ville.coord || [];
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return [];

  const places = positionsAutour(lat, lon, liste.length, rayonMetres);
  return liste.map((b, i) => ({
    cle: `v:${ville.cle}:${b.boutique_id ?? i}`,
    ville: b.ville || ville.boutiques[0]?.ville || "",
    /* SON NOM, pas celui de sa ville. C'est toute la demande. */
    etiquette: nommer ? nommer(b) : String(b?.nom || ""),
    texte: "1",
    lat: places[i].lat,
    lon: places[i].lon,
    couleur: couleurDe ? couleurDe(b) : undefined,
    vif: b?.etat === "actif",
    taille: 26,
    /* Le drapeau qui empêche la carte de mentir : dessiné en rond
       creux, et c'est la carte qui décide comment. */
    approx: true,
  }));
};
