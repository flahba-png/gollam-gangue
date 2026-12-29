/* ─────────────────────────────────────────────────────────────────
   DE QUELLE NATURE EST UNE ENTRÉE DE STOCK ?
   ─────────────────────────────────────────────────────────────────

   Demandé le 28 décembre 2026 : « les entrées de stock, ça doit
   demander si c'est pour ajuster ou bien si ça a été payé », puis
   « on doit pouvoir justifier si ça a été payé ou si c'est crédit ».

   Jusqu'ici une entrée n'écrivait AUCUNE trace d'argent. Le stock
   montait, et c'est tout. Le commerçant qui venait de sortir 450 000 F
   de son tiroir pour payer un carton n'avait nulle part où le dire : sa
   clôture du soir lui annonçait un manque de 450 000 F, et le chiffre
   accusait quelqu'un.

   TROIS NATURES, PAS DEUX.

   - `ajustement` : correction de comptage, marchandise retrouvée, stock
     de départ. Aucun argent, aucun fournisseur. C'était le seul cas
     traité jusqu'ici, et il reste le défaut — on ne transforme pas en
     achat une saisie faite sans y penser.

   - `paye` : l'argent est sorti maintenant. On veut savoir combien et
     par quel moyen, parce qu'une somme réglée par Wave ne sort pas du
     tiroir et que les confondre ramènerait le bug de la clôture.

   - `credit` : « on a pris ». Rien ne sort aujourd'hui, mais la dette
     existe. Le fournisseur devient obligatoire : une dette sans
     créancier n'est pas une dette, c'est une ligne perdue.


   ─── OÙ L'ARGENT SE TRACE, ET OÙ IL NE DOIT JAMAIS ALLER ───

   Une entrée payée s'écrit en DEUX LIGNES : la marchandise, à montant
   nul, et un RÈGLEMENT FOURNISSEUR qui porte l'argent.

   Ce n'est pas un détour, c'est le seul montage juste, et il tient en
   une phrase : `TYPES_SORTIE` vaut ["depense", "paiement_fournisseur"],
   tandis que le tableau « DÉPENSES » de l'historique ne somme que
   "depense". Écrire le règlement fait donc sortir l'argent de la caisse
   et de la clôture, SANS jamais l'ajouter aux dépenses.

   Et c'est exactement ce qu'il faut, pour une raison que le code avait
   déjà écrite ailleurs : un commentaire de `corrigerStockCompte` dit
   qu'une réception comptée comme un achat ferait grossir les dépenses
   d'une marchandise que personne n'a payée ce jour-là, et fausserait le
   bénéfice du mois.

   La raison de fond : acheter de la marchandise ne fait rien perdre. On
   échange de l'argent contre des pièces de même valeur. La charge naît
   le jour où l'on VEND, et Gollam la compte déjà par le `prix_achat`
   dans le bénéfice. L'ajouter aux dépenses la compterait DEUX FOIS : un
   mois de réassort s'afficherait en perte, le mois suivant en fortune.

   Avantage supplémentaire, et il n'est pas mince : aucun type nouveau
   n'est écrit dans la base. Pas de migration, et aucun risque qu'une
   contrainte refuse une valeur inconnue — ce qui arrive déjà sur cet
   écran, où l'insertion d'un type "sortie" se replie sur "inventaire".


   ─── CE QUI PERMET DE JUSTIFIER ───

   Chaque entrée garde la nature, le montant, le moyen de paiement, le
   fournisseur et une RÉFÉRENCE — le numéro du bon remis par le
   fournisseur. C'est ce numéro qui transforme une ligne de journal en
   justificatif opposable : sans lui, on a une somme sans preuve.
   ───────────────────────────────────────────────────────────────── */

export const NATURES = [
  { id: "ajustement", label: "Ajustement", aide: "Correction de comptage — aucun argent ne bouge" },
  { id: "paye", label: "Payé", aide: "L'argent est sorti maintenant" },
  { id: "credit", label: "À crédit", aide: "On a pris, on paiera plus tard" },
];

export const NATURE_DEFAUT = "ajustement";

export const estNature = (n) => NATURES.some((x) => x.id === n);
export const libelleNature = (n) => NATURES.find((x) => x.id === n)?.label || "Ajustement";

/* ─── CE QUI EMPÊCHE D'ENREGISTRER UNE LIGNE INUTILISABLE ───

   On refuse AVANT d'écrire, jamais après : une entrée à crédit sans
   fournisseur laisserait une dette que personne ne peut réclamer, et
   un montant nul sur un achat ferait croire à une marchandise gratuite. */
export const valider = ({ nature = NATURE_DEFAUT, fournisseurId = null, montant = 0 } = {}) => {
  if (!estNature(nature)) return { ok: false, err: "Choisis si c'est un ajustement, un achat payé ou un achat à crédit." };
  if (nature === "ajustement") return { ok: true };

  const m = Number(montant) || 0;
  if (m <= 0) {
    return { ok: false, err: nature === "paye"
      ? "Combien as-tu payé ? Un achat à 0 F ferait croire à une marchandise gratuite."
      : "Combien dois-tu au fournisseur ? Une dette à 0 F ne sert à rien." };
  }
  if (nature === "credit" && !fournisseurId) {
    return { ok: false, err: "À crédit, le fournisseur est obligatoire : une dette sans créancier ne se réclame pas." };
  }
  return { ok: true };
};

/* Ce qui est rangé dans le jsonb de la ligne de marchandise. Le montant
   y figure aussi pour le CRÉDIT : l'argent n'est pas sorti, donc aucune
   autre ligne ne le porte, et sans lui la trace serait muette. */
export const detailsEntree = ({
  nature = NATURE_DEFAUT, article = "", quantite = 0, montant = 0,
  mode = "especes", reference = "", fournisseurNom = "", fournisseurId = null,
} = {}) => {
  const base = {
    article: String(article || ""),
    quantite: Number(quantite) || 0,
    nature,
    type: libelleNature(nature),
  };
  if (nature === "ajustement") return base;
  return {
    ...base,
    montant: Number(montant) || 0,
    mode: nature === "paye" ? mode : null,
    fournisseur_id: fournisseurId || null,
    fournisseur: String(fournisseurNom || "") || null,
    /* Le numéro du bon. Vide est permis — tous les fournisseurs n'en
       donnent pas — mais la place existe, et c'est elle qui fait la
       différence entre une somme et un justificatif. */
    reference: String(reference || "").trim() || null,
  };
};

/* ─── LA LIGNE QUI PORTE L'ARGENT ───
   Rendue seulement pour `paye`. Son type est celui que la caisse
   connaît déjà, donc elle est comptée sans qu'on touche à caisse.js. */
export const lignePaiement = ({
  nature, montant = 0, mode = "especes", article = "", quantite = 0,
  fournisseurNom = "", reference = "", lienEntree = null,
} = {}) => {
  if (nature !== "paye") return null;
  const m = Number(montant) || 0;
  if (m <= 0) return null;
  const qui = String(fournisseurNom || "").trim();
  return {
    type: "paiement_fournisseur",
    montant: m,
    mode_paiement: mode || "especes",
    benefice_etabli: 0,
    texte: `🧾 Achat marchandise ${quantite}x ${article}${qui ? ` — ${qui}` : ""}`,
    details_facture: {
      type: "Achat marchandise",
      article: String(article || ""),
      quantite: Number(quantite) || 0,
      fournisseur: qui || null,
      reference: String(reference || "").trim() || null,
      /* Rattache le règlement à sa marchandise : c'est ce lien qui
         permettra d'annuler les deux ensemble. Sans lui, annuler
         l'entrée laisserait l'argent sorti pour rien. */
      entree: lienEntree || null,
    },
  };
};

/* ─── LA DETTE ───
   Rendue seulement pour `credit`. Les colonnes sont celles que l'écran
   Fournisseurs écrit déjà : on se branche sur un chemin éprouvé plutôt
   que d'en inventer un second qui divergerait au premier changement. */
export const ligneDette = ({
  nature, montant = 0, fournisseurId = null, fournisseurNom = "",
  article = "", quantite = 0, reference = "", boutiqueId = null, monNom = "",
  echeance = null,
} = {}) => {
  if (nature !== "credit") return null;
  const m = Number(montant) || 0;
  if (m <= 0 || !fournisseurId) return null;
  const ref = String(reference || "").trim();
  return {
    boutique_id: boutiqueId,
    fournisseur_id: fournisseurId,
    fournisseur_nom: String(fournisseurNom || ""),
    description: `Entrée de stock : ${quantite}x ${article}${ref ? ` (bon ${ref})` : ""}`,
    total: m,
    paye: 0,
    reste_a_payer: m,
    echeance: echeance || null,
    cree_par: monNom || "",
  };
};

/* ─── CE QU'ON LIT SUR LA LIGNE, SANS L'OUVRIR ───
   Le commerçant doit voir d'un coup d'œil si la marchandise est payée.
   Un badge qu'il faut déplier ne sert à personne derrière un comptoir. */
export const badgeNature = (details, fmt = (n) => String(n)) => {
  const d = details || {};
  const n = d.nature;
  if (n === "paye") {
    const mode = d.mode && d.mode !== "especes" ? ` · ${d.mode}` : "";
    return { texte: `Payé ${fmt(d.montant || 0)}${mode}`, ton: "sortie" };
  }
  if (n === "credit") {
    const qui = d.fournisseur ? ` · ${d.fournisseur}` : "";
    return { texte: `À crédit ${fmt(d.montant || 0)}${qui}`, ton: "dette" };
  }
  // Rien d'écrit, ou une entrée d'avant ce correctif : on n'invente pas
  // un achat là où l'information n'a jamais été saisie.
  return { texte: "Ajustement", ton: "neutre" };
};
