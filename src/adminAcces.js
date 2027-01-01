/* ════════════════════════════════════════════════════════════
   L'EMAIL ADMIN DANS UNE BOUTIQUE : TOUT OU RIEN — 1er janvier 2027

   Décision d'Amadou : son email (celui de l'administrateur de Gollam),
   là où quelqu'un l'ajoute dans son équipe, doit avoir TOUS les accès —
   ou ne pas être ajouté du tout. Pas de demi-mesure, pas de « simple
   vendeur » pour cet email.

   ET C'EST LE PROPRIÉTAIRE QUI DÉCIDE. S'il accepte, c'est tout. S'il
   refuse, ça ne passe pas. Rien n'est caché, rien ne s'impose à lui, et
   il peut retirer quand il veut. C'est cette phrase — « le patron
   choisit » — qui sépare ceci d'une porte dérobée : on ne donne jamais
   à l'email admin un accès que le patron ne contrôle pas.

   Ce fichier ne fait que du CALCUL et une petite lecture. Le vrai verrou
   est côté base (migration 77, trigger `gollam_membre_admin_plein`) :
   l'écran ne fait que rendre le choix visible et clair. */
import { permsDe, TOUTES_PERMS } from "./permissions";

/* Une fiche a-t-elle DÉJÀ tous les accès ? Sert à ne pas reproposer le
   choix à un patron qui l'a déjà fait (pas de harcèlement), et à repérer
   les fiches d'admin encore à moitié (bannière « à revoir »). */
export const aTousLesAcces = ({ role, permissions } = {}) => {
  if (role !== "gerant") return false;
  const eff = permsDe({ estOwner: false, role, permissions });
  return TOUTES_PERMS.every((k) => eff[k] === true);
};

/* TOUT OU RIEN, MÊME SUR L'EXISTANT. L'accès de l'admin est SUSPENDU
   tant qu'il n'a pas tout, dans une boutique qui n'est pas la sienne.
   Ne fait que restreindre son propre écran — n'accorde jamais rien. */
export const accesAdminSuspendu = ({ estAdmin, estOwner, vueGlobale, monMembre } = {}) =>
  !!estAdmin && !estOwner && !vueGlobale && !!monMembre
  && !aTousLesAcces({ role: monMembre.role, permissions: monMembre.permissions });

/* Parmi une liste d'emails, lesquels sont ceux d'un administrateur ?

   On ne demande QUE pour des emails qu'on a déjà sous les yeux (ceux de
   l'équipe affichée, ou l'email qu'on est en train d'ajouter) : la base
   ne rend jamais l'email admin à qui ne l'a pas déjà. Best-effort : en
   cas de souci réseau, on rend une liste vide — l'écran se comporte
   alors comme avant, sans rien casser. */
export const emailsAdminParmi = async (supabase, emails) => {
  const liste = [
    ...new Set((emails || []).map((e) => String(e || "").trim().toLowerCase()).filter(Boolean)),
  ];
  if (!liste.length) return [];
  try {
    const { data, error } = await supabase.rpc("gollam_emails_admin_parmi", { p_emails: liste });
    if (error || !Array.isArray(data)) return [];
    return data.map((e) => String(e).trim().toLowerCase()).filter(Boolean);
  } catch {
    return [];
  }
};
