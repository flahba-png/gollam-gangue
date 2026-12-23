// ============================================================
// PERMISSIONS FINES DES EMPLOYÉS
// ============================================================

// Catégories + clés affichées dans le formulaire d'ajout d'employé
export const CATEGORIES_PERMS = [
  {
    titre: "📦 Stock",
    perms: [
      { id: "stock_modifier", label: "Ajouter / modifier du stock" },
      { id: "prix_achat_voir", label: "Voir les prix d'achat" },
    ],
  },
  {
    titre: "🛒 Ventes & Crédits",
    perms: [
      { id: "credit_accorder", label: "Accorder un crédit" },
      { id: "vente_modifier", label: "Modifier / supprimer une vente" }, // → journal d'audit
      { id: "documents_emettre", label: "Émettre et encaisser des bons de vente" },
    ],
  },
  {
    titre: "👤 Clients",
    perms: [
      /* MODIFIER UN CLIENT N'EST PAS UNE MODIFICATION DE FICHE.

         Renommer un client réécrit son nom dans les CRÉDITS, les
         DOCUMENTS, les NOTES et tout l'HISTORIQUE (voir sauverEdit dans
         SuiviClient.jsx). Autrement dit : qui peut renommer peut changer
         qui doit de l'argent à qui.

         Jusqu'au 23 déc. 2026, aucune permission ne l'encadrait — tout
         vendeur pouvait le faire. CRÉER un client reste libre : c'est le
         geste de tous les jours, et il n'efface rien. */
      { id: "clients_modifier", label: "Modifier ou supprimer un client" },
    ],
  },
  {
    titre: "💰 Finances",
    perms: [
      { id: "benefice_voir", label: "Voir le gain total (bénéfices)" },
      { id: "caisse_voir", label: "Accéder à la clôture de caisse" },
    ],
  },
];

export const TOUTES_PERMS = CATEGORIES_PERMS.flatMap(c => c.perms.map(p => p.id));

// Tout activé (gérant)
export const PERMS_GERANT = Object.fromEntries(TOUTES_PERMS.map(k => [k, true]));

// Vendeur : encaisse + crédit + clôture (à l'aveugle), mais pas les finances ni le stock
export const PERMS_VENDEUR = {
  stock_modifier: false,
  prix_achat_voir: false,
  credit_accorder: true,
  vente_modifier: false,
  benefice_voir: false,
  caisse_voir: true,

  /* ÉMETTRE DES BONS : VRAI PAR DÉFAUT.

     Les vendeurs le font déjà aujourd'hui ; mettre cette clé à faux
     leur retirerait d'un coup, au déploiement, une capacité dont la
     boutique dépend. Le patron la décoche personne par personne s'il
     le veut. */
  documents_emettre: true,

  /* MODIFIER UN CLIENT : FAUX PAR DÉFAUT, et c'est un CHANGEMENT.

     Les vendeurs le pouvaient avant, sans qu'aucune clé ne l'encadre.
     Ils ne le pourront plus. C'est voulu : renommer un client réécrit
     son nom dans tout le carnet de crédits, et ce n'est pas un geste
     qu'on laisse ouvert par défaut. Le patron peut le rendre à qui il
     veut, en connaissance de cause. */
  clients_modifier: false,
};

// Permissions effectives d'un utilisateur sur une boutique
export const permsDe = ({ estOwner, role, permissions }) => {
  if (estOwner) return PERMS_GERANT;           // le propriétaire a tout
  if (permissions && typeof permissions === "object") {
    // base selon le rôle, surchargée par les réglages personnalisés
    const base = role === "gerant" ? PERMS_GERANT : PERMS_VENDEUR;
    return { ...base, ...permissions };
  }
  return role === "gerant" ? PERMS_GERANT : PERMS_VENDEUR;
};
