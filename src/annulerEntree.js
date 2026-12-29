/* ─────────────────────────────────────────────────────────────────
   ANNULER UNE ENTRÉE DE STOCK
   ─────────────────────────────────────────────────────────────────

   Demandé le 28 décembre 2026 : « on peut faire retourner une vente,
   mais on ne peut pas faire retourner une entrée de stock ».

   C'était un trou de symétrie, et il était dangereux. Quelqu'un tape
   500 au lieu de 50 : sans annulation propre, il fabrique une « sortie »
   de 450 pour compenser. Le stock retombe juste, mais le journal
   raconte une sortie de marchandise qui n'a jamais eu lieu — et
   l'inventaire de fin de mois cherchera 450 pièces disparues.

   TROIS GARDES, et aucune n'est évidente.

   1. LA MARCHANDISE DOIT ÊTRE ENCORE LÀ. Si on a reçu 50 pièces et
      qu'on en a vendu 30, annuler l'entrée en retirerait 50 d'un stock
      qui n'en a plus que 20 : le stock passerait négatif, et chaque
      vente suivante partirait d'un chiffre faux. On refuse, et on dit
      combien il reste — exactement comme le retour d'une vente refuse
      ce qu'il ne peut pas rendre.

   2. UNE DETTE DÉJÀ ENTAMÉE NE S'EFFACE PAS. Si l'entrée était à crédit
      et qu'un acompte a été versé au fournisseur, annuler la dette
      ferait disparaître un paiement réel. L'argent est parti, lui. On
      refuse et on renvoie le commerçant vers l'écran Fournisseurs, où
      la situation se règle avec le fournisseur, pas toute seule.

   3. ON N'ANNULE PAS DEUX FOIS. Un double clic, une synchronisation qui
      rejoue, et le stock serait amputé du double.


   ─── LES ENTRÉES D'AVANT CE CORRECTIF ───

   Elles n'ont aucun `details_facture` : la nature et la quantité n'y
   ont jamais été écrites. Les rendre inannulables punirait le
   commerçant pour une lacune qui n'est pas la sienne — et ce sont
   justement les plus anciennes, donc les plus susceptibles de contenir
   une faute de frappe oubliée.

   On relit donc la quantité dans le texte de la ligne, « 🟢 Reçu +50x
   NOM ». C'est une lecture de texte, ce qui n'est jamais beau ; mais le
   texte est écrit par nous, d'un seul endroit, et la solution de
   rechange serait de refuser.


   ─── L'ARGENT NE S'EFFACE PAS, IL SE MARQUE ───

   Le règlement fournisseur écrit par une entrée payée n'est pas
   supprimé : on lui pose `annule: true` et la caisse cesse de le
   compter. La ligne reste visible dans le journal.

   Supprimer aurait été plus simple et c'est précisément pourquoi on ne
   le fait pas : un journal dont les lignes disparaissent ne prouve plus
   rien, et c'est ce journal qui sert à expliquer un écart de caisse
   trois semaines plus tard.
   ───────────────────────────────────────────────────────────────── */

/* La quantité reçue : dans les détails quand ils existent, sinon relue
   dans le texte. `+50x` — le `+` compte, il distingue une réception
   d'une sortie dans un journal où les deux se ressemblent. */
export const quantiteEntree = (entree) => {
  const d = entree?.details_facture;
  const q = Number(d?.quantite) || 0;
  if (q > 0) return q;
  const m = /\+(\d+)\s*x/i.exec(String(entree?.texte || ""));
  return m ? parseInt(m[1], 10) : 0;
};

export const dejaAnnulee = (entree) => Boolean(entree?.details_facture?.annule);

export const peutAnnuler = ({ entree, produit = null, dette = null } = {}) => {
  if (!entree || entree.type !== "ajout") {
    return { ok: false, err: "Cette ligne n'est pas une entrée de stock." };
  }
  if (dejaAnnulee(entree)) {
    return { ok: false, err: "Cette entrée a déjà été annulée." };
  }

  const qte = quantiteEntree(entree);
  if (qte <= 0) {
    return { ok: false, err: "Impossible de retrouver la quantité reçue : corrige le stock par un inventaire." };
  }

  /* Sans l'article, on ne peut pas vérifier qu'il reste de quoi
     retirer. Mieux vaut refuser que de rendre le stock négatif. */
  if (!produit || !produit.id) {
    return { ok: false, err: "L'article de cette entrée est introuvable dans le catalogue." };
  }
  const stock = Number(produit.stock) || 0;
  if (stock < qte) {
    return { ok: false, err: `Impossible : il ne reste que ${stock} en stock sur les ${qte} reçus — le reste est déjà vendu ou sorti. Corrige par un inventaire.` };
  }

  const nature = entree.details_facture?.nature;
  if (nature === "credit" && dette && (Number(dette.paye) || 0) > 0) {
    return { ok: false, err: `Un acompte de ${dette.paye} a déjà été versé sur cette dette : règle-la dans l'écran Fournisseurs.` };
  }

  return { ok: true, qte, nature: nature || "ajustement" };
};

/* La ligne de journal qui porte l'annulation. Type « sortie », parce
   que la marchandise sort bel et bien — et parce que la base le
   connaît : cet écran se replie déjà de "sortie" vers "inventaire". */
export const ligneAnnulation = ({ entree, qte, article = "", boutiqueId = null, monNom = "", motif = "" } = {}) => ({
  boutique_id: boutiqueId,
  type: "sortie",
  montant: 0,
  benefice_etabli: 0,
  vendeur_nom: monNom,
  texte: `↩️ Entrée annulée −${qte}x ${article}${motif ? ` — ${motif}` : ""}`,
  details_facture: {
    type: "Annulation d'entrée",
    article: String(article || ""),
    quantite: qte,
    motif: String(motif || "").trim() || null,
    /* De quelle ligne on parle. Sans ce lien, deux annulations du même
       article le même jour deviennent indiscernables. */
    entree_id: entree?.id ?? null,
  },
});

/* Ce que devient la ligne d'origine : marquée, jamais supprimée. */
export const marqueAnnulation = (entree, monNom = "") => ({
  ...(entree?.details_facture || {}),
  annule: true,
  annule_par: monNom || null,
});

/* Ce qu'il advient de l'argent, selon la nature de l'entrée. */
export const effetsArgent = ({ nature, paiementId = null, detteId = null } = {}) => ({
  /* Le règlement cesse d'être compté par la caisse, sans disparaître. */
  marquerPaiement: nature === "paye" ? paiementId : null,
  /* La dette n'a plus d'objet : la marchandise repart. Elle n'est
     effacée que parce qu'aucun acompte n'a été versé — la garde l'a
     vérifié avant. */
  supprimerDette: nature === "credit" ? detteId : null,
});
