/* ════════════════════════════════════════════════════════════
   SIGNALER UN PROBLÈME — 31 décembre 2026

   Jusqu'ici, le support était un numéro écrit dans l'écran Compte. Un
   défaut arrivait donc par appel ou par message, en mots, sans
   contexte — et il fallait reconstituer quel écran, quelle boutique,
   et surtout QUELLE VERSION.

   Cette dernière est la plus coûteuse. La PWA télécharge à la première
   ouverture et sert à la deuxième : un commerçant qui n'a pas rouvert
   deux fois signale un défaut DÉJÀ CORRIGÉ. Sans la version, on
   recherche un bug qui n'existe plus.

   Ce fichier ne fait que PRÉPARER le message. Il n'envoie rien, ne lit
   aucune donnée de vente, et n'écrit nulle part.

   CE QUI N'Y ENTRE JAMAIS : le nom de la boutique, l'adresse e-mail, le
   nom d'un client, un montant. Seulement les huit premiers caractères
   de l'identifiant — assez pour retrouver la boutique dans l'écran
   Contrôle, et rien d'autre. Un message WhatsApp se transfère d'un
   téléphone à l'autre sans qu'on y pense, et il y a 21 boutiques dont
   les données ne regardent personne.
   ════════════════════════════════════════════════════════════ */

/* Les noms que le commerçant voit, pas les identifiants du code. Un
   « bons_commande » dans un message ne veut rien dire pour lui, et il
   ne pourra pas confirmer que c'est bien là qu'il était. */
const ECRANS = {
  dashboard: "Accueil", saisie: "Ventes", credits: "Crédits",
  documents: "Documents", promotions: "Promotions", stock: "Stock",
  entrees: "Entrées de stock", sorties: "Sorties de stock",
  transferts: "Transferts", inventaire: "Inventaire", tranches: "Tranches",
  taxes: "Taxes", fournisseurs: "Fournisseurs", bons_commande: "Bons de commande",
  factures_fourn: "Factures fournisseurs", dettes_fourn: "Dettes fournisseurs",
  chat: "Messages", equipe: "Équipe", historique: "Rapports",
  caisse: "Caisse", journal: "Journal", admin: "Contrôle", compte: "Mon profil",
};

export const nomEcran = (id) => ECRANS[id] || String(id || "—");

/* LA VERSION SERVIE, LUE SUR LA PAGE ELLE-MÊME.

   Le nom du fichier d'entrée porte l'empreinte du build
   (index-Bs7aGsqM.js) : c'est exactement ce qu'on compare au build
   local pour vérifier un déploiement. On le lit dans la balise que
   Vite pose, plutôt que d'inventer un numéro de version qu'il faudrait
   penser à incrémenter — un numéro qu'on oublie de changer ment, une
   empreinte ne ment jamais. */
export const versionServie = (doc) => {
  try {
    const d = doc || (typeof document !== "undefined" ? document : null);
    if (!d) return "inconnue";
    const s = d.querySelector('script[src*="/assets/index-"]');
    const m = (s?.getAttribute("src") || "").match(/index-[A-Za-z0-9_-]+/);
    return m ? m[0] : "inconnue";
  } catch { return "inconnue"; }
};

/* Installée ou ouverte dans le navigateur : la différence explique une
   bonne partie des « ça ne se met pas à jour ». */
export const modeAffichage = (win) => {
  try {
    const w = win || (typeof window !== "undefined" ? window : null);
    if (!w) return "inconnu";
    if (w.navigator?.standalone) return "installée";
    return w.matchMedia?.("(display-mode: standalone)")?.matches ? "installée" : "navigateur";
  } catch { return "inconnu"; }
};

export const idCourt = (id) => String(id || "").slice(0, 8) || "—";

/* Le message prêt à envoyer. Le commerçant écrit sa phrase à la fin :
   l'invitation est donc la DERNIÈRE ligne, pour qu'il tape juste après
   sans avoir à faire défiler ni à se placer au milieu du texte. */
export const messageSignalement = ({
  ecran, boutiqueId, version, mode, description = "",
} = {}) => {
  const lignes = [
    "🛠️ *PROBLÈME SUR GOLLAM*",
    "",
    `Écran : ${nomEcran(ecran)}`,
    `Boutique : ${idCourt(boutiqueId)}`,
    `Version : ${version || "inconnue"}`,
    `Ouverte : ${mode || "inconnu"}`,
    "",
    "— — —",
    description.trim() || "Décris ici ce que tu as vu 👇",
  ];
  return lignes.join("\n");
};
