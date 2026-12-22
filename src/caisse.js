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

export const ecartCaisse = ({ fond, ventesEspeces, compte, fondSur = "saisi" }) => {
  const f = Math.max(0, parseInt(fond) || 0);
  const v = parseInt(ventesEspeces) || 0;
  const attendu = f + v;
  /* Compté VIDE n'est pas compté ZÉRO. Une caisse vraiment vide est une
     information grave ; un champ pas encore rempli n'en est pas une. On
     ne calcule donc aucun écart tant que rien n'a été tapé. */
  const rienCompte = compte === "" || compte === null || compte === undefined;
  const c = rienCompte ? null : Math.max(0, parseInt(compte) || 0);
  return {
    attendu,
    compte: c,
    ecart: c === null ? null : c - attendu,
    fiable: fondSur === "ouverture",
    origine: CONFIANCE[fondSur] || CONFIANCE.saisi,
  };
};
