-- Migration 49 : l'écran Admin sait enfin QUI SE SERT de Gollam
--
-- Le problème : l'écran Admin répondait à « qui me paie ? » mais pas à
-- « qui travaille vraiment avec l'app ? ». Pendant la campagne terrain,
-- c'est pourtant la seule question qui compte : une boutique installée
-- qui n'a aucune opération n'est pas un client, c'est une installation.
--
-- Pourquoi une FONCTION et pas une vue : une vue en security definer
-- laisserait n'importe quel utilisateur connecté lire l'activité de tous
-- les autres commerçants. Ici le `where est_admin()` est DANS la requête :
-- si l'appelant n'est pas l'admin, la fonction ne renvoie aucune ligne.
-- Aucune donnée de vente n'en sort — ni montant, ni client, ni produit :
-- seulement des dates et des compteurs.
--
-- À coller dans Supabase → SQL Editor → RUN. Idempotent, sans risque.

create or replace function admin_activite()
returns table (
  proprietaire_id uuid,
  derniere_op     timestamptz,
  ops_total       bigint,
  ops_7j          bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select
    b.proprietaire_id,
    max(h.created_at)                                                   as derniere_op,
    count(h.id)                                                         as ops_total,
    count(h.id) filter (where h.created_at >= now() - interval '7 days') as ops_7j
  from boutiques b
  left join historique h on h.boutique_id = b.id
  where est_admin()
  group by b.proprietaire_id;
$$;

revoke all on function admin_activite() from public;
grant execute on function admin_activite() to authenticated;

-- Vérification : connecté avec le compte admin, ceci doit renvoyer une ligne
-- par boutique. Avec n'importe quel autre compte, zéro ligne.
-- select * from admin_activite();
