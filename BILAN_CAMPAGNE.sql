-- =====================================================================
-- BILAN DE CAMPAGNE GOLLAM — à coller dans Supabase → SQL Editor
--
-- Volontairement : aucun email, aucun numéro de téléphone.
-- On ne sort que le nom de boutique, les dates et les compteurs.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. LES NOUVEAUX COMPTES, depuis hier
--    « plan » dit s'ils sont en essai gratuit ou en abonnement payé.
--    « jours_restants » = combien de jours avant que l'essai expire.
-- ---------------------------------------------------------------------
select
  a.nom                                as boutique,
  a.plan,
  a.montant,
  a.created_at::date                   as inscrit_le,
  a.date_fin::date                     as expire_le,
  (a.date_fin::date - current_date)    as jours_restants
from abonnements a
where a.created_at >= current_date - 1
order by a.created_at;


-- ---------------------------------------------------------------------
-- 2. EST-CE QU'ILS TRAVAILLENT VRAIMENT ?
--    C'est LA question. Une boutique inscrite qui n'a aucune opération
--    n'est pas un client : c'est une installation.
--    « derniere_op » après ton départ = il s'en sert tout seul.
-- ---------------------------------------------------------------------
select
  b.nom                                                          as boutique,
  count(*) filter (where h.created_at::date = current_date)      as ops_aujourdhui,
  count(*) filter (where h.created_at::date = current_date - 1)  as ops_hier,
  count(*) filter (where h.type = 'vente')                       as dont_ventes,
  max(h.created_at)                                              as derniere_op
from historique h
join boutiques b on b.id = h.boutique_id
where h.created_at >= current_date - 1
group by b.nom
order by max(h.created_at) desc;


-- ---------------------------------------------------------------------
-- 3. LES INSTALLÉS QUI N'ONT RIEN FAIT
--    Ceux-là, il faut aller les voir. Pas leur écrire.
-- ---------------------------------------------------------------------
select
  b.nom              as boutique,
  b.ville,
  b.created_at::date as cree_le
from boutiques b
where not exists (
  select 1 from historique h
  where h.boutique_id = b.id
    and h.created_at >= b.created_at + interval '1 hour'
)
order by b.created_at desc;


-- ---------------------------------------------------------------------
-- 4. VUE D'ENSEMBLE DE LA CAMPAGNE
-- ---------------------------------------------------------------------
select
  count(*)                                              as boutiques_total,
  count(*) filter (where created_at >= current_date - 1) as creees_depuis_hier,
  count(*) filter (where created_at >= current_date)     as creees_aujourdhui
from boutiques;
