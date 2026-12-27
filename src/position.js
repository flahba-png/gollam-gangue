/* ─────────────────────────────────────────────────────────────────
   MARQUER OÙ SE TROUVE UNE BOUTIQUE

   Jusqu'ici, chaque pastille de la carte était posée sur le CENTRE de
   sa ville. Bouaké compte des centaines de milliers d'habitants : dire
   « la boutique est à Bouaké » et poser un point au milieu, ce n'est
   pas la même chose que savoir où elle est.

   QUI MARQUE. Le propriétaire de Gollam, et lui seul — c'est sa
   décision, prise le 27 décembre 2026 : « non, moi seul, le
   propriétaire de l'application ». Aucune demande de géolocalisation
   n'apparaîtra jamais dans la caisse d'un commerçant. La garde est
   dans la base (`est_admin()`, migration 71), pas seulement ici : du
   code côté téléphone ne garde rien.

   CE QU'ON ENREGISTRE. L'adresse d'un commerce, relevée par celui qui
   s'y est rendu. Pas la position d'une personne. Et UNE SEULE par
   boutique, écrasée si on recommence : garder l'historique des
   positions d'un commerçant serait un suivi de ses déplacements, et
   ce n'est pas ce qu'on construit.
   ───────────────────────────────────────────────────────────────── */

/* Les bornes de la Terre. Une latitude de 91° ou une longitude de 200°
   ne vient pas d'un GPS : elle vient d'un bug ou d'une saisie fautive,
   et elle doit être refusée ici plutôt que d'aller salir la base. */
export const BORNES = { latMin: -90, latMax: 90, lonMin: -180, lonMax: 180 };

export const SOURCES = { gps: "gps", main: "main" };

export const positionValide = (lat, lon) =>
  Number.isFinite(lat) && Number.isFinite(lon)
  && lat >= BORNES.latMin && lat <= BORNES.latMax
  && lon >= BORNES.lonMin && lon <= BORNES.lonMax
  /* (0, 0) est un point dans l'Atlantique, au large du Ghana. C'est
     aussi ce que vaut une paire de coordonnées qu'on a oublié de
     remplir. Le vrai (0, 0) n'intéresse personne ; la valeur par
     défaut, elle, mettrait une boutique en pleine mer. */
  && !(lat === 0 && lon === 0);

/* ─── CE QUE LE NAVIGATEUR RÉPOND QUAND ÇA RATE ───

   Les messages d'origine sont en anglais et ne disent pas quoi faire.
   Celui qui est debout devant une boutique, au soleil, doit lire une
   phrase qui lui dit s'il peut réessayer ou s'il doit passer à la
   main. */
export const ERREURS_GEOLOC = {
  1: "Tu as refusé l'accès à ta position. Autorise-le dans les réglages "
   + "du navigateur, ou place la boutique à la main sur la carte.",
  2: "Ta position n'a pas pu être trouvée. Sors du bâtiment si tu peux, "
   + "ou place la boutique à la main sur la carte.",
  3: "La recherche a pris trop de temps. Réessaie, ou place la boutique "
   + "à la main sur la carte.",
};
export const MESSAGE_SANS_GPS =
  "Cet appareil ne sait pas donner sa position. Place la boutique à la main sur la carte.";

export const messageGeoloc = (erreur) =>
  ERREURS_GEOLOC[erreur?.code] || "La position n'a pas pu être lue. "
  + "Place la boutique à la main sur la carte.";

/* ─── À QUEL POINT C'EST PRÉCIS ───

   Le GPS d'un téléphone donne une marge d'erreur en mètres. La taire
   serait malhonnête : marquer une position à 300 m près et l'afficher
   comme un point net laisse croire à une précision qu'on n'a pas.

   Au-delà de 100 m, on prévient. Une boutique n'a pas 100 m de large :
   à cette marge, le point peut tomber chez le voisin d'en face. */
export const PRECISION_DOUTEUSE = 100;

export const resumePrecision = (metres) => {
  if (!Number.isFinite(metres) || metres <= 0) return "";
  const m = Math.round(metres);
  if (m >= PRECISION_DOUTEUSE) return `à ${m} m près — c'est large, vérifie sur la carte`;
  return `à ${m} m près`;
};

/* ─── LIRE LA POSITION D'UNE BOUTIQUE ───
   `null` quand elle n'a jamais été marquée, et c'est le cas de départ
   des 21 boutiques. */
export const positionDe = (b) => {
  const lat = Number(b?.latitude);
  const lon = Number(b?.longitude);
  if (!positionValide(lat, lon)) return null;
  return {
    lat, lon,
    source: b?.position_src === SOURCES.main ? SOURCES.main : SOURCES.gps,
    precision: Number.isFinite(Number(b?.position_precision_m))
      ? Number(b.position_precision_m) : null,
    le: b?.position_le || null,
  };
};

export const LIBELLE_SOURCE = {
  gps: "relevée sur place",
  main: "placée à la main",
};

/* ─── DEMANDER SA POSITION AU TÉLÉPHONE ───

   `enableHighAccuracy` allume le vrai GPS plutôt que de se contenter
   des antennes : on est devant la boutique, on veut le mètre, pas le
   quartier.

   `timeout` à 20 s et non 5 : un GPS qui démarre à froid, dehors, met
   couramment quinze secondes à accrocher. Trop court, on abandonne
   juste avant d'y arriver.

   `maximumAge: 0` interdit de resservir une position d'il y a dix
   minutes — celle de la boutique précédente, par exemple. C'est
   exactement l'erreur qui ne se voit pas. */
export const OPTIONS_GEOLOC = { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 };

export const obtenirPosition = (geo) => new Promise((resoudre, rejeter) => {
  if (!geo || typeof geo.getCurrentPosition !== "function") {
    rejeter(new Error(MESSAGE_SANS_GPS));
    return;
  }
  geo.getCurrentPosition(
    (p) => {
      const lat = p?.coords?.latitude;
      const lon = p?.coords?.longitude;
      if (!positionValide(lat, lon)) {
        rejeter(new Error("La position reçue n'a aucun sens. Réessaie."));
        return;
      }
      resoudre({ lat, lon, precision: Number(p?.coords?.accuracy) || null });
    },
    (e) => rejeter(new Error(messageGeoloc(e))),
    OPTIONS_GEOLOC,
  );
});
