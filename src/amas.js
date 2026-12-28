/* ─────────────────────────────────────────────────────────────────
   REGROUPER LES PASTILLES, ET LES NOMMER

   Premier essai le 27 décembre 2026 : on laissait MapLibre regrouper.
   Il le fait bien et il COMPTE juste — mais il ne sait pas nommer un
   amas. Un amas n'affichait donc qu'un chiffre, et comme presque tout
   est regroupé au cadrage d'ouverture, la carte se réduisait à des
   ronds numérotés.

   Verdict du patron : « je ne vois pas les noms sur la carte ».

   On regroupe donc nous-mêmes. Le calcul est court, il se prouve, et
   il permet d'écrire « Bouaké + 3 » au lieu de « 5 ».
   ───────────────────────────────────────────────────────────────── */

/* ─── COMBIEN DE DEGRÉS FAIT UN PIXEL ───

   Le regroupement doit se décider en PIXELS D'ÉCRAN, pas en
   kilomètres : deux villes distantes de 50 km se chevauchent quand on
   regarde le continent et sont loin l'une de l'autre quand on regarde
   la région. Le seuil doit donc suivre le zoom.

   Une tuile fait 512 px et le tour de la Terre en fait 512 × 2^zoom.
   D'où la largeur d'un pixel, en degrés de longitude. */
export const degresParPixel = (zoom) => 360 / (512 * Math.pow(2, Number(zoom) || 0));

/* En latitude, un degré occupe plus de pixels qu'en longitude dès
   qu'on s'éloigne de l'équateur — c'est la projection Mercator. Sans
   cette correction, les amas s'étireraient en hauteur près des pôles.
   La Côte d'Ivoire est presque sur l'équateur, donc le facteur y vaut
   presque 1 ; mais la carte montre le monde entier, et une formule qui
   ne vaut qu'au Sahel n'est pas une formule. */
const RAD = Math.PI / 180;
export const facteurLatitude = (lat) =>
  Math.max(0.05, Math.cos(Math.min(85, Math.abs(Number(lat) || 0)) * RAD));

/* ─── LE NOM D'UN AMAS ───

   Celui de la ville qui pèse le plus. À égalité, l'ordre alphabétique
   — pas l'ordre d'arrivée : un amas qui change de nom quand on
   rafraîchit la page donnerait l'impression que la carte bouge toute
   seule. */
export const nommerAmas = (membres = []) => {
  if (membres.length === 0) return "";

  /* TOUTES DANS LA MÊME VILLE : C'EST LA VILLE QUI NOMME L'AMAS, et
     sans « + 13 ». 28 décembre 2026.

     Depuis que chaque boutique a son propre point et son propre nom
     (voir etaler.js), les membres d'un amas ne sont plus des villes
     mais des commerces. Sans cette règle, quatorze boutiques de Bouaké
     vues depuis le pays s'appelleraient « Boutique Z + 13 » — le nom
     d'une seule d'entre elles, tiré au sort par l'ordre alphabétique,
     collé sur les treize autres. On ne saurait même plus qu'on regarde
     Bouaké.

     Et pas de « + 13 » non plus : le nombre est déjà écrit DANS la
     pastille. « Bouaké » avec 14 dedans se lit d'un coup d'œil ;
     « Bouaké + 13 » laisse croire à Bouaké PLUS treize autres villes. */
  const villes = new Set(
    membres.map((m) => String(m.ville || "").trim().toLowerCase()).filter(Boolean));
  if (membres.length > 1 && villes.size === 1) {
    return String(membres.find((m) => m.ville)?.ville || "");
  }
  const tete = [...membres].sort((a, b) =>
    (Number(b.texte) || 1) - (Number(a.texte) || 1)
    || String(a.etiquette || "").localeCompare(String(b.etiquette || "")))[0];
  const nom = String(tete.etiquette || tete.ville || "");
  if (membres.length === 1) return nom;
  return `${nom} + ${membres.length - 1}`;
};

/* ─── LE REGROUPEMENT ───

   Glouton, et c'est voulu : on part du point le plus lourd et on lui
   rattache ses voisins. Les gros amas se forment donc autour des
   villes qui comptent, pas autour de la première ligne du tableau.

   RAYON en pixels : 46 ≈ la largeur d'un doigt. Le but n'est pas
   esthétique, c'est de pouvoir en toucher un seul. */
export const RAYON_AMAS = 46;

export const grouperEnAmas = (points = [], zoom = 2, rayonPx = RAYON_AMAS) => {
  const utiles = (points || []).filter((p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lon));
  if (utiles.length === 0) return [];

  const dpp = degresParPixel(zoom);
  const seuil = rayonPx * dpp;

  const restants = [...utiles].sort((a, b) =>
    (Number(b.texte) || 1) - (Number(a.texte) || 1)
    || String(a.cle).localeCompare(String(b.cle)));

  const amas = [];
  const pris = new Set();

  for (const tete of restants) {
    if (pris.has(tete.cle)) continue;
    pris.add(tete.cle);
    const membres = [tete];
    const fy = facteurLatitude(tete.lat);
    for (const autre of restants) {
      if (pris.has(autre.cle)) continue;
      const dx = (autre.lon - tete.lon) * fy;
      const dy = autre.lat - tete.lat;
      if (Math.hypot(dx, dy) <= seuil) { pris.add(autre.cle); membres.push(autre); }
    }

    const total = membres.reduce((n, m) => n + (Number(m.texte) || 1), 0);
    /* Le point de l'amas est la MOYENNE de ses membres, pas la tête :
       posé sur la plus grosse ville, il laisserait les autres visibles
       à côté de lui et on ne comprendrait pas ce qu'il réunit. */
    const lat = membres.reduce((t, m) => t + m.lat, 0) / membres.length;
    const lon = membres.reduce((t, m) => t + m.lon, 0) / membres.length;

    amas.push({
      cle: `amas:${membres.map((m) => m.cle).sort().join("|")}`,
      lat, lon,
      texte: String(total),
      etiquette: nommerAmas(membres),
      /* Un amas est vert dès qu'UNE de ses boutiques travaille : il
         réunit plusieurs commerçants, et le gris voudrait dire qu'ils
         se sont tous tus. */
      couleur: membres.find((m) => m.vif)?.couleur || membres[0].couleur,
      vif: membres.some((m) => m.vif),
      membres,
      /* L'AMAS N'EST APPROXIMATIF QUE SI TOUT CE QU'IL CONTIENT L'EST.
         Une seule position relevée au viseur dedans, et la pastille
         redevient pleine : on ne va pas effacer ce qu'on sait parce
         qu'on l'a mis à côté de ce qu'on ignore. */
      approx: membres.every((m) => m.approx),
      /* Ce qui permet à l'appel du clic de savoir s'il doit filtrer la
         liste (une seule ville) ou simplement approcher. */
      seul: membres.length === 1 ? membres[0] : null,
      taille: Math.min(48, 30 + Math.round(Math.sqrt(total) * 4)),
    });
  }

  return amas;
};
