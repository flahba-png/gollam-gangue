/* LES FACTURES FOURNISSEURS.

   LA PIÈCE QUI MANQUAIT. Il y avait le bon de commande d'un côté et la
   dette de l'autre. Entre les deux, il manquait le papier que le
   fournisseur remet : son numéro, son montant, son échéance, son état.

   Sans elle, impossible de répondre à « combien je dois à APSONIC, et sur
   quelles factures ». On ne voyait qu'un total.

   ─────────────────────────────────────────────────────────────────────
   CE QUI EST VOLONTAIREMENT ABSENT

   Aucune écriture dans l'historique des ventes. Payer un fournisseur
   n'est pas une vente, et le compter comme une dépense ici ferait DOUBLE
   EMPLOI avec l'écran Dépenses : la marchandise a déjà été payée une fois
   dans le coût d'achat des articles. On suit donc l'ENGAGEMENT, pas le
   mouvement de caisse. */

import { supabase } from "./supabase";

export const TABLE = "factures_fournisseurs";

export const estIndisponible = (error) => {
  if (!error) return false;
  const m = `${error.code || ""} ${error.message || ""}`.toLowerCase();
  return m.includes("42p01") || m.includes("does not exist") || m.includes("schema cache");
};

export const estDoublon = (error) => {
  if (!error) return false;
  const m = `${error.code || ""} ${error.message || ""}`.toLowerCase();
  return m.includes("23505") || m.includes("duplicate");
};

/* L'ÉTAT D'UNE FACTURE SE DÉDUIT DES MONTANTS, il n'est pas stocké.

   Un état stocké à côté des montants finit toujours par les contredire :
   un paiement enregistré, l'état oublié, et la facture reste « impayée »
   alors qu'elle est soldée. Ici il n'y a qu'une source de vérité. */
export const etatDe = (f) => {
  const total = Math.max(0, parseInt(f?.total) || 0);
  const paye = Math.max(0, parseInt(f?.paye) || 0);
  if (total <= 0) return "vide";
  if (paye <= 0) return "impayee";
  if (paye >= total) return "payee";
  return "partielle";
};

export const LIBELLE_ETAT = {
  impayee: "Impayée", partielle: "Partielle", payee: "Payée", vide: "—",
};

/* EN RETARD = échéance dépassée ET pas soldée. Les deux conditions : une
   facture payée en retard n'est plus un problème, et une facture sans
   échéance n'en est pas un non plus tant que rien ne dit quand payer. */
export const enRetard = (f, maintenant = Date.now()) => {
  if (etatDe(f) === "payee") return false;
  if (!f?.echeance) return false;
  const d = new Date(f.echeance);
  if (isNaN(d.getTime())) return false;
  d.setHours(23, 59, 59, 999);
  return d.getTime() < maintenant;
};

export const resteDe = (f) =>
  Math.max(0, (parseInt(f?.total) || 0) - (parseInt(f?.paye) || 0));

/* LE RÉSUMÉ : ce qu'on vient chercher avant d'ouvrir la liste. */
export const resumeFactures = (factures = [], maintenant = Date.now()) => {
  let du = 0, retard = 0, nbRetard = 0, nbImpayees = 0;
  const parFournisseur = new Map();

  factures.forEach(f => {
    const reste = resteDe(f);
    const etat = etatDe(f);
    if (etat !== "payee") nbImpayees += 1;
    du += reste;
    if (enRetard(f, maintenant)) { retard += reste; nbRetard += 1; }

    const nom = String(f.fournisseur_nom || "").trim() || "Sans nom";
    const cle = nom.toLowerCase();
    if (!parFournisseur.has(cle)) parFournisseur.set(cle, { nom, du: 0, factures: 0 });
    const e = parFournisseur.get(cle);
    e.du += reste;
    e.factures += 1;
  });

  return {
    total: factures.length, nbImpayees, du, retard, nbRetard,
    parFournisseur: [...parFournisseur.values()]
      .filter(e => e.du > 0)
      .sort((a, b) => b.du - a.du),
  };
};

export const creerFacture = async ({ boutiqueId, fournisseurId, fournisseurNom, numero,
  dateISO, echeance, total, description, parQui, bonCommandeId = null }) => {
  const montant = Math.max(0, parseInt(total) || 0);
  const num = String(numero || "").trim();
  const nom = String(fournisseurNom || "").trim();
  if (!num) return { error: { message: "Numéro de facture manquant." } };
  if (!nom) return { error: { message: "Fournisseur manquant." } };
  if (montant <= 0) return { error: { message: "Montant manquant." } };

  const { error } = await supabase.from(TABLE).insert({
    boutique_id: boutiqueId,
    fournisseur_id: fournisseurId || null,
    fournisseur_nom: nom,
    numero: num,
    date_iso: dateISO,
    echeance: echeance || null,
    total: montant,
    paye: 0,
    reste_a_payer: montant,
    bon_commande_id: bonCommandeId,
    description: (description || "").trim() || null,
    cree_par: parQui || null,
  });
  return { error };
};

/* PAYER. On ne borne PAS le versement au reste dû : un acompte sur la
   commande suivante arrive, et refuser bloquerait une situation réelle.
   En revanche on ne descend jamais sous zéro. */
export const payerFacture = async (facture, montant) => {
  const verse = Math.max(0, parseInt(montant) || 0);
  if (verse <= 0) return { error: { message: "Montant vide." } };
  const total = Math.max(0, parseInt(facture?.total) || 0);
  const apres = Math.max(0, parseInt(facture?.paye) || 0) + verse;
  const { error } = await supabase.from(TABLE)
    .update({ paye: apres, reste_a_payer: Math.max(0, total - apres) })
    .eq("id", facture.id);
  return { error, apres, reste: Math.max(0, total - apres), solde: apres >= total };
};
