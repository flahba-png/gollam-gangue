// ============================================================
// CONFIGURATION BUSINESS — À PERSONNALISER
// ============================================================

// Email du propriétaire de la plateforme : affiche l'onglet Admin.
// Lu UNIQUEMENT depuis l'environnement (.env en local, variable d'environnement
// chez l'hébergeur). Aucun repli en dur : le bundle publié est lisible par tous,
// et une adresse personnelle écrite dans le code s'y retrouve en clair.
// Si la variable manque, l'onglet Admin disparaît — mais RIEN n'est exposé :
// la vraie protection est la policy RLS "abonnement_admin" côté Supabase, qui
// compare l'email du jeton. Il suffit de remettre la variable pour retrouver
// l'accès.
export const ADMIN_EMAIL = (import.meta.env.VITE_ADMIN_EMAIL || "").toLowerCase();
if (!ADMIN_EMAIL && import.meta.env.DEV) {
  console.warn("VITE_ADMIN_EMAIL absent : l'onglet Admin restera masqué.");
}

// Numéro WhatsApp (format international, sans +) où les commerçants te contactent pour payer
export const ADMIN_WHATSAPP = "2250769691415";

// Numéros Mobile Money où recevoir les paiements (affichés sur le paywall)
export const PAIEMENT_INFOS = {
  wave: "07 69 69 14 15",
  orange: "07 69 69 14 15",
};

// Tarif de l'abonnement
export const PRIX_ABONNEMENT = 18000; // FCFA / mois
export const PRIX_ABONNEMENT_ANNUEL = 180000; // FCFA / an (2 mois offerts vs 12 x mensuel)
// 60 jours : un commerçant met plusieurs semaines rien qu'à saisir son stock.
// Un essai trop court se termine avant qu'il ait vu la valeur de l'app.
export const DUREE_ESSAI_JOURS = 60;
