import { fmt, today, PAYS } from "./theme";
import { LIBELLE_DOC } from "./documents";

/* Image PNG d'un document (bon de commande, bon de vente, devis), prête à
   envoyer sur WhatsApp.

   POURQUOI UNE IMAGE ET PAS UN PDF. Un lien wa.me ne transporte que du
   texte : aucune pièce jointe n'y passe, c'est WhatsApp qui en décide. Le
   vrai envoi de fichier se fait par le partage du téléphone, déjà utilisé
   pour les affiches promo.
   Reste le choix du format. Une image S'AFFICHE DANS LA CONVERSATION : le
   fournisseur la voit sans rien télécharger, sans lecteur à installer, sur
   le téléphone le plus modeste. Un PDF demande un téléchargement puis une
   autre application. Pour qui veut un PDF, le bouton Imprimer le fait déjà
   (« Enregistrer en PDF »).

   Tout est dessiné dans le téléphone, sans bibliothèque ajoutée : c'est la
   méthode des affiches promo (affiche.js). Une bibliothèque PDF, c'est une
   centaine de Ko à télécharger avant d'envoyer une commande. */

const P = {
  fond: "#FFFFFF", texte: "#1A1A1A", vert: "#0A8A5E", trait: "#E4E4E4",
  muted: "#7A7A7A", entete: "#F3F3F3",
  // Pour une mention qui doit être lue avant tout le reste (bon de transfert).
  alerte: "#C0392B",
};

/* Le logo est une décoration : il ne doit JAMAIS empêcher une commande de
   partir. Un logo cassé déclenche onerror — mais un logo qui ne répond
   pas, sur un réseau faible, ne déclenche rien du tout : l'envoi restait
   bloqué sur « Préparation… » sans fin. D'où le délai maximum, au-delà
   duquel on dessine le document sans lui. */
export const DELAI_LOGO = 3000;

const chargerImage = (src) => new Promise((resolve) => {
  if (!src) return resolve(null);
  let fini = false;
  const terminer = (v) => { if (!fini) { fini = true; resolve(v); } };
  const minuteur = setTimeout(() => terminer(null), DELAI_LOGO);
  const img = new Image();
  img.onload = () => { clearTimeout(minuteur); terminer(img); };
  img.onerror = () => { clearTimeout(minuteur); terminer(null); };
  img.src = src;
});

// Coupe un texte trop long en ajoutant « … », pour qu'une désignation
// bavarde ne vienne pas écraser la colonne des prix.
const tronque = (ctx, texte, largeurMax) => {
  let t = String(texte ?? "");
  if (ctx.measureText(t).width <= largeurMax) return t;
  while (t.length > 1 && ctx.measureText(t + "…").width > largeurMax) t = t.slice(0, -1);
  return t + "…";
};

export const LIGNES_MAX = 22;   // au-delà, l'image devient illisible sur un téléphone

export const genererImageDocument = async (doc, boutique) => {
  /* `titre` et `labelDestinataire` permettent à un bon de commande
     fournisseur — qui n'est pas un document de la table `documents` —
     d'emprunter ce dessin sans salir LIBELLE_DOC, qui sert aux documents
     enregistrés et dont les libellés sont verrouillés par des tests. */
  const titre = doc?.titre || LIBELLE_DOC[doc?.type] || "DOCUMENT";
  /* Un bon de commande dont les prix d'achat ne sont pas renseignés
     afficherait « 0 F » partout : mieux vaut n'imprimer que les
     quantités. */
  const avecPrix = doc?.avecPrix !== false && doc?.type !== "bon_livraison";
  const toutes = doc?.lignes || [];
  const lignes = toutes.slice(0, LIGNES_MAX);
  const restantes = toutes.length - lignes.length;

  const W = 1000;
  const H_LIGNE = 46;

  /* Hauteurs CALCULÉES, pas devinées. Avec des constantes fixes, le numéro
     du destinataire passait sous la bande du tableau, et un bon de
     commande sans prix laissait un grand vide en bas — la place des
     totaux, réservée alors qu'aucun n'est dessiné. */
  const avecTel = !!doc?.client_phone;
  /* MENTION ET PIED LIBRES — 30 décembre 2026, pour le bon de transfert.
     Un bon de transfert doit crier qu'il n'est PAS une preuve de livraison
     tant que la réception n'est pas validée, et son pied ne peut pas dire
     « merci pour votre confiance » : il circule entre deux boutiques du
     même patron, pas vers un client.

     Déclarés ICI, avant `HAUT`, et non près du dessin : le tableau commence
     à `HAUT`, donc il doit descendre avec la mention. Déclarés plus bas, la
     hauteur était calculée sans eux et le tableau passait par-dessus le
     texte. Les deux restent facultatifs : sans eux, rien ne change pour les
     reçus, les bons de vente et les bons de commande. */
  const mention = String(doc?.mention || "").trim();
  const hMention = mention ? 52 : 0;
  const HAUT = (avecTel ? 330 : 300) + hMention;  // en-tête + mention + destinataire

  const remise = doc?.remise || 0;
  const tva = doc?.taux_tva || 0;
  const avecPaiement = avecPrix && !!boutique?.infos_paiement;
  const hTotaux = avecPrix ? 80 + (remise > 0 ? 68 : 0) + (tva > 0 ? 68 : 0) : 0;
  /* MENTION ET PIED LIBRES — 30 décembre 2026, pour le bon de transfert.
     Un bon de transfert doit crier qu'il n'est PAS une preuve de livraison
     tant que la réception n'est pas validée, et son pied ne peut pas dire
     « merci pour votre confiance » : il circule entre deux boutiques du
     même patron, pas vers un client.
     Les deux sont facultatifs — sans eux, rien ne change pour les reçus,
     les bons de vente et les bons de commande. */
  const BAS = hTotaux + (avecPaiement ? 44 : 0) + 90;

  const H = HAUT + 54 + lignes.length * H_LIGNE + (restantes > 0 ? H_LIGNE : 0) + BAS;

  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const ctx = c.getContext("2d");

  ctx.fillStyle = P.fond; ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = "alphabetic";

  // ---- En-tête : logo ou initiale, nom, siège ----
  const logo = await chargerImage(boutique?.logo);
  if (logo) {
    const r = Math.min(120 / logo.width, 76 / logo.height);
    ctx.drawImage(logo, 50, 48, logo.width * r, logo.height * r);
  } else {
    ctx.fillStyle = P.vert;
    ctx.beginPath(); ctx.arc(85, 85, 34, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.font = "bold 36px Arial"; ctx.textAlign = "center";
    ctx.fillText((boutique?.nom || "G").charAt(0).toUpperCase(), 85, 98);
  }

  ctx.textAlign = "left"; ctx.fillStyle = P.texte; ctx.font = "bold 30px Arial";
  ctx.fillText(tronque(ctx, boutique?.nom || "Ma Boutique", 430), 190, 78);
  ctx.fillStyle = P.muted; ctx.font = "20px Arial";
  ctx.fillText(tronque(ctx, boutique?.siege || boutique?.ville || PAYS.nom, 430), 190, 110);

  // Titre du document, à droite. Jamais le mot « FACTURE » : voir LIBELLE_DOC.
  ctx.textAlign = "right"; ctx.fillStyle = P.vert; ctx.font = "bold 40px Arial";
  ctx.fillText(titre, W - 50, 80);
  ctx.fillStyle = P.muted; ctx.font = "20px Arial";
  // Un « N° — » sur un papier remis à quelqu'un fait brouillon : on l'omet.
  if (doc?.numero) ctx.fillText(`N° ${doc.numero}`, W - 50, 112);
  ctx.fillText(`Date : ${doc?.date || today()}`, W - 50, 140);

  ctx.fillStyle = P.vert; ctx.fillRect(50, 165, W - 100, 4);

  /* En haut, en rouge, en gras : celui qui tient le papier doit le lire
     avant d'avoir à le chercher. Une mention en bas de page serait vue
     après coup, c'est-à-dire trop tard. */
  if (mention) {
    ctx.textAlign = "left"; ctx.fillStyle = P.alerte;
    ctx.font = "bold 21px Arial";
    ctx.fillText(tronque(ctx, mention, W - 100), 50, 192);
  }

  // ---- Destinataire ----
  const yDest = 210 + (mention ? 34 : 0);
  ctx.textAlign = "left"; ctx.fillStyle = P.muted; ctx.font = "bold 16px Arial";
  ctx.fillText(doc?.labelDestinataire || "DESTINATAIRE", 50, yDest);
  ctx.fillStyle = P.texte; ctx.font = "bold 24px Arial";
  ctx.fillText(tronque(ctx, doc?.client || "—", 480), 50, yDest + 32);
  if (doc?.client_phone) {
    ctx.fillStyle = P.muted; ctx.font = "20px Arial";
    ctx.fillText(String(doc.client_phone), 50, yDest + 60);
  }

  // ---- Tableau ----
  let y = HAUT;
  ctx.fillStyle = P.entete; ctx.fillRect(50, y - 30, W - 100, 44);
  ctx.fillStyle = P.muted; ctx.font = "bold 16px Arial";
  ctx.fillText("DÉSIGNATION", 68, y);
  ctx.textAlign = "center"; ctx.fillText("QTÉ", 570, y);
  if (avecPrix) {
    ctx.textAlign = "right";
    ctx.fillText("P.U.", 760, y);
    ctx.fillText("TOTAL", W - 68, y);
  }
  y += 54;

  ctx.font = "22px Arial";
  for (const l of lignes) {
    ctx.textAlign = "left"; ctx.fillStyle = P.texte;
    ctx.fillText(tronque(ctx, l?.nom, avecPrix ? 460 : 650), 68, y);
    ctx.textAlign = "center"; ctx.fillText(String(l?.qte ?? ""), 570, y);
    if (avecPrix) {
      ctx.textAlign = "right"; ctx.fillStyle = P.muted;
      ctx.fillText(fmt(l?.pu), 760, y);
      ctx.fillStyle = P.texte;
      ctx.fillText(fmt((l?.qte || 0) * (l?.pu || 0)), W - 68, y);
    }
    ctx.fillStyle = P.trait; ctx.fillRect(50, y + 14, W - 100, 1);
    y += H_LIGNE;
  }

  if (restantes > 0) {
    // Mieux vaut l'annoncer que laisser croire que la commande s'arrête là.
    ctx.textAlign = "center"; ctx.fillStyle = P.muted; ctx.font = "italic 21px Arial";
    ctx.fillText(`… et ${restantes} autre${restantes > 1 ? "s" : ""} article${restantes > 1 ? "s" : ""} — voir le document imprimé`, W / 2, y);
    y += H_LIGNE;
  }

  // ---- Totaux ----
  /* On n'affiche QUE les lignes qui apprennent quelque chose. Signalé par le
     patron sur un bon de vente imprimé : « Sous-total 8 496 F, Total HT
     8 496 F, TOTAL 8 496 F » — trois fois le même nombre. Sans remise ni
     TVA, les deux premières lignes ne disent rien. */
  if (avecPrix) {
    y += 20;
    ctx.font = "22px Arial";
    if (remise > 0) {
      ctx.textAlign = "left"; ctx.fillStyle = P.muted;
      ctx.fillText("Sous-total", 620, y);
      ctx.textAlign = "right"; ctx.fillStyle = P.texte;
      ctx.fillText(fmt((doc?.total_ht || 0) + remise), W - 68, y);
      y += 34;
      ctx.textAlign = "left"; ctx.fillStyle = P.muted;
      ctx.fillText("Remise", 620, y);
      ctx.textAlign = "right"; ctx.fillStyle = P.texte;
      ctx.fillText(`-${fmt(remise)}`, W - 68, y);
      y += 34;
    }
    if (tva > 0) {
      ctx.textAlign = "left"; ctx.fillStyle = P.muted;
      ctx.fillText("Total HT", 620, y);
      ctx.textAlign = "right"; ctx.fillStyle = P.texte;
      ctx.fillText(fmt(doc?.total_ht), W - 68, y);
      y += 34;
      ctx.textAlign = "left"; ctx.fillStyle = P.muted;
      ctx.fillText(`TVA (${tva}%)`, 620, y);
      ctx.textAlign = "right"; ctx.fillStyle = P.texte;
      ctx.fillText(fmt((doc?.total_ttc || 0) - (doc?.total_ht || 0)), W - 68, y);
      y += 34;
    }
    ctx.fillStyle = P.texte; ctx.fillRect(620, y - 22, W - 688, 2);
    y += 14;
    ctx.textAlign = "left"; ctx.fillStyle = P.texte; ctx.font = "bold 26px Arial";
    ctx.fillText(`TOTAL${tva > 0 ? " TTC" : ""}`, 620, y);
    ctx.textAlign = "right"; ctx.fillStyle = P.vert; ctx.font = "bold 30px Arial";
    ctx.fillText(fmt(doc?.total_ttc), W - 68, y);
    y += 46;
  }

  // ---- Paiement et pied ----
  if (avecPaiement) {
    ctx.textAlign = "left"; ctx.fillStyle = P.muted; ctx.font = "20px Arial";
    ctx.fillText(tronque(ctx, `Paiement : ${boutique.infos_paiement}`, W - 120), 50, y);
  }
  ctx.textAlign = "center"; ctx.fillStyle = P.muted; ctx.font = "19px Arial";
  ctx.fillText(tronque(ctx,
    doc?.piedNote || `Merci pour votre confiance — ${boutique?.nom || "Gollam"}`,
    W - 120), W / 2, H - 40);

  return c;
};

export const PAS_DE_PARTAGE = "partage_indisponible";

/* Envoie l'image par le partage du téléphone, AVEC le message en même temps :
   navigator.share accepte un texte à côté du fichier, et WhatsApp le place
   dans la conversation sous l'image.
   Là où le partage de fichier n'existe pas — ordinateur, vieux navigateur —
   on ne laisse pas le commerçant sans rien : l'image se télécharge et le
   message part en texte, comme avant. */
export const partagerDocumentImage = async (doc, boutique, message, onStatut) => {
  try {
    const canvas = await genererImageDocument(doc, boutique);
    const blob = await new Promise(res => canvas.toBlob(res, "image/png"));
    const titre = doc?.titre || LIBELLE_DOC[doc?.type] || "DOCUMENT";
    const nom = `${titre.toLowerCase().replace(/\s+/g, "-")}-${doc?.numero || today()}.png`;
    const fichier = new File([blob], nom, { type: "image/png" });

    if (navigator.canShare && navigator.canShare({ files: [fichier] })) {
      await navigator.share({ files: [fichier], title: `${titre} ${doc?.numero || ""}`.trim(), text: message || "" });
      return true;
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = nom; a.click();
    URL.revokeObjectURL(url);
    onStatut && onStatut("✅ Image enregistrée — joins-la dans WhatsApp");
    return PAS_DE_PARTAGE;
  } catch (e) {
    // Annuler le partage n'est pas une erreur : on ne crie pas dessus.
    if (e?.name === "AbortError") return false;
    onStatut && onStatut("❌ Impossible de créer l'image. Réessaie.");
    return false;
  }
};
