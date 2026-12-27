-- ════════════════════════════════════════════════════════════════
-- MIGRATION 70 — POUVOIR RAPPELER CELUI QUI A DÉCROCHÉ
-- 27 décembre 2026
--
-- Le panneau « Mes utilisateurs » (migration 69) montre qu'un client
-- s'est tu depuis 66 jours. Et ensuite ? Il faut ressortir son numéro
-- d'ailleurs. Un tableau qu'on regarde sans pouvoir agir dessus ne
-- sert qu'à se faire du souci.
--
-- `boutiques` n'a pas de téléphone. `abonnements` en a un depuis la
-- migration 21, et `boutiques.id` EST l'identifiant du propriétaire
-- (la table référence auth.users en clé primaire). On joint donc,
-- sans rien ajouter nulle part.
--
-- JOINTURE EXTERNE, et c'est important : un commerçant inscrit sans
-- ligne d'abonnement doit rester dans la liste, sans téléphone. Une
-- jointure ordinaire le ferait disparaître du panneau — et ce serait
-- justement un de ceux qu'il faut appeler.
--
-- Le type de retour change, donc il faut DROP avant CREATE : Postgres
-- refuse un CREATE OR REPLACE qui modifie les colonnes rendues.
--
-- CE QUI NE CHANGE PAS : toujours aucun montant, aucun nom de client,
-- aucun article. On ajoute de quoi joindre les gens, pas de quoi lire
-- leur commerce.
-- ════════════════════════════════════════════════════════════════

drop function if exists gollam_admin_boutiques();

create or replace function gollam_admin_boutiques()
returns table (
  boutique_id   uuid,
  nom           text,
  ville         text,
  email         text,
  telephone     text,
  creee_le      timestamptz,
  derniere_op   text,
  ops_30j       bigint,
  membres       bigint
)
language sql
security definer
set search_path = public
as $$
  select
    b.id,
    b.nom,
    b.ville,
    coalesce(b.email, a.email),      -- celui de la boutique d'abord
    a.telephone,
    b.created_at,
    (select max(h.date_iso) from historique h where h.boutique_id = b.id),
    (select count(*) from historique h
      where h.boutique_id = b.id
        and h.date_iso >= to_char(current_date - 30, 'YYYY-MM-DD')),
    (select count(*) from membres m where m.boutique_id = b.id)
  from boutiques b
  left join abonnements a on a.proprietaire_id = b.id
  where est_admin()
  order by b.created_at desc;
$$;

revoke all on function gollam_admin_boutiques() from public, anon;
grant execute on function gollam_admin_boutiques() to authenticated;


-- ─────────────────────────────────────────────────────────────────
-- VÉRIFICATIONS
-- ─────────────────────────────────────────────────────────────────

-- a) LE TEST QUI COMPTE : le même nombre qu'avant la migration.
--    Tu avais 21. Si ce chiffre a bougé, la jointure a mangé des
--    boutiques — préviens-moi, ne continue pas.
select count(*) as boutiques_visibles from gollam_admin_boutiques();

-- b) Combien ont un numéro utilisable. Ne renvoie que des compteurs,
--    aucun numéro n'est affiché.
select
  count(*) filter (where telephone is not null and telephone <> '') as avec_telephone,
  count(*) filter (where email is not null and email <> '')         as avec_email,
  count(*)                                                          as total
from gollam_admin_boutiques();
