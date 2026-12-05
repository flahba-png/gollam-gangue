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

// Tarif de l'abonnement — la grille vit dans plans.js, qui en est la seule
// source de vérité. Le prix n'est plus un montant unique : il dépend du nombre
// de boutiques (5 000 F chacune, plafonné à 25 000 F).
export { DUREE_ESSAI_JOURS, prixMensuel, prixAnnuel } from "./plans";
