/* ════════════════════════════════════════════════════════════
   LE BON DE TRANSFERT — 30 décembre 2026

   « Dans l'écran des transferts, on doit pouvoir imprimer un
   mouvement de transfert. Vrai ou faux ? »

   Vrai. Le transfert était le SEUL mouvement de marchandise de
   l'application sans papier : la vente a son bon de vente, la
   commande son bon de commande, et la marchandise qui part d'une
   boutique pour une autre n'avait rien.

   POURQUOI ÇA COMPTE. Un transfert, ce sont des cartons remis à
   quelqu'un. Si trois partent d'Issia et qu'il en arrive deux, aucun
   papier ne dit ce qui a été confié : la boutique qui reçoit valide à
   l'écran, mais personne n'a rien signé au départ. On ne peut ni
   prouver ce qui est parti, ni savoir où ça s'est perdu.

   LE PIÈGE À ÉVITER, et c'est le cœur de ce fichier : ce bon ne doit
   JAMAIS pouvoir passer pour une preuve de livraison. Tant que la
   réception n'est pas validée, il atteste ce qui est PARTI, pas ce
   qui est ARRIVÉ. Sans cette mention, quelqu'un présenterait le
   papier du départ comme un reçu, et on chercherait une marchandise
   que personne n'a jamais validée.

   D'où une mention qui change avec l'état du transfert, en rouge et
   en haut du document — lue avant d'avoir à la chercher.
   ════════════════════════════════════════════════════════════ */

/* Ce que le bon annonce, selon où en est le transfert.

   On ne se tait pas sur un transfert refusé ou annulé : un bon
   réimprimé plus tard doit dire qu'il ne vaut plus rien, sinon il
   circule comme s'il était valide. */
export const MENTIONS = {
  en_attente: "EN ATTENTE DE RÉCEPTION — atteste ce qui est parti, pas ce qui est arrivé.",
  recu: "RÉCEPTION VALIDÉE — la marchandise est entrée au stock du lieu destinataire.",
  refuse: "TRANSFERT REFUSÉ — ce bon ne vaut plus. La marchandise n'a pas été reçue.",
  annule: "TRANSFERT ANNULÉ — ce bon ne vaut plus. Le stock est revenu au lieu d'origine.",
};

export const mentionDe = (statut) =>
  MENTIONS[statut] || MENTIONS.en_attente;

/* Le pied de page. « Merci pour votre confiance » n'a pas de sens ici :
   le papier circule entre deux boutiques du même patron. Il sert à
   pointer, donc il dit comment pointer. */
export const PIED =
  "À pointer à l'arrivée contre la marchandise reçue — Gollam";

/* Le document, prêt pour `partagerDocumentImage`.

   PAS DE PRIX. Un transfert n'est pas une vente : il n'y a ni somme à
   payer ni bénéfice. Afficher le prix d'achat ferait croire à une
   facture entre les deux lieux, et surtout exposerait la marge au
   transporteur et à quiconque tient le papier. */
export const bonDeTransfert = (transfert, nomLieu = () => "?") => {
  if (!transfert) return null;
  const qte = Number(transfert.quantite) || 0;
  return {
    titre: "BON DE TRANSFERT",
    labelDestinataire: "VERS",
    date: transfert.date_envoi || "",
    numero: transfert.id ? String(transfert.id).slice(0, 8) : "",
    client: nomLieu(transfert.dest_id),
    /* Pas de téléphone : le destinataire est un lieu, pas une personne
       à rappeler. */
    client_phone: "",
    lignes: [{
      nom: transfert.produit_nom || "(sans nom)",
      qte,
      pu: 0,
    }],
    total_ht: 0,
    total_ttc: 0,
    avecPrix: false,
    mention: mentionDe(transfert.statut),
    piedNote: PIED,
  };
};

/* Le message qui accompagne l'image.

   Il nomme les DEUX lieux : celui qui reçoit le papier sur WhatsApp
   n'est pas forcément celui qui l'a envoyé, et « 3x Huile » sans
   origine ni destination ne dit rien. */
export const messageTransfert = (transfert, nomLieu = () => "?") => {
  if (!transfert) return "";
  const qte = Number(transfert.quantite) || 0;
  const etat = transfert.statut === "recu" ? "Réception validée."
    : transfert.statut === "refuse" ? "⚠️ Transfert REFUSÉ — ce bon ne vaut plus."
    : transfert.statut === "annule" ? "⚠️ Transfert ANNULÉ — ce bon ne vaut plus."
    : "En attente de réception : ce bon atteste ce qui est parti.";
  return `*BON DE TRANSFERT*\n`
    + `${nomLieu(transfert.source_id)} → ${nomLieu(transfert.dest_id)}\n`
    + `${transfert.date_envoi || ""}\n\n`
    + `• ${qte}x ${transfert.produit_nom || "(sans nom)"}\n\n`
    + etat;
};
