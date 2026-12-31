/* ════════════════════════════════════════════════════════════
   LES PAPIERS DES MOUVEMENTS — 30 décembre 2026

   Revue de cohérence. « Je veux que toute l'application soit au même
   niveau. » Un des écarts trouvés : la vente a son bon, le transfert a
   le sien depuis ce soir, mais DEUX mouvements de marchandise
   n'avaient aucun papier.

   LA SORTIE DE STOCK — casse, perte, vol, don, usage personnel, retour
   fournisseur. De la marchandise quitte la boutique sans qu'un franc
   entre. C'est précisément le mouvement qu'il faut pouvoir justifier :
   un patron qui découvre un écart six mois plus tard n'a rien à
   opposer, et un employé honnête n'a rien pour se couvrir.

   LE BON DE COMMANDE — l'écran enregistrait la commande et ne savait
   pas la sortir. Le fournisseur ne recevait donc rien, alors que
   l'écran Réassort, lui, envoyait les siennes. Deux chemins pour
   commander, un seul avec un papier.

   POURQUOI UN SEUL POINT D'ENTRÉE. `bonTransfert.js` existait déjà et
   il est testé et déployé : le déplacer pour faire joli serait du
   risque gratuit. Mais laisser trois documents dans deux fichiers sans
   rien pour les relier, c'est exactement le désordre dont il se
   plaint. Ce fichier est donc l'entrée unique : les trois bons
   s'importent d'ici.
   ════════════════════════════════════════════════════════════ */

export { bonDeTransfert, messageTransfert, mentionDe, MENTIONS } from "./bonTransfert";

/* ─── LE BON DE SORTIE ───

   PAS DE PRIX, comme sur le bon de transfert. La valeur de la perte
   est déjà au journal, où seul le patron la voit. L'écrire ici
   l'exposerait à qui tient le papier — et ce papier-là passe souvent
   par les mains de l'employé qui a cassé l'article. */
export const bonDeSortie = ({ article, marque = "", quantite, motif, note = "", date = "", vendeur = "" }) => {
  if (!article || !motif) return null;
  const qte = Number(quantite) || 0;
  return {
    titre: "BON DE SORTIE",
    labelDestinataire: "MOTIF",
    date,
    client: motif,
    client_phone: "",
    lignes: [{ nom: marque ? `${article} (${marque})` : article, qte, pu: 0 }],
    total_ht: 0,
    total_ttc: 0,
    avecPrix: false,
    /* Le fait qui doit sauter aux yeux : rien n'a été vendu. Sans ça,
       un bon de sortie posé à côté d'un bon de vente se ressemblent, et
       on finit par les compter ensemble. */
    mention: "SORTIE SANS VENTE — aucun argent n'est entré pour cette marchandise.",
    piedNote: vendeur
      ? `Sortie enregistrée par ${vendeur} — à conserver comme justificatif`
      : "À conserver comme justificatif de sortie",
    note,
  };
};

export const messageSortie = ({ article, quantite, motif, note = "", boutiqueNom = "", date = "" }) => {
  if (!article || !motif) return "";
  const qte = Number(quantite) || 0;
  return `*BON DE SORTIE* — ${boutiqueNom || "notre boutique"}\n${date}\n\n`
    + `• ${qte}x ${article}\n`
    + `Motif : ${motif}${note ? `\nNote : ${note}` : ""}\n\n`
    + `Aucune vente : cette marchandise est sortie du stock sans paiement.`;
};

/* ─── LE BON DE COMMANDE ───

   AVEC LES PRIX, et c'est la différence avec les deux autres. Un bon
   de commande est un engagement commercial : le fournisseur connaît
   déjà ses propres prix, et le patron a besoin de savoir à quoi il
   s'engage. Ce ne sont pas les prix de vente, donc aucune marge n'est
   exposée. */
export const bonDeCommande = ({ lignes = [], fournisseurNom = "", fournisseurTel = "", date = "", numero = "", statut = "" }) => {
  if (!lignes.length) return null;
  const rendues = lignes.map((l) => ({
    nom: l.marque ? `${l.nom} (${l.marque})` : (l.nom || "(sans nom)"),
    qte: Number(l.qte ?? l.quantite) || 0,
    pu: Number(l.prix ?? l.prix_achat) || 0,
  }));
  const total = rendues.reduce((s, l) => s + l.qte * l.pu, 0);
  return {
    titre: "BON DE COMMANDE",
    labelDestinataire: "FOURNISSEUR",
    date,
    numero: numero ? String(numero).slice(0, 8) : "",
    client: fournisseurNom || "—",
    client_phone: fournisseurTel || "",
    lignes: rendues,
    total_ht: total,
    total_ttc: total,
    /* Sans prix renseignés, afficher une colonne de zéros et un total à
       zéro ferait croire à une commande gratuite. */
    avecPrix: total > 0,
    mention: statut === "recue"
      ? "COMMANDE REÇUE — la marchandise est entrée au stock."
      : statut === "annulee"
        ? "COMMANDE ANNULÉE — ce bon ne vaut plus."
        : "EN ATTENTE DE LIVRAISON — rien n'est encore entré au stock.",
    piedNote: "Merci de confirmer la disponibilité et le délai",
  };
};

export const messageCommande = ({ lignes = [], fournisseurNom = "", boutiqueNom = "", date = "" }) => {
  if (!lignes.length) return "";
  const corps = lignes.map((l) => {
    const nom = l.marque ? `${l.nom} (${l.marque})` : (l.nom || "(sans nom)");
    return `• ${Number(l.qte ?? l.quantite) || 0}x ${nom}`;
  }).join("\n");
  return `Bonjour ${fournisseurNom || ""} 👋\n\n`
    + `Commande de *${boutiqueNom || "notre boutique"}* du ${date} :\n${corps}\n\n`
    + `Merci de me confirmer la disponibilité. 🙏`;
};
