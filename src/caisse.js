/* L'OUVERTURE DE CAISSE.

   LE PROBLÈME QU'ELLE RÉSOUT. La clôture du soir demande déjà le « fond de
   caisse » : ce qu'il y avait dans le tiroir le matin. Mais elle le demande
   LE SOIR, et le commerçant le tape de mémoire, après dix heures de
   comptoir.

   Un fond mal rappelé fausse l'écart. Et un écart faux ne sert à rien :
   soit il accuse un vendeur à tort, soit il cache un vrai trou. C'est pire
   qu'un écart absent, parce qu'on y croit.

   On enregistre donc le fond LE MATIN, au moment où on le compte. Le soir,
   la clôture le reprend toute seule.

   UNE SEULE OUVERTURE PAR JOUR ET PAR BOUTIQUE. Deux rendraient le fond
   ambigu, donc l'écart inutilisable. La base le refuse aussi (index unique
   de la migration 65) : l'écran prévient, la base garantit. */

import { supabase } from "./supabase";
import { repartitionPaiement } from "./theme";

export const TABLE = "ouvertures_caisse";

/* La base n'est pas encore migrée : on le dit au lieu de laisser une
   erreur technique à l'écran. Même détection que pour les tranches. */
export const estIndisponible = (error) => {
  if (!error) return false;
  const m = `${error.code || ""} ${error.message || ""}`.toLowerCase();
  return m.includes("42p01") || m.includes("does not exist") || m.includes("schema cache");
};

export const lireOuverture = async (boutiqueId, dateISO) => {
  if (!boutiqueId || !dateISO) return { ouverture: null, error: null };
  const { data, error } = await supabase.from(TABLE).select("*")
    .eq("boutique_id", boutiqueId).eq("date_iso", dateISO).maybeSingle();
  if (error) return { ouverture: null, error };
  return { ouverture: data || null, error: null };
};

export const ouvrirCaisse = async ({ boutiqueId, dateISO, fond, parQui, note = "" }) => {
  const montant = Math.max(0, parseInt(fond) || 0);
  const heure = new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  const { error } = await supabase.from(TABLE).insert({
    boutique_id: boutiqueId,
    date_iso: dateISO,
    fond: montant,
    ouvert_par: parQui || null,
    heure,
    note: note.trim() || null,
  });
  return { error, fond: montant, heure };
};

/* ─────────────────────────────────────────────────────────────────────
   L'ÉCART, ET CE QU'IL VAUT

   `fondSur` dit D'OÙ vient le fond. Ce n'est pas un détail d'affichage :
   un écart calculé sur un fond tapé de mémoire le soir n'a pas la même
   valeur qu'un écart calculé sur un fond compté le matin. Le patron doit
   savoir laquelle des deux il regarde avant d'accuser qui que ce soit. */

export const CONFIANCE = {
  ouverture: "compté le matin à l'ouverture",
  saisi: "tapé de mémoire ce soir",
  aucun: "aucun fond renseigné",
};

export const ecartCaisse = ({ fond, ventesEspeces, sorties = 0, compte, fondSur = "saisi" }) => {
  const f = Math.max(0, parseInt(fond) || 0);
  const v = parseInt(ventesEspeces) || 0;
  /* CE QUI EST SORTI DU TIROIR — ajouté le 23 déc. 2026.

     L'attendu était `fond + ventes en espèces`. Il ne retenait que les
     ventes : les dépenses payées en espèces sortaient du tiroir sans
     jamais réduire ce qu'on attendait dedans. Sur les données réelles du
     patron, ses 4 dépenses étaient TOUTES en espèces (111 000 F) — dont
     une de 100 000 F, qui lui a annoncé ce soir-là 100 000 F de manque.

     C'est exactement le défaut que le commentaire de cette fonction
     dénonce plus haut : un écart faux est pire qu'un écart absent, parce
     qu'on y croit — et parce qu'il accuse un vendeur. */
  const s = Math.max(0, parseInt(sorties) || 0);
  const attendu = f + v - s;
  /* Compté VIDE n'est pas compté ZÉRO. Une caisse vraiment vide est une
     information grave ; un champ pas encore rempli n'en est pas une. On
     ne calcule donc aucun écart tant que rien n'a été tapé. */
  const rienCompte = compte === "" || compte === null || compte === undefined;
  const c = rienCompte ? null : Math.max(0, parseInt(compte) || 0);
  return {
    attendu,
    sorties: s,
    compte: c,
    ecart: c === null ? null : c - attendu,
    fiable: fondSur === "ouverture",
    origine: CONFIANCE[fondSur] || CONFIANCE.saisi,
  };
};


// ════════════════════════════════════════════════════════════════════
// CE QUI SORT DU TIROIR — 23 décembre 2026
// ════════════════════════════════════════════════════════════════════
//
// Deux trous trouvés en lisant la sauvegarde du patron, sans rapport
// l'un avec l'autre :
//
//   1. LA CLÔTURE OUBLIAIT LES DÉPENSES (voir ecartCaisse ci-dessus).
//
//   2. LES PAIEMENTS FOURNISSEURS N'EXISTAIENT NULLE PART. 4 020 000 F
//      versés d'après `dettes_fournisseurs`, zéro ligne dans
//      `historique`. L'argent sortait du commerce sans exister.
//
// POURQUOI UN TYPE À PART, ET PAS UNE « DÉPENSE ». Le bénéfice se
// calcule `marge - depenses`, et la marge a DÉJÀ déduit le prix d'achat
// des articles vendus. Enregistrer un règlement de fournisseur en
// dépense aurait soustrait deux fois le coût de la même marchandise —
// 4 millions de bénéfice en moins, pour une correction censée aider.
//
//      UN PAIEMENT FOURNISSEUR EST UN MOUVEMENT DE CAISSE,
//      PAS UNE CHARGE. La charge a été comptée à la vente.
//
// Les calculs de bénéfice (rapport.js, dossier.js, compta.js,
// analytics.js) testent `h.type === "depense"` nommément : ce type les
// traverse donc sans rien fausser, et c'est voulu.
//
// POURQUOI ICI ET PAS DANS UN FICHIER NEUF. En l'écrivant à part, j'ai
// fabriqué une TROISIÈME copie du calcul de caisse — alors qu'il y en
// avait déjà deux qui divergeaient (ecartCaisse, testée mais appelée
// nulle part, et le calcul recopié dans Cloture.jsx). La caisse n'a
// qu'un seul endroit : celui-ci.

// Le type d'un règlement de fournisseur dans l'historique.
export const TYPE_PAIEMENT_FOURNISSEUR = "paiement_fournisseur";

/* TOUT CE QUI FAIT SORTIR DE L'ARGENT DU COMMERCE.
   « retour » n'en est pas : il est déjà déduit des ventes par la
   clôture, l'ajouter ici le compterait deux fois. */
export const TYPES_SORTIE = ["depense", TYPE_PAIEMENT_FOURNISSEUR];

/* UNE LIGNE ANNULÉE NE SORT PLUS D'ARGENT — 28 décembre 2026.

   Quand on annule une entrée de stock payée, son règlement fournisseur
   n'est PAS supprimé : on lui pose `annule` et il cesse d'être compté.
   La ligne reste dans le journal, visible, marquée.

   Supprimer aurait été plus simple, et c'est pour ça qu'on ne le fait
   pas : un journal dont les lignes disparaissent ne prouve plus rien,
   et c'est ce journal qui sert à expliquer un écart de caisse trois
   semaines plus tard. Voir annulerEntree.js.

   Le contrôle est ici, dans la définition d'une sortie, et pas dans
   chacun des écrans qui la somment — le projet a déjà payé le prix
   d'un même chiffre calculé à deux endroits. */
export const estSortie = (h) =>
  TYPES_SORTIE.includes(h?.type) && !h?.details_facture?.annule;

/* CE QUI EST SORTI, PAR MODE DE PAIEMENT.

   On ne regarde pas que les espèces : une dépense réglée par Wave sort
   du compte Wave, pas du tiroir. Confondre les deux ferait réapparaître
   exactement le bug qu'on corrige, à l'envers. */
export const sortiesParMode = (historique = [], { date = null, vendeur = null } = {}) => {
  const tot = {};
  (historique || []).forEach(h => {
    if (!estSortie(h)) return;
    if (date && h.date_iso !== date) return;
    if (vendeur && vendeur !== "tous" && (h.vendeur_nom || "Patron") !== vendeur) return;
    Object.entries(repartitionPaiement(h)).forEach(([mode, montant]) => {
      tot[mode] = (tot[mode] || 0) + (montant || 0);
    });
  });
  return tot;
};

export const sortiesEspeces = (historique, filtre) =>
  sortiesParMode(historique, filtre).especes || 0;
