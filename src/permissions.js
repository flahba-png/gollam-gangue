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
    titre: "🔍 Contrôle",
    perms: [
      /* LE JOURNAL EST LE SECRET DU PATRON, PAS CELUI DU RÔLE.

         Décidé le 23 déc. 2026, en réponse à « les 2 » : caché par
         défaut MÊME AUX GÉRANTS, et donné à qui le patron veut.

         Le propriétaire l'a toujours, sans passer par cette clé (voir
         App.jsx) : une case décochée par mégarde ne doit pas pouvoir
         lui fermer son propre journal. */
      { id: "journal_voir", label: "Voir le journal des actions sensibles" },

      /* RASSEMBLER TOUTES LES BOUTIQUES — 24 décembre 2026.

         Décidé en réponse à « est-ce que tout le monde doit avoir
         l'accès de vue globale ? ». Réponse du patron : seulement ceux
         qu'il désigne.

         Jusqu'ici, TOUT GÉRANT l'avait. Pire, l'application le traitait
         alors comme le propriétaire (`estOwner: estOwner || vueGlobale`
         dans App.jsx) : un gérant à qui on avait décoché le prix
         d'achat ou le bénéfice les RÉCUPÉRAIT tous les deux en
         cliquant sur « Toutes les boutiques ». Une porte de service.

         Comme le journal : décoché par défaut même aux gérants, et le
         propriétaire ne passe pas par cette clé. */
      { id: "boutiques_toutes_voir", label: "Rassembler toutes les boutiques" },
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

/* L'ADMINISTRATEUR DE GOLLAM : TOUT, SANS EXCEPTION — 1er janvier 2027.

   À la différence du gérant, il a AUSSI le journal et la vue
   d'ensemble. C'est « tous les accès » au sens littéral, décidé par
   Amadou : son email, là où un patron accepte de l'ajouter, voit tout.

   CET OBJET EST LA SOURCE DE VÉRITÉ. Le verrou côté base (migration 77)
   doit poser exactement ces mêmes clés — un test compare les deux, pour
   qu'une clé ajoutée ici un jour ne soit pas oubliée là-bas.

   Ça reste des PERMISSIONS, pas la propriété : voir et faire comme
   employé, mais jamais supprimer la boutique ni l'équipe du patron.
   `estOwner` ne tient qu'au vrai propriétaire (voir App.jsx). */
export const PERMS_TOUT = Object.fromEntries(TOUTES_PERMS.map(k => [k, true]));

// Tout activé (gérant)
/* LE GÉRANT A TOUT — SAUF LE JOURNAL.

   C'est la seule exception, et elle est voulue : le journal trace QUI a
   supprimé ou modifié quoi. Le donner d'office à un gérant reviendrait à
   lui montrer la trace de ses propres actes, et c'est au patron de
   décider si c'est ce qu'il veut. Il la donne case par case.

   LE PROPRIÉTAIRE NE PASSE PAS PAR CETTE CLÉ (voir App.jsx) : son accès
   tient à son rôle, pour qu'une case décochée par mégarde ne puisse
   jamais lui fermer son propre journal. */
export const PERMS_GERANT = {
  ...Object.fromEntries(TOUTES_PERMS.map(k => [k, true])),
  journal_voir: false,
  boutiques_toutes_voir: false,
};

// Vendeur : encaisse + crédit + clôture (à l'aveugle), mais pas les finances ni le stock
export const PERMS_VENDEUR = {
  stock_modifier: false,
  prix_achat_voir: false,
  boutiques_toutes_voir: false,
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

  /* LE JOURNAL : FAUX POUR TOUT LE MONDE, GÉRANTS COMPRIS.

     C'est la seule clé qu'aucun rôle n'accorde. Le propriétaire l'a par
     son rôle, sans passer par là. */
  journal_voir: false,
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
