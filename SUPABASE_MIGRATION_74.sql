-- =====================================================================
-- MIGRATION 74 — LA DÉSACTIVATION DOIT ÊTRE UNE SERRURE, PAS UN RIDEAU
-- 29 décembre 2026
-- =====================================================================
--
-- La migration 73 a ajouté `membres.actif` et l'a protégée contre
-- l'employé lui-même. Mais une colonne ne refuse rien toute seule.
--
-- `gollam_mes_appartenances()` est la fonction que les politiques de
-- sécurité interrogent pour savoir à quelles boutiques un compte a
-- droit. Tant qu'elle ignore `actif`, un employé désactivé garde
-- l'accès à TOUTES les données de la boutique : il suffit d'appeler
-- l'API directement, sans passer par l'application. Le filtre posé
-- dans l'écran ne serait qu'un rideau.
--
-- Une ligne. C'est ce qui sépare « on ne le voit plus » de « il ne
-- peut plus entrer ».
--
-- LA PRÉCAUTION QUI COMPTE : le propriétaire ne passe PAS par cette
-- fonction — il est reconnu par `gollam_mes_boutiques()`, sur
-- `proprietaire_id`. Un patron ne peut donc pas se verrouiller hors de
-- sa propre boutique avec cette migration, même en se désactivant
-- lui-même par erreur.
-- =====================================================================

create or replace function gollam_mes_appartenances()
returns setof uuid
language sql
security definer
stable
set search_path = public
as $$
  select boutique_id from membres
   where auth.uid() is not null
     and user_id = auth.uid()
     and actif;
$$;

grant execute on function gollam_mes_appartenances() to anon, authenticated;


-- =====================================================================
-- VÉRIFICATION
-- =====================================================================
-- `serrure_posee` doit valoir 1. `desactives` dit combien de personnes
-- sont actuellement privées d'accès — 0 juste après la migration 73,
-- puisqu'elle n'avait désactivé personne.
select
  (select count(*) from pg_proc
    where proname = 'gollam_mes_appartenances'
      and prosrc like '%and actif%')                 as serrure_posee,
  (select count(*) from membres where not actif)     as desactives,
  (select count(*) from membres where actif)         as actifs;
