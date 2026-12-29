/* QUELS ÉCRANS SERVENT — 29 décembre 2026.

   Demandé par l'éditeur : savoir ce que les commerçants font de Gollam.
   Les types d'opérations se comptent déjà dans l'historique, mais ils ne
   disent pas si quelqu'un OUVRE un écran sans rien y faire. C'est
   pourtant le signe le plus utile : un écran ouvert souvent et jamais
   suivi d'une action, c'est un écran qu'on ne comprend pas.

   TROIS RÈGLES, ET LES DEUX PREMIÈRES SONT DANS LA FORME DE LA TABLE
   (migration 75), pas dans une promesse — une promesse se contourne,
   une clé primaire non :

   · un compteur par jour, pas une trace. On ne peut pas reconstituer
     la journée de quelqu'un : l'heure n'est pas enregistrée ;
   · par boutique, pas par personne. Aucun `user_id`, donc un patron ne
     peut pas s'en servir pour surveiller son vendeur non plus ;
   · ça ne doit JAMAIS gêner le commerçant. Pas d'attente, pas d'erreur
     affichée, pas de nouvelle tentative. Si ça rate, ça rate en
     silence — un compteur de statistiques n'a pas le droit de retarder
     une vente d'un dixième de seconde.

   C'est écrit dans l'écran Crédits, en clair. Mesurer sans le dire,
   c'est ce que je lui ai déconseillé de faire. */
import { supabase } from "./supabase";

/* On ne renote pas le même écran avant ce délai. Sans ça, un va-et-vient
   entre deux onglets écrirait dix fois en quelques secondes : le chiffre
   mesurerait la nervosité du doigt, pas l'usage de l'écran. */
export const DELAI_MS = 60_000;

const vus = new Map(); // "boutique|ecran" -> horodatage du dernier envoi

export const aRenoter = (boutiqueId, ecran, maintenant = Date.now(), memoire = vus) => {
  if (!boutiqueId || !ecran) return false;
  const cle = `${boutiqueId}|${ecran}`;
  const avant = memoire.get(cle);
  if (avant !== undefined && maintenant - avant < DELAI_MS) return false;
  memoire.set(cle, maintenant);
  return true;
};

export const oublierTout = () => vus.clear();

export const noterEcran = (boutiqueId, ecran) => {
  if (!aRenoter(boutiqueId, ecran)) return Promise.resolve(false);
  /* Volontairement sans `await` chez l'appelant : on ne fait attendre
     personne pour un compteur. L'échec est avalé — pas de message, pas
     de reprise. */
  return Promise.resolve(
    supabase.rpc("gollam_noter_ecran", { p_boutique: boutiqueId, p_ecran: String(ecran).slice(0, 32) })
  ).then(() => true).catch(() => false);
};
