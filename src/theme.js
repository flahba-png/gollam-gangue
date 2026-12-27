// ==========================================
// IDENTITÉ VISUELLE — tout est centralisé ici
// ==========================================

// Thème clair (identité principale) : vert profond, fond très clair, cartes blanches
const CLAIR = {
  // surface2 = conteneur neutre (champs, lignes, puces). Volontairement GRIS :
  // le vert reste un signal, jamais un fond.
  bg: "#F5F7F6", surface: "#FFFFFF", surface2: "#F0F2F1", border: "#E8EBE9",
  green: "#0B3A31",          // vert principal (marque, actions) = LE VERT DU LOGO
  vertClair: "#E6F4EC",      // pastilles, éléments actifs
  positif: "#1E8A5A", red: "#D93838", yellow: "#E0A100", blue: "#0B3A31",
  text: "#1A1A1A", muted: "#8A8F8C", purple: "#0B3A31",
  /* TEINTES DES GRAPHIQUES — voir le commentaire sous SOMBRE. */
  serie: ["#0B3A31", "#1E8A5A", "#E0A100", "#C2571A", "#D93838", "#8A8F8C"],
};
// Thème sombre (toujours disponible via Mon compte)
const SOMBRE = {
  bg: "#0E1512", surface: "#17201C", surface2: "#222824", border: "#27332C",
  green: "#3FBF85",
  vertClair: "#1B3A2B",
  positif: "#3FBF85", red: "#FB6F6F", yellow: "#F5C451", blue: "#3FBF85",
  text: "#EAF0ED", muted: "#8A9691", purple: "#3FBF85",
  serie: ["#3FBF85", "#7FD4A8", "#F5C451", "#E8913F", "#FB6F6F", "#8A9691"],
};

/* POURQUOI UNE PALETTE À PART POUR LES GRAPHIQUES.

   Le thème est monochrome exprès : le vert est la marque, et `blue`,
   `purple` et `green` valent LA MÊME COULEUR dans les deux palettes. Pour
   un bouton c'est voulu. Pour un anneau de répartition, c'est un bug :
   trois parts identiques, impossibles à distinguer. Constaté le 22 déc.
   2026 en écrivant l'écran des graphiques.

   `serie` donne donc six teintes réellement différentes, choisies pour
   rester dans la famille de la marque. Elles se distinguent aussi par leur
   CLARTÉ, pas seulement par leur teinte : un daltonien les sépare quand
   même, et elles tiennent sur un écran de téléphone en plein soleil.

   Ne pas s'en servir pour des boutons ou des fonds : c'est la palette des
   données, et elle n'a pas de sens de « signal » (vert = bien, rouge =
   mal). Ici une couleur ne dit qu'une chose : « part numéro trois ». */

// Dégradé des en-têtes
/* Dégradé des en-têtes. La fin est #14624A, pas #1E8A5A, et ce n'est pas
   une question de goût : les en-têtes portent du TEXTE BLANC, et blanc sur
   #1E8A5A ne donne que 4,34 de contraste — sous le seuil de lisibilité de
   4,5. Le bord droit de chaque en-tête était donc légèrement illisible,
   depuis toujours, et c'est précisément la zone qui se délave au soleil
   devant une boutique. Avec #14624A le pire point remonte à 7,30.
   Le saut de clarté reste à x2,8, contre x2,3 avant : personne ne verra
   de rupture, le dégradé est juste plus profond. */
export const DEGRADE = "linear-gradient(135deg, #0B3A31 0%, #14624A 100%)";

/* La couleur que le téléphone peint DERRIÈRE l'heure et la batterie.
   C'est le début du dégradé ci-dessus, parce que c'est l'en-tête qui
   touche cette zone — jamais le fond de page. Voir appliquerTheme. */
export const COULEUR_BARRE_SYSTEME = "#0B3A31";

// Arrondis, ombres et espacements — une seule échelle pour toute l'app
export const R = { petit: 8, carte: 16, bouton: 12, pastille: 999, champ: 12 };
// Échelle typographique : 5 tailles, pas de sur-mesure
export const TAILLES = { hero: 34, gros: 20, moyen: 16, texte: 13, petit: 11 };
export const OMBRE = {
  douce: "0 4px 12px rgba(0,0,0,0.06)",
  carte: "0 4px 12px rgba(0,0,0,0.06)",
  haut: "0 -4px 12px rgba(0,0,0,0.06)",
  header: "0 4px 16px rgba(11,58,49,0.18)",
};
export const ESP = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };

// Style de carte unique : blanc, sans bordure, ombre douce, coins 16px.
// C'est une fonction (pas un objet figé) pour suivre le changement de thème.
export const styleCarte = (extra = {}) => ({
  background: C.surface, borderRadius: R.carte, boxShadow: OMBRE.carte, border: "none", ...extra,
});

export const PALETTES = { sombre: SOMBRE, clair: CLAIR };
// L'ancienne version enregistrait « sombre » automatiquement, même sans choix de
// l'utilisateur. On bascule donc tout le monde une seule fois sur la nouvelle
// identité claire ; après ça, le choix fait dans Mon compte est respecté.
const CLE_MIGRATION = "gollam_theme_v2";
export const themeActuel = () => {
  try {
    if (!localStorage.getItem(CLE_MIGRATION)) {
      localStorage.setItem(CLE_MIGRATION, "1");
      localStorage.setItem("gangue_theme", "clair");
      return "clair";
    }
    return localStorage.getItem("gangue_theme") === "sombre" ? "sombre" : "clair";
  } catch { return "clair"; }
};

// C est un objet vivant : on mute ses valeurs au changement de thème.
// Les styles inline (recalculés à chaque rendu) reflètent alors le thème courant.
export const C = { ...CLAIR };

export const appliquerTheme = (nom) => {
  Object.assign(C, PALETTES[nom] || CLAIR);
  try { localStorage.setItem("gangue_theme", nom); } catch { /* ignore */ }
  if (typeof document !== "undefined") {
    document.documentElement.setAttribute("data-theme", nom);
    /* ─── LA BANDE BLANCHE EN HAUT DE L'ÉCRAN — 27 décembre 2026 ───

       Il y avait ici `meta.setAttribute("content", C.bg)`, et c'était le
       défaut. `theme-color` n'est pas la couleur de la page : c'est celle
       que le système peint DERRIÈRE l'heure et la batterie, au-dessus de
       l'application. En thème clair, C.bg vaut #F5F7F6 — un blanc cassé.
       Le téléphone posait donc une bande blanche juste au-dessus de
       l'en-tête vert.

       Signalé sur les deux téléphones du patron : « une bande blanche
       au-dessus du vert », dégradée sur l'iPhone, franche sur l'Android.
       Et seulement une fois l'application INSTALLÉE — dans un onglet de
       navigateur, cette zone appartient au navigateur, pas à nous.

       index.html annonçait pourtant le bon vert. Cette ligne l'écrasait
       au chargement, ce qui rendait le défaut invisible dans le fichier
       où on pensait à le chercher.

       La zone qui touche la barre système, c'est l'EN-TÊTE, et il est
       vert dans les deux thèmes. C'est donc lui qu'on annonce. */
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", COULEUR_BARRE_SYSTEME);
  }
};

// Applique le thème enregistré dès le chargement
appliquerTheme(themeActuel());

// ==========================================
// DEVISES (Franc CFA par défaut + autres devises africaines)
// ==========================================
export const DEVISES = [
  { code: "XOF", symbole: "F", nom: "Franc CFA Ouest (XOF)" },
  { code: "XAF", symbole: "FCFA", nom: "Franc CFA Central (XAF)" },
  { code: "GNF", symbole: "FG", nom: "Franc guinéen (GNF)" },
  { code: "GHS", symbole: "₵", nom: "Cedi ghanéen (GHS)" },
  { code: "NGN", symbole: "₦", nom: "Naira nigérian (NGN)" },
  { code: "CDF", symbole: "FC", nom: "Franc congolais (CDF)" },
  { code: "KES", symbole: "KSh", nom: "Shilling kényan (KES)" },
  { code: "ZAR", symbole: "R", nom: "Rand sud-africain (ZAR)" },
  { code: "MAD", symbole: "DH", nom: "Dirham marocain (MAD)" },
  { code: "DZD", symbole: "DA", nom: "Dinar algérien (DZD)" },
  { code: "TND", symbole: "DT", nom: "Dinar tunisien (TND)" },
  { code: "EGP", symbole: "£", nom: "Livre égyptienne (EGP)" },
  { code: "RWF", symbole: "FRw", nom: "Franc rwandais (RWF)" },
  { code: "USD", symbole: "$", nom: "Dollar US (USD)" },
  { code: "EUR", symbole: "€", nom: "Euro (EUR)" },
];

const DEVISE_KEY = "gangue_devise";
const deviseStockee = () => { try { return localStorage.getItem(DEVISE_KEY); } catch { return null; } };
export let DEVISE = DEVISES.find(d => d.code === deviseStockee()) || DEVISES[0];
export const appliquerDevise = (code) => {
  DEVISE = DEVISES.find(d => d.code === code) || DEVISES[0];
  try { localStorage.setItem(DEVISE_KEY, DEVISE.code); } catch { /* ignore */ }
};

// nb = nombre brut (sans devise) ; fmt = montant avec le symbole de la devise active
export const nb = (n) => Number(n || 0).toLocaleString("fr-FR");
export const fmt = (n) => `${nb(n)} ${DEVISE.symbole}`;
export const today = () => new Date().toLocaleDateString("fr-FR");
export const todayISO = () => new Date().toISOString().split("T")[0];
export const heure = () => new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

// Conversions entre la date métier saisie (ISO aaaa-mm-jj, celle des champs
// <input type="date">) et l'affichage/stockage français jj/mm/aaaa.
export const isoVersFr = (iso) => {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return today();
  const [a, m, j] = iso.split("-");
  return `${j}/${m}/${a}`;
};
export const frVersIso = (fr) => {
  if (!fr || !/^\d{2}\/\d{2}\/\d{4}$/.test(fr)) return "";
  const [j, m, a] = fr.split("/");
  return `${a}-${m}-${j}`;
};

// Seuil (en jours) au-delà duquel une créance est considérée "en retard"
export const SEUIL_RETARD = 30;

// Âge en jours d'un enregistrement.
// La DATE MÉTIER (celle que la boutique a saisie) passe avant created_at :
// une vente du samedi enregistrée le lundi doit vieillir depuis le samedi,
// pas depuis l'instant où quelqu'un l'a tapée.
export const ageEnJours = (rec) => {
  let d = null;
  if (rec?.date && /^\d{2}\/\d{2}\/\d{4}$/.test(rec.date)) {
    const [j, m, a] = rec.date.split("/");
    d = new Date(`${a}-${m}-${j}T12:00:00`);
  } else if (rec?.date_iso && /^\d{4}-\d{2}-\d{2}$/.test(rec.date_iso)) {
    d = new Date(`${rec.date_iso}T12:00:00`);
  } else if (rec?.created_at) d = new Date(rec.created_at);
  if (!d || isNaN(d.getTime())) return 0;
  return Math.max(0, Math.floor((Date.now() - d.getTime()) / 86400000));
};

// ==========================================
// MODES DE PAIEMENT
// Wave, Orange Money, MTN et Moov existent dans toute l'Afrique de l'Ouest :
// la liste sert aussi bien au Mali ou au Burkina qu'en Côte d'Ivoire.
// ==========================================
export const MODES_PAIEMENT = [
  { id: "especes", label: "Espèces", emoji: "💵", color: "#00A884" },
  { id: "wave", label: "Wave", emoji: "🌊", color: "#1DC8FF" },
  { id: "orange", label: "Orange Money", emoji: "🟠", color: "#FF7900" },
  { id: "mtn", label: "MTN MoMo", emoji: "🟡", color: "#FFCC00" },
  { id: "moov", label: "Moov Money", emoji: "🔵", color: "#0066CC" },
];

export const modePaiement = (id) =>
  MODES_PAIEMENT.find((m) => m.id === id) || MODES_PAIEMENT[0];

// Répartition d'un mouvement par mode de paiement.
// Paiement mixte → h.paiements ({especes:1000, wave:1000}) ; sinon tout sur le mode unique.
export const repartitionPaiement = (h) => {
  if (h && h.paiements && typeof h.paiements === "object") return h.paiements;
  return { [(h && h.mode_paiement) || "especes"]: (h && h.montant) || 0 };
};

// ==========================================
// TÉLÉPHONE & WHATSAPP
// ==========================================
// Pays de la boutique. Sert à savoir quel indicatif mettre devant un numéro
// local, pour WhatsApp et les SMS. Avant, l'app forçait 225 pour tout le monde :
// un commerçant malien qui tapait 8 chiffres voyait son client joint en
// Côte d'Ivoire. `longueurs` = nombre de chiffres d'un numéro local du pays.
export const PAYS_DISPO = [
  { code: "CI", nom: "Côte d'Ivoire", drapeau: "🇨🇮", indicatif: "225", longueurs: [10] },
  { code: "ML", nom: "Mali",          drapeau: "🇲🇱", indicatif: "223", longueurs: [8] },
  { code: "BF", nom: "Burkina Faso",  drapeau: "🇧🇫", indicatif: "226", longueurs: [8] },
  { code: "SN", nom: "Sénégal",       drapeau: "🇸🇳", indicatif: "221", longueurs: [9] },
  { code: "GN", nom: "Guinée",        drapeau: "🇬🇳", indicatif: "224", longueurs: [9] },
  { code: "NE", nom: "Niger",         drapeau: "🇳🇪", indicatif: "227", longueurs: [8] },
  { code: "TG", nom: "Togo",          drapeau: "🇹🇬", indicatif: "228", longueurs: [8] },
  { code: "BJ", nom: "Bénin",         drapeau: "🇧🇯", indicatif: "229", longueurs: [10, 8] },
  { code: "MR", nom: "Mauritanie",    drapeau: "🇲🇷", indicatif: "222", longueurs: [8] },
  { code: "GW", nom: "Guinée-Bissau", drapeau: "🇬🇼", indicatif: "245", longueurs: [9, 7] },
  { code: "SL", nom: "Sierra Leone",  drapeau: "🇸🇱", indicatif: "232", longueurs: [8] },
  { code: "LR", nom: "Liberia",       drapeau: "🇱🇷", indicatif: "231", longueurs: [9, 8] },
  { code: "GH", nom: "Ghana",         drapeau: "🇬🇭", indicatif: "233", longueurs: [9] },
  { code: "NG", nom: "Nigeria",       drapeau: "🇳🇬", indicatif: "234", longueurs: [10] },
  { code: "CM", nom: "Cameroun",      drapeau: "🇨🇲", indicatif: "237", longueurs: [9] },
  { code: "TD", nom: "Tchad",         drapeau: "🇹🇩", indicatif: "235", longueurs: [8] },
  { code: "CF", nom: "Centrafrique",  drapeau: "🇨🇫", indicatif: "236", longueurs: [8] },
  { code: "GA", nom: "Gabon",         drapeau: "🇬🇦", indicatif: "241", longueurs: [9, 8] },
  { code: "CG", nom: "Congo",         drapeau: "🇨🇬", indicatif: "242", longueurs: [9] },
  { code: "CD", nom: "RD Congo",      drapeau: "🇨🇩", indicatif: "243", longueurs: [9] },
  { code: "RW", nom: "Rwanda",        drapeau: "🇷🇼", indicatif: "250", longueurs: [9] },
  { code: "KE", nom: "Kenya",         drapeau: "🇰🇪", indicatif: "254", longueurs: [9] },
  { code: "MA", nom: "Maroc",         drapeau: "🇲🇦", indicatif: "212", longueurs: [9] },
  { code: "DZ", nom: "Algérie",       drapeau: "🇩🇿", indicatif: "213", longueurs: [9] },
  { code: "TN", nom: "Tunisie",       drapeau: "🇹🇳", indicatif: "216", longueurs: [8] },
  { code: "FR", nom: "France",        drapeau: "🇫🇷", indicatif: "33",  longueurs: [9] },
];

const PAYS_KEY = "gangue_pays";
const paysStocke = () => { try { return localStorage.getItem(PAYS_KEY); } catch { return null; } };
// Défaut : Côte d'Ivoire, pour ne rien changer aux comptes déjà en place.
export let PAYS = PAYS_DISPO.find(p => p.code === paysStocke()) || PAYS_DISPO[0];
export const appliquerPays = (code) => {
  PAYS = PAYS_DISPO.find(p => p.code === code) || PAYS_DISPO[0];
  try { localStorage.setItem(PAYS_KEY, PAYS.code); } catch { /* ignore */ }
  return PAYS;
};

// Normalise un numéro au format international (chiffres, sans +) pour wa.me.
// L'indicatif ajouté est celui du pays choisi dans Mon compte, plus jamais 225 en dur.
// `pays` n'est là que pour les tests ; l'app utilise le pays enregistré.
export const normaliserTel = (tel, pays) => {
  if (!tel) return "";
  const brut = String(tel).trim();
  const n = brut.replace(/[^\d]/g, "");
  if (!n) return "";
  if (brut.startsWith("+")) return n;           // international explicite (+223...)
  if (n.startsWith("00")) return n.slice(2);     // 00 = préfixe international
  const p = pays || PAYS;
  const ind = p.indicatif;
  // Déjà l'indicatif du pays devant, et la longueur colle : rien à ajouter.
  if (n.startsWith(ind) && p.longueurs.includes(n.length - ind.length)) return n;
  // Longueur d'un numéro local du pays : on met l'indicatif.
  if (p.longueurs.includes(n.length)) return ind + n;
  // Plus long qu'un numéro local : on suppose qu'un indicatif y est déjà.
  const maxLocal = Math.max(...p.longueurs);
  return n.length > maxLocal ? n : ind + n;
};

// Lance un appel téléphonique via le composeur natif
export const appeler = (tel) => {
  if (!tel) return;
  const num = String(tel).replace(/[^\d+]/g, "");
  window.location.href = `tel:${num}`;
};

// Envoie un SMS pré-rempli (pour ceux qui n'ont pas WhatsApp) — marche à l'international
export const envoyerSMS = (tel, message) => {
  const num = "+" + normaliserTel(tel);
  // ?&body= maximise la compatibilité iOS + Android
  window.location.href = `sms:${num}?&body=${encodeURIComponent(message)}`;
};

// Ouvre WhatsApp avec un message pré-rempli
export const envoyerWhatsApp = (tel, message) => {
  const num = normaliserTel(tel);
  const url = num
    ? `https://wa.me/${num}?text=${encodeURIComponent(message)}`
    : `https://wa.me/?text=${encodeURIComponent(message)}`;
  window.open(url, "_blank");
};

// Étiquette de jour pour le fil de discussion, à la manière de WhatsApp :
// "Aujourd'hui", "Hier", puis le jour nommé dans la semaine écoulée, et la
// date complète au-delà. Sans elle, un message de mardi et un de ce matin
// se suivent avec la même heure affichée et plus rien ne les distingue.
export const etiquetteJour = (iso) => {
  // new Date(null) ne vaut PAS une date invalide : il vaut le 1er janvier
  // 1970. Sans ce garde-fou, un message sans date affichait "01 janvier 1970".
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d)) return "";
  const jour = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const ecart = Math.round((jour(new Date()) - jour(d)) / 86400000);
  if (ecart === 0) return "Aujourd'hui";
  if (ecart === 1) return "Hier";
  if (ecart > 1 && ecart < 7) {
    const nom = d.toLocaleDateString("fr-FR", { weekday: "long" });
    return nom.charAt(0).toUpperCase() + nom.slice(1);
  }
  return d.toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" });
};

// Deux instants tombent-ils le même jour ?
export const memeJour = (a, b) => {
  if (!a || !b) return false;
  const x = new Date(a), y = new Date(b);
  if (isNaN(x) || isNaN(y)) return false;
  return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate();
};
