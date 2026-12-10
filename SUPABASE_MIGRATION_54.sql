-- =====================================================================
-- MIGRATION 54 — URGENCE : RÉPARER LA RÉCURSION CAUSÉE PAR LA 53
--
-- CE QUI S'EST PASSÉ. Ma migration 53 a réécrit "membres_owner" ainsi :
--     using (boutique_id in (select id from boutiques where ...))
-- Or la policy "boutiques_membre_select" dit, elle :
--     using (id in (select boutique_id from membres where ...))
--
-- Lire membres déclenche la policy de boutiques, qui déclenche la policy
-- de membres, qui déclenche celle de boutiques… Postgres s'arrête et
-- renvoie 42P17 « infinite recursion detected in policy ».
--
-- CONSÉQUENCE : plus aucune lecture ne passait — produits, historique,
-- clients, crédits, documents. L'application était inutilisable pour
-- tout le monde. L'erreur est de moi : j'ai refermé une porte sans voir
-- que boutiques et membres se citaient mutuellement.
--
-- LE CORRECTIF. On ne revient pas en arrière : les deux trous de la 53
-- sont réels et doivent rester fermés. On casse le cycle en passant par
-- deux fonctions SECURITY DEFINER. Une telle fonction s'exécute avec les
-- droits de son propriétaire et ne redéclenche donc pas les policies :
-- la chaîne s'arrête net.
--
-- C'est aussi plus rapide : la question « quelles boutiques sont à moi »
-- est posée une fois, directement.
--
-- À COLLER DANS : Supabase → SQL Editor → Run. EN PRIORITÉ.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. LES DEUX QUESTIONS DE BASE, POSÉES SANS DÉCLENCHER DE POLICY
-- ---------------------------------------------------------------------

-- Les boutiques que je possède réellement.
create or replace function gollam_mes_boutiques()
returns setof uuid
language sql
security definer
stable
set search_path = public
as $$
  select id from boutiques where proprietaire_id = auth.uid();
$$;

-- Les boutiques où je suis inscrit comme membre.
create or replace function gollam_mes_appartenances()
returns setof uuid
language sql
security definer
stable
set search_path = public
as $$
  select boutique_id from membres where user_id = auth.uid();
$$;

revoke all on function gollam_mes_boutiques() from public, anon;
revoke all on function gollam_mes_appartenances() from public, anon;
grant execute on function gollam_mes_boutiques() to authenticated;
grant execute on function gollam_mes_appartenances() to authenticated;


-- ---------------------------------------------------------------------
-- 2. LES DEUX POLICIES QUI FORMAIENT LE CYCLE
-- ---------------------------------------------------------------------

-- membres : l'appartenance découle toujours d'une boutique réellement
-- possédée (c'est le correctif de la 53, on le garde), mais la question
-- est posée par la fonction, qui ne rappelle pas la policy de boutiques.
drop policy if exists "membres_owner" on membres;
create policy "membres_owner" on membres for all
  using (boutique_id in (select gollam_mes_boutiques()))
  with check (boutique_id in (select gollam_mes_boutiques()));

-- boutiques : un membre voit la boutique où il travaille. Même principe
-- dans l'autre sens, pour que le cycle soit rompu des deux côtés.
drop policy if exists "boutiques_membre_select" on boutiques;
create policy "boutiques_membre_select" on boutiques for select
  using (id in (select gollam_mes_appartenances()));


-- =====================================================================
-- VÉRIFICATIONS
-- =====================================================================

-- a) Les deux fonctions existent
select proname from pg_proc
 where proname in ('gollam_mes_boutiques', 'gollam_mes_appartenances');

-- b) Plus aucune policy de membres ne cite directement boutiques
select polname, pg_get_expr(polqual, polrelid) as regle
  from pg_policy where polrelid = 'membres'::regclass;

-- c) LE TEST QUI COMPTE : cette requête doit répondre sans erreur.
--    Si elle renvoie 42P17, préviens-moi immédiatement.
select count(*) from produits;
