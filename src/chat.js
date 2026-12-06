// ============================================================
// CHAT — la logique du fil, separee de l'affichage
// ============================================================
//
// Tout ce qui se calcule ici doit pouvoir etre teste sans ouvrir un
// navigateur : qui a lu, ce qu'on cite, ce qu'on a le droit de supprimer.

// Un message supprime garde sa ligne en base : dans un commerce, le message
// efface est souvent exactement celui qui comptait. On cache le contenu, on
// garde la trace.
export const TEXTE_SUPPRIME = "Message supprimé";

// L'apercu affiche dans la citation, au-dessus de la reponse. Court : la
// citation ne doit jamais prendre plus de place que la reponse elle-meme.
export const apercuCitation = (m, limite = 70) => {
  if (!m) return "";
  if (m.supprime) return TEXTE_SUPPRIME;
  if (m.texte && m.texte.trim()) {
    const t = m.texte.trim();
    return t.length > limite ? t.slice(0, limite - 1) + "\u2026" : t;
  }
  // Une fiche metier sans commentaire est un message complet : la citation
  // doit la nommer, sinon elle apparait vide.
  if (m.piece_jointe?.libelle) return m.piece_jointe.libelle;
  if (m.piece_jointe?.type) return { produit: "Produit", credit: "Crédit", vente: "Vente" }[m.piece_jointe.type] || "";
  if (m.media_type === "image") return "Photo";
  if (m.media_type === "audio") return "Note vocale";
  if (m.media_url) return "Fichier";
  return "";
};

// On ne supprime que SES PROPRES messages, et jamais deux fois. La base
// applique la meme regle : ceci n'est que la politesse de l'interface.
export const peutSupprimer = (m, userId) =>
  !!m && !!userId && m.expediteur_id === userId && !m.supprime;

// Les lecteurs d'un message, l'auteur exclu. lu_par est un objet
// { user_id: date }, ecrit par la fonction marquer_message_lu.
export const lecteursDe = (m) => {
  const lu = m?.lu_par;
  if (!lu || typeof lu !== "object" || Array.isArray(lu)) return [];
  return Object.keys(lu).filter(id => id && id !== m.expediteur_id);
};

// Ai-je deja lu ce message ? Sert a n'appeler la base que lorsque c'est
// necessaire : sans ce filtre, ouvrir le chat ecrirait 300 fois pour rien.
export const dejaLu = (m, userId) =>
  !!userId && lecteursDe(m).includes(userId);

// Les messages a marquer comme lus en ouvrant le fil : ceux des autres que
// je n'ai pas encore lus.
export const aMarquerLus = (messages = [], userId) =>
  messages.filter(m => m && m.expediteur_id !== userId && !dejaLu(m, userId));

// Le libelle sous MON message. Deux coches des qu'une personne a lu ; dans
// le groupe on dit combien, parce que "lu" par un seul des quatre vendeurs
// ne veut pas dire que la consigne est passee.
export const etatLecture = (m, userId, estGroupe) => {
  if (!m || m.expediteur_id !== userId || m.supprime) return null;
  const n = lecteursDe(m).length;
  if (n === 0) return { lu: false, texte: "Envoyé" };
  if (!estGroupe) return { lu: true, texte: "Lu" };
  return { lu: true, texte: n > 1 ? `Lu par ${n}` : "Lu par 1" };
};

// Le message cite, retrouve dans la liste. Null si l'original a ete efface
// de la base : on affiche alors la reponse seule, sans citation fantome.
export const messageCite = (m, messages = []) =>
  m?.repond_a ? messages.find(x => x.id === m.repond_a) || null : null;

// ============================================================
// PIECES JOINTES METIER — ce que WhatsApp ne peut pas faire
// ============================================================
//
// On ne stocke qu'une REFERENCE : { type, id, libelle }. Les valeurs sont
// relues a l'affichage dans les donnees deja chargees.
//
// Pourquoi pas une copie figee : le stock affiche doit etre celui
// d'AUJOURD'HUI. Un vendeur demande "il reste combien ?" a 8h, le patron
// lit a midi ; entre les deux on a vendu. Une copie mentirait exactement au
// moment ou on la consulte.

export const TYPES_JOINTS = ["produit", "vente", "credit"];

export const referenceDe = (type, objet) => {
  if (!TYPES_JOINTS.includes(type) || !objet?.id) return null;
  const libelle =
    type === "produit" ? (objet.nom || "")
    : type === "credit" ? (objet.client || objet.nom_client || "")
    : (objet.details_facture?.client || objet.client || "Vente");
  return { type, id: objet.id, libelle: String(libelle).slice(0, 80) };
};

// Retrouve l'objet vivant. Null si la reference est cassee : on affichera
// le libelle de repli plutot qu'une bulle vide.
export const resoudreJoint = (pj, { produits = [], historique = [], credits = [] } = {}) => {
  if (!pj?.type || pj.id == null) return null;
  const source = pj.type === "produit" ? produits : pj.type === "credit" ? credits : historique;
  return source.find(x => String(x?.id) === String(pj.id)) || null;
};

// Les deux ou trois lignes a montrer dans la bulle. Calculees ici pour etre
// testables sans ouvrir un navigateur.
export const resumeJoint = (pj, donnees) => {
  if (!pj?.type) return null;
  const vivant = resoudreJoint(pj, donnees);
  // Le client d'une vente vit dans details_facture, pas a la racine.
  const titre = (vivant && (vivant.nom || vivant.client || vivant.nom_client
                            || vivant.details_facture?.client)) || pj.libelle || "";

  if (!vivant) {
    return { type: pj.type, titre: titre || "Élément supprimé", lignes: ["Cet élément n'existe plus"], perdu: true };
  }

  if (pj.type === "produit") {
    const stock = parseInt(vivant.stock) || 0;
    return {
      type: "produit", titre, perdu: false,
      lignes: [
        stock > 0 ? `${stock} en stock` : "Rupture de stock",
        vivant.prix_vente != null ? `${vivant.prix_vente} F` : "",
      ].filter(Boolean),
      alerte: stock <= 0,
    };
  }

  if (pj.type === "credit") {
    const reste = parseInt(vivant.reste_a_payer ?? vivant.reste) || 0;
    return {
      type: "credit", titre, perdu: false,
      lignes: [reste > 0 ? `Reste ${reste} F` : "Solde"],
      alerte: reste > 0,
    };
  }

  return {
    type: "vente", titre: titre || "Vente", perdu: false,
    lignes: [vivant.montant != null ? `${vivant.montant} F` : "", vivant.date_iso || ""].filter(Boolean),
    alerte: false,
  };
};
