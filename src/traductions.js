// ============================================================
// TRADUCTIONS — remplis les colonnes bm (bambara) et ff (peulh)
// Laisse vide ("") pour afficher le français par défaut.
// Format : clef: { fr, en, bm, ff }
// ============================================================
export const TRADUCTIONS = {
  // ---- Navigation ----
  accueil:      { fr: "Accueil",     en: "Home",       bm: "", ff: "" },
  saisie:       { fr: "Saisie",      en: "Entry",      bm: "", ff: "" },
  vendre:       { fr: "Vendre",      en: "Sell",       bm: "", ff: "" },
  transferts:   { fr: "Transferts",  en: "Transfers",  bm: "", ff: "" },
  historique:   { fr: "Historique",  en: "History",    bm: "", ff: "" },
  stock:        { fr: "Stock",       en: "Stock",      bm: "", ff: "" },
  /* « À COMMANDER », PAS « À RACHETER » — 24 décembre 2026.

     Mot du patron. « Racheter » dit qu'on a déjà eu la marchandise
     et qu'on la reprend ; « commander » dit le geste qu'on fait
     vraiment, et c'est celui qui mène au bon de commande. La clé
     reste `reassort` : renommer une clé de traduction casserait les
     autres langues sans rien apporter. */
  reassort:     { fr: "À commander",   en: "Restock",    bm: "", ff: "" },
  credits:      { fr: "Crédits",     en: "Credit",     bm: "", ff: "" },
  clients:      { fr: "Clients",     en: "Customers",  bm: "", ff: "" },
  documents:    { fr: "Documents",   en: "Documents",  bm: "", ff: "" },
  chat:         { fr: "Chat",        en: "Chat",       bm: "", ff: "" },
  equipe:       { fr: "Équipe",      en: "Team",       bm: "", ff: "" },
  caisse:       { fr: "Caisse",      en: "Till",       bm: "", ff: "" },
  inventaire:   { fr: "Inventaire",  en: "Inventory",  bm: "", ff: "" },
  stats:        { fr: "Stats",       en: "Stats",      bm: "", ff: "" },
  admin:        { fr: "Admin",       en: "Admin",      bm: "", ff: "" },
  plus:         { fr: "Plus",        en: "More",       bm: "", ff: "" },

  // ---- Connexion ----
  connexion:    { fr: "Connexion",       en: "Sign in",        bm: "", ff: "" },
  inscription:  { fr: "Inscription",     en: "Sign up",        bm: "", ff: "" },
  se_connecter: { fr: "Se connecter",    en: "Sign in",        bm: "", ff: "" },
  creer_compte: { fr: "Créer mon compte", en: "Create account", bm: "", ff: "" },
  email:        { fr: "Email",           en: "Email",          bm: "", ff: "" },
  mot_de_passe: { fr: "Mot de passe",    en: "Password",       bm: "", ff: "" },
  mdp_oublie:   { fr: "Mot de passe oublié ?", en: "Forgot password?", bm: "", ff: "" },
  proprietaire: { fr: "Propriétaire",    en: "Owner",          bm: "", ff: "" },
  employe:      { fr: "Employé",         en: "Employee",       bm: "", ff: "" },

  // ---- Actions communes ----
  enregistrer:  { fr: "Enregistrer",   en: "Save",      bm: "", ff: "" },
  annuler:      { fr: "Annuler",       en: "Cancel",    bm: "", ff: "" },
  ajouter:      { fr: "Ajouter",       en: "Add",       bm: "", ff: "" },
  supprimer:    { fr: "Supprimer",     en: "Delete",    bm: "", ff: "" },
  rechercher:   { fr: "Rechercher",    en: "Search",    bm: "", ff: "" },
  total:        { fr: "Total",         en: "Total",     bm: "", ff: "" },
  vente:        { fr: "Vente",         en: "Sale",      bm: "", ff: "" },
  depense:      { fr: "Dépense",       en: "Expense",   bm: "", ff: "" },
  credit:       { fr: "Crédit",        en: "Credit",    bm: "", ff: "" },

  // ---- Compte / paramètres ----
  mon_compte:   { fr: "Mon compte",    en: "My account", bm: "", ff: "" },
  parametres:   { fr: "Paramètres",    en: "Settings",   bm: "", ff: "" },
  theme:        { fr: "Thème",         en: "Theme",      bm: "", ff: "" },
  langue:       { fr: "Langue",        en: "Language",   bm: "", ff: "" },
  aide:         { fr: "Aide & FAQ",    en: "Help & FAQ", bm: "", ff: "" },
  deconnexion:  { fr: "Se déconnecter", en: "Log out",   bm: "", ff: "" },
  sombre:       { fr: "Sombre",        en: "Dark",       bm: "", ff: "" },
  clair:        { fr: "Clair",         en: "Light",      bm: "", ff: "" },

  // ---- Saisie / vente ----
  reception_stock: { fr: "Réception stock", en: "Receive stock", bm: "", ff: "" },
  produit:         { fr: "Produit",         en: "Product",       bm: "", ff: "" },
  nouveau_produit: { fr: "Nouveau produit...", en: "New product...", bm: "", ff: "" },
  choisir_produit: { fr: "— Choisir un produit —", en: "— Choose a product —", bm: "", ff: "" },
  quantite:        { fr: "Quantité",        en: "Quantity",      bm: "", ff: "" },
  prix_achat:      { fr: "Prix achat",      en: "Buy price",     bm: "", ff: "" },
  prix_vente:      { fr: "Prix vente",      en: "Sell price",    bm: "", ff: "" },
  prix_unitaire:   { fr: "Prix unit.",      en: "Unit price",    bm: "", ff: "" },
  ajouter_article: { fr: "Ajouter un article", en: "Add an item", bm: "", ff: "" },
  panier:          { fr: "Panier",          en: "Cart",          bm: "", ff: "" },
  remise:          { fr: "Remise",          en: "Discount",      bm: "", ff: "" },
  net_a_payer:     { fr: "Net à payer",     en: "Net to pay",    bm: "", ff: "" },
  client:          { fr: "Client",          en: "Customer",      bm: "", ff: "" },
  telephone:       { fr: "Téléphone",       en: "Phone",         bm: "", ff: "" },
  avance_versee:   { fr: "Avance versée",   en: "Down payment",  bm: "", ff: "" },
  reste:           { fr: "Reste",           en: "Remaining",     bm: "", ff: "" },
  mode_paiement:   { fr: "Mode de paiement", en: "Payment method", bm: "", ff: "" },
  fournisseur:     { fr: "Fournisseur",     en: "Supplier",      bm: "", ff: "" },
  description:     { fr: "Description",     en: "Description",   bm: "", ff: "" },
  montant:         { fr: "Montant",         en: "Amount",        bm: "", ff: "" },
  enregistrer_vente: { fr: "Enregistrer la vente", en: "Save sale", bm: "", ff: "" },
  enregistrer_credit: { fr: "Enregistrer le crédit", en: "Save credit",   bm: "", ff: "" },

  // ---- Stock ----
  catalogue:       { fr: "Catalogue",       en: "Catalog",       bm: "", ff: "" },
  rechercher_produit: { fr: "Rechercher un produit...", en: "Search a product...", bm: "", ff: "" },
  transferer_stock: { fr: "Transférer du stock vers une autre boutique", en: "Transfer stock to another shop", bm: "", ff: "" },
  valeur:          { fr: "Valeur",          en: "Value",         bm: "", ff: "" },
  marge:           { fr: "Marge",           en: "Margin",        bm: "", ff: "" },

  // ---- Crédits ----
  carnet_credits:  { fr: "Carnet des crédits", en: "Credit book", bm: "", ff: "" },
  aucune_dette:    { fr: "Aucune dette en cours. Tous les clients sont à jour !", en: "No outstanding debt. All customers are up to date!", bm: "", ff: "" },
  encaisser:       { fr: "Encaisser",       en: "Collect",       bm: "", ff: "" },
  somme_recue:     { fr: "Somme reçue...",  en: "Amount received...", bm: "", ff: "" },
  rembourse:       { fr: "Remboursé",       en: "Repaid",        bm: "", ff: "" },

  // ---- Dashboard ----
  chiffre_affaires: { fr: "Total des ventes", en: "Revenue",    bm: "", ff: "" },
  depenses:         { fr: "Dépenses",       en: "Expenses",      bm: "", ff: "" },
  benefice_net:     { fr: "Bénéfice net",   en: "Net profit",    bm: "", ff: "" },
  creances:         { fr: "Créances clients", en: "Receivables", bm: "", ff: "" },
  caisse_par_mode:  { fr: "Caisse par mode de paiement", en: "Cash by payment method", bm: "", ff: "" },
  ventes_7j:        { fr: "Ventes — 7 derniers jours", en: "Sales — last 7 days", bm: "", ff: "" },
  dernieres_operations: { fr: "Dernières opérations", en: "Recent activity", bm: "", ff: "" },
  aucune_operation: { fr: "Aucune opération enregistrée.", en: "No activity yet.", bm: "", ff: "" },

  // ---- Caisse (clôture) ----
  encaissements_jour: { fr: "Encaissements du jour", en: "Today's takings", bm: "", ff: "" },
  comptage_especes:   { fr: "Comptage des espèces", en: "Cash count", bm: "", ff: "" },
  fond_caisse:        { fr: "Argent en caisse au début", en: "Opening float", bm: "", ff: "" },
  ventes_especes:     { fr: "+ Ventes espèces", en: "+ Cash sales", bm: "", ff: "" },
  attendu_caisse:     { fr: "= Ce qui doit être en caisse", en: "= Expected in till", bm: "", ff: "" },
  compte_physique:    { fr: "Compté physiquement", en: "Counted physically", bm: "", ff: "" },
  ecart:              { fr: "Écart", en: "Difference", bm: "", ff: "" },
  cloturer_caisse:    { fr: "Clôturer la caisse", en: "Close the till", bm: "", ff: "" },
  clotures_recentes:  { fr: "Clôtures récentes", en: "Recent closings", bm: "", ff: "" },
  tous_vendeurs:      { fr: "Tous les vendeurs", en: "All sellers", bm: "", ff: "" },

  // ---- Clients ----
  fiches_clients:     { fr: "Fiches clients", en: "Customer records", bm: "", ff: "" },
  rechercher_client:  { fr: "Rechercher un client...", en: "Search a customer...", bm: "", ff: "" },
  appeler:            { fr: "Appeler", en: "Call", bm: "", ff: "" },
  doit:               { fr: "Doit", en: "Owes", bm: "", ff: "" },
  a_jour:             { fr: "À jour", en: "Up to date", bm: "", ff: "" },
  plafond_credit:     { fr: "Limite de crédit", en: "Credit limit", bm: "", ff: "" },
  historique_achat:   { fr: "Historique d'achat", en: "Purchase history", bm: "", ff: "" },

  // ---- Équipe ----
  ajouter_employe:    { fr: "Ajouter un employé", en: "Add an employee", bm: "", ff: "" },
  nom_employe:        { fr: "Nom de l'employé", en: "Employee name", bm: "", ff: "" },
  email_employe:      { fr: "Email de l'employé", en: "Employee email", bm: "", ff: "" },
  vendeur:            { fr: "Vendeur", en: "Seller", bm: "", ff: "" },
  gerant:             { fr: "Gérant", en: "Manager", bm: "", ff: "" },
  caisse_par_vendeur: { fr: "Caisse par vendeur", en: "Takings per seller", bm: "", ff: "" },

  // ---- Transferts ----
  a_receptionner:     { fr: "À réceptionner", en: "To receive", bm: "", ff: "" },
  envoyer_transfert:  { fr: "Envoyer un transfert", en: "Send a transfer", bm: "", ff: "" },
  destination:        { fr: "Destination", en: "Destination", bm: "", ff: "" },
  valider_reception:  { fr: "J'ai bien reçu", en: "Confirm receipt", bm: "", ff: "" },
  refuser:            { fr: "Refuser", en: "Reject", bm: "", ff: "" },
  mes_envois:         { fr: "Mes envois récents", en: "My recent sends", bm: "", ff: "" },

  // ---- Réassort / fournisseurs ----
  commandes_cours:    { fr: "Commandes en cours", en: "Pending orders", bm: "", ff: "" },
  reassort_suggere:   { fr: "À commander bientôt", en: "Suggested restock", bm: "", ff: "" },
  mes_fournisseurs:   { fr: "Mes fournisseurs", en: "My suppliers", bm: "", ff: "" },
  commander_whatsapp: { fr: "Commander via WhatsApp", en: "Order via WhatsApp", bm: "", ff: "" },
  marquer_recue:      { fr: "Marquer reçue", en: "Mark received", bm: "", ff: "" },

  // ---- Inventaire ----
  inventaire_physique:{ fr: "Inventaire physique", en: "Physical inventory", bm: "", ff: "" },
  theorique:          { fr: "Théorique", en: "Theoretical", bm: "", ff: "" },
  compte:             { fr: "Compté", en: "Counted", bm: "", ff: "" },
  ajuster_stock:      { fr: "Ajuster le stock", en: "Adjust stock", bm: "", ff: "" },

  // ---- Stats ----
  benefice_reel:      { fr: "Bénéfice net réel", en: "Real net profit", bm: "", ff: "" },
  taux_marge:         { fr: "Taux de marge", en: "Margin rate", bm: "", ff: "" },
  nb_ventes:          { fr: "Nb ventes", en: "Sales count", bm: "", ff: "" },
  panier_moyen:       { fr: "Panier moyen", en: "Average basket", bm: "", ff: "" },
  palmares:           { fr: "Palmarès", en: "Sales ranking", bm: "", ff: "" },
  plus_vendus:        { fr: "Les plus vendus", en: "Most sold", bm: "", ff: "" },
  plus_rentables:     { fr: "Les plus rentables", en: "Most profitable", bm: "", ff: "" },
  stocks_dormants:    { fr: "Stocks dormants", en: "Dead stock", bm: "", ff: "" },

  // ---- Chat ----
  ecrire_message:     { fr: "Message à l'équipe…", en: "Message the team…", bm: "", ff: "" },
  aucun_message:      { fr: "Aucun message. Écris le premier à ton équipe 👇", en: "No messages. Write the first one 👇", bm: "", ff: "" },

  // ---- Documents ----
  devis:           { fr: "Devis",           en: "Quote",         bm: "", ff: "" },
  facture:         { fr: "Bon de vente",   en: "Sales note",    bm: "", ff: "" },
  bon_livr:        { fr: "Bon livr.",       en: "Delivery",      bm: "", ff: "" },
  nouveau:         { fr: "Nouveau",         en: "New",           bm: "", ff: "" },
  envoyer:         { fr: "Envoyer",         en: "Send",          bm: "", ff: "" },
  payee:           { fr: "Payée",           en: "Paid",          bm: "", ff: "" },
  livre_statut:    { fr: "Livré",           en: "Delivered",     bm: "", ff: "" },

  // ---- Paywall ----
  essai_termine:   { fr: "Ton essai gratuit est terminé", en: "Your free trial has ended", bm: "", ff: "" },
  abonnement_expire: { fr: "Abonnement expiré", en: "Subscription expired", bm: "", ff: "" },
  par_mois:        { fr: "par mois",        en: "per month",     bm: "", ff: "" },
  payer_mobile:    { fr: "Payer par Mobile Money", en: "Pay by Mobile Money", bm: "", ff: "" },
  jai_paye:        { fr: "J'ai payé — Activer mon compte", en: "I paid — Activate my account", bm: "", ff: "" },

  // ---- Onboarding ----
  ob_suivant:      { fr: "Suivant",         en: "Next",          bm: "", ff: "" },
  ob_passer:       { fr: "Passer",          en: "Skip",          bm: "", ff: "" },
  ob_commencer:    { fr: "C'est parti ! 🚀", en: "Let's go! 🚀", bm: "", ff: "" },

  // ---- Admin ----
  admin_clients:   { fr: "Clients",         en: "Clients",       bm: "", ff: "" },
  revenu_mensuel:  { fr: "Revenu mensuel",  en: "Monthly revenue", bm: "", ff: "" },
  abonnements:     { fr: "Abonnements",     en: "Subscriptions", bm: "", ff: "" },
};
