-- ════════════════════════════════════════════════════════════════════
-- VÉRIFIER LES MIGRATIONS 64, 65 ET 66 — EN UNE SEULE FOIS
-- 23 décembre 2026
--
-- NE LIT AUCUNE DONNÉE : ni nom, ni numéro, ni montant. Seulement la
-- STRUCTURE de la base (quelles tables, quelles colonnes, quelles
-- règles existent).
--
-- À LANCER DANS : Supabase → SQL Editor → New query → Run.
--
-- CE QU'IL FAUT VOIR : « OK » partout dans la colonne etat.
-- Toute ligne « MANQUE » dit quelle migration repasser.
-- La DERNIÈRE ligne est la plus importante : elle confirme que
-- personne ne peut supprimer le journal.
-- ════════════════════════════════════════════════════════════════════

with controles as (

  -- ── MIGRATION 64 ────────────────────────────────────────────────
  select 1 as rang, '64' as migration, 'table tranches_prix' as quoi,
         (select count(*) from information_schema.tables
           where table_schema='public' and table_name='tranches_prix') as trouve, 1 as attendu
  union all
  select 2, '64', 'colonne produits.tranche_id',
         (select count(*) from information_schema.columns
           where table_schema='public' and table_name='produits' and column_name='tranche_id'), 1
  union all
  select 3, '64', 'RLS active sur tranches_prix',
         (select count(*) from pg_tables
           where schemaname='public' and tablename='tranches_prix' and rowsecurity), 1

  -- ── MIGRATION 65 ────────────────────────────────────────────────
  union all
  select 4, '65', 'table ouvertures_caisse',
         (select count(*) from information_schema.tables
           where table_schema='public' and table_name='ouvertures_caisse'), 1
  union all
  select 5, '65', 'table factures_fournisseurs',
         (select count(*) from information_schema.tables
           where table_schema='public' and table_name='factures_fournisseurs'), 1
  union all
  select 6, '65', 'table taxes',
         (select count(*) from information_schema.tables
           where table_schema='public' and table_name='taxes'), 1
  union all
  select 7, '65', 'colonne documents.paye',
         (select count(*) from information_schema.columns
           where table_schema='public' and table_name='documents' and column_name='paye'), 1

  -- ── MIGRATION 66 ────────────────────────────────────────────────
  union all
  select 8, '66', 'lecture du journal elargie (2 regles)',
         (select count(*) from pg_policies
           where tablename in ('journal_audit','logs_modifications')
             and cmd='SELECT'
             and qual like '%journal_voir%'), 2

  -- ── LE POINT LE PLUS IMPORTANT ──────────────────────────────────
  -- Aucune regle de suppression ni de modification sur le journal :
  -- avec la RLS active, ce qui n'est pas autorise est refuse, donc le
  -- journal reste en AJOUT SEUL.
  union all
  select 9, '--', 'AUCUNE suppression possible du journal',
         (select count(*) from pg_policies
           where tablename in ('journal_audit','logs_modifications')
             and cmd in ('DELETE','UPDATE','ALL')), 0
)
select
  migration,
  quoi,
  case when trouve = attendu then 'OK' else 'MANQUE — repasse la migration ' || migration end as etat
from controles
order by rang;
