// ============================================================
// NOTIFICATIONS — avertir quand un message arrive
// ============================================================
//
// Trois niveaux, du plus fiable au moins fiable :
//
//   1. Le compteur sur l'onglet — marche toujours, même hors connexion.
//   2. Le bandeau dans l'app — marche quand l'app est ouverte.
//   3. La notification du téléphone — marche quand l'app est ouverte mais que
//      le commerçant regarde ailleurs (autre onglet, écran verrouillé selon le
//      navigateur). Demande son autorisation.
//
// Ce que ça ne fait PAS : prévenir quand l'application est complètement fermée.
// Cela demande un service de push (clés VAPID + serveur qui envoie), que Gollam
// n'a pas. Promettre une alerte qui n'arrive jamais serait pire que rien.

const CLE_LUS = "gollam_messages_lus_";

// On teste la VALEUR, pas la clé : `"Notification" in window` reste vrai
// quand la clé existe mais ne contient rien, et lire .permission plante.
const dispo = () => typeof window !== "undefined"
  && typeof window.Notification === "function";

export const autorisationNotifs = () => (dispo() ? Notification.permission : "unsupported");

// À n'appeler que sur un geste du commerçant : un navigateur refuse une demande
// d'autorisation qui ne suit pas un clic, et refuser une fois ferme la porte.
export const demanderNotifications = async () => {
  if (!dispo()) return "unsupported";
  if (Notification.permission !== "default") return Notification.permission;
  try { return await Notification.requestPermission(); } catch { return "denied"; }
};

// On ne notifie que si le commerçant regarde ailleurs. Une notification système
// par-dessus l'écran qu'il a sous les yeux est une gêne, pas un service.
export const notifier = (titre, corps) => {
  if (!dispo() || Notification.permission !== "granted") return false;
  if (typeof document !== "undefined" && document.visibilityState === "visible") return false;
  try {
    new Notification(titre, { body: corps, icon: "/icon-192.png", tag: "gollam-message" });
    return true;
  } catch { return false; }
};

// Date du dernier message lu dans une boutique. En localStorage plutôt qu'en
// base : c'est propre à cet appareil, ça ne vaut pas un aller-retour réseau,
// et ça évite une migration.
export const dernierLu = (boutiqueId) => {
  if (!boutiqueId) return null;
  try { return localStorage.getItem(CLE_LUS + boutiqueId); } catch { return null; }
};

export const marquerLu = (boutiqueId, quand = new Date().toISOString()) => {
  if (!boutiqueId) return;
  try { localStorage.setItem(CLE_LUS + boutiqueId, quand); } catch { /* navigation privée */ }
};

// Messages non lus parmi ceux reçus. Les siens ne comptent jamais.
export const compterNonLus = (messages, boutiqueId, monId) => {
  const repere = dernierLu(boutiqueId);
  return (messages || []).filter(m =>
    m.expediteur_id !== monId && (!repere || m.created_at > repere)
  ).length;
};

// Ce qu'on affiche d'un message dans un bandeau ou une notification.
// Tous les messages ne sont pas du texte : une photo du stock ou un vocal
// arrivent avec `texte` vide. « Nouveau message » ne dirait rien — autant
// annoncer ce que c'est, le commerçant saura s'il doit s'interrompre.
const MEDIAS = {
  image: "a envoyé une photo",
  video: "a envoyé une vidéo",
  audio: "a envoyé un vocal",
};

export const apercuMessage = (m) => {
  const texte = String(m?.texte || "").trim();
  if (texte) return texte.length > 80 ? texte.slice(0, 80) + "…" : texte;
  if (m?.media_url) {
    const type = String(m.media_type || "").split("/")[0];
    return MEDIAS[type] || "a envoyé un fichier";
  }
  return "Nouveau message";
};
