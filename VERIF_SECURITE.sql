-- ============================================================
-- VÉRIFICATION DE SÉCURITÉ DE LA BASE GOLLAM
-- ============================================================
--
-- POURQUOI CE FICHIER.
-- Les tests de l'application lisent les fichiers SQL du dépôt : ils
-- vérifient que les protections sont ÉCRITES. Ils ne peuvent pas
-- vérifier qu'elles sont APPLIQUÉES sur la vraie base. Si une migration
-- n'a jamais été exécutée, le verrou n'existe pas en réalité et le test
-- reste vert quand même. Ce fichier comble exactement ce trou.
--
-- CE QU'IL NE FAIT PAS : il ne lit AUCUNE donnée de client. Ni nom, ni
-- téléphone, ni e-mail, ni montant. Uniquement des noms de tables, des
-- oui/non et des compteurs. Il ne modifie rien non plus : ce sont des
-- lectures seules.
--
-- COMMENT S'EN SERVIR.
-- Supabase → SQL Editor → coller → Run. Les questions se succèdent ;
-- lis chaque résultat avant de passer au suivant. La 7 bis se lance
-- SÉPARÉMENT, et seulement si la 7 dit que la table existe.
--
-- À RELIRE À CHAQUE MIGRATION PASSÉE : c'est le seul endroit qui dit ce
-- que ta base fait VRAIMENT. Les tests, eux, ne lisent que les fichiers.
-- ============================================================


-- ------------------------------------------------------------
-- 1. RLS : LA PROTECTION PRINCIPALE
-- ------------------------------------------------------------
-- RLS (Row Level Security) est ce qui empêche un commerçant de lire les
-- données d'un autre. La clé publique de l'application est, par nature,
-- lisible par tout le monde : RLS est donc la SEULE chose qui sépare
-- réellement tes 13 commerçants les uns des autres.
--
-- À LIRE AINSI : toute ligne où rls_active vaut false est un problème,
-- et les tables sans RLS sortent EN PREMIER exprès. Une table avec
-- rls_active = true mais nb_regles = 0 est fermée à tout le monde
-- (parfois voulu, souvent un oubli).

select
  c.relname                                    as table_,
  c.relrowsecurity                             as rls_active,
  (select count(*) from pg_policies p
    where p.schemaname = 'public'
      and p.tablename = c.relname)              as nb_regles
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind = 'r'
order by c.relrowsecurity asc, nb_regles asc, c.relname;


-- ------------------------------------------------------------
-- 2. LES VERROUS POSÉS PAR LES MIGRATIONS SONT-ILS LÀ ?
-- ------------------------------------------------------------
-- Ces fonctions et déclencheurs sont ce qui empêche, EN BASE :
--   gollam_abonnement_protege : de s'offrir un abonnement Entreprise
--   gollam_membre_protege     : à un vendeur de se promouvoir gérant
--   utiliser_code             : de réutiliser un code d'activation
--   est_admin                 : à l'adresse admin de voyager jusqu'au
--                               navigateur (c'est le point que je t'ai
--                               signalé : si present = true, tu peux
--                               retirer VITE_ADMIN_EMAIL de Cloudflare)
--
-- À LIRE AINSI : chaque ligne doit afficher present = true. Un false
-- signifie que la migration correspondante n'est pas passée, et que la
-- protection n'existe pas — même si le test de l'application est vert.

with attendus(nom, genre) as (
  values
    ('est_admin',                 'fonction'),
    ('gollam_abonnement_protege', 'fonction'),
    ('gollam_membre_protege',     'fonction'),
    ('gollam_mes_appartenances',  'fonction'),
    ('gollam_mes_boutiques',      'fonction'),
    ('gollam_plan_boutique',      'fonction'),
    ('utiliser_code',             'fonction'),
    ('marquer_message_lu',        'fonction'),
    ('admin_activite',            'fonction')
)
select
  a.nom,
  a.genre,
  exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = a.nom
  ) as present
from attendus a
order by present asc, a.nom;


-- ------------------------------------------------------------
-- 3. LES DÉCLENCHEURS SONT-ILS ACTIFS ?
-- ------------------------------------------------------------
-- Une fonction peut exister sans être branchée. Le déclencheur est ce
-- qui la fait tourner à chaque écriture. Les deux doivent être là.
--
-- À LIRE AINSI : les deux lignes doivent afficher present = true.

with attendus(nom) as (
  values ('gollam_abonnement_protege'), ('gollam_membre_protege')
)
select
  a.nom,
  exists (
    select 1 from pg_trigger t
    where t.tgname = a.nom and not t.tgisinternal
  ) as present
from attendus a
order by present asc, a.nom;


-- ------------------------------------------------------------
-- 4. LES COLONNES DES DERNIÈRES MIGRATIONS SONT-ELLES LÀ ?
-- ------------------------------------------------------------
-- Pas de la sécurité : des fonctionnalités récentes. Si une colonne
-- manque, la fonctionnalité correspondante ne marche pas, mais
-- l'application ne plante pas pour autant — elle retombe sur l'ancien
-- comportement, volontairement, pour ne casser personne pendant une
-- mise à jour. Ce qui veut aussi dire qu'un oubli passe inaperçu.
--
--   clients.photo / photo_min : la photo du client (migration 62)
--   produits.voix             : l'étiquette vocale (migration 61)

with attendus(table_, colonne) as (
  values
    ('clients',  'photo'),
    ('clients',  'photo_min'),
    ('produits', 'voix')
)
select
  a.table_,
  a.colonne,
  exists (
    select 1 from information_schema.columns c
    where c.table_schema = 'public'
      and c.table_name = a.table_
      and c.column_name = a.colonne
  ) as present
from attendus a
order by present asc, a.table_, a.colonne;


-- ============================================================
-- 5. LE STOCKAGE DES DISCUSSIONS EST-IL FERMÉ ? (migration 50)
-- ============================================================
-- LA PLUS IMPORTANTE DES CINQ. Avant la migration 50, ce dossier était
-- public et listable avec la clé publique : les photos et notes vocales
-- des discussions de TOUTES les boutiques étaient téléchargeables par un
-- inconnu, sans compte.
--
-- public doit valoir false. S'il vaut true, arrête tout et passe
-- SUPABASE_MIGRATION_50.sql avant n'importe quoi d'autre.
--
-- Si la ligne est absente, le dossier n'existe pas encore : il se crée
-- au premier envoi de fichier, et il faudra relancer cette question.

select id, public as encore_public
  from storage.buckets
 where id = 'chat-media';


-- ============================================================
-- 6. LE VERROU ANTI-DOUBLON EXISTE-T-IL ? (migration 51)
-- ============================================================
-- C'est lui qui garantit qu'une même opération ne s'enregistre qu'UNE
-- fois : une vente rejouée après une coupure, un bon de livraison qui
-- sort le stock, un bon de vente encaissé deux fois d'un doigt tremblant.
-- Sans cet index, ce n'est plus la base qui protège — c'est la chance.
--
-- Les deux lignes doivent dire true.

select 'colonne historique.op_id' as verrou,
       exists (
         select 1 from information_schema.columns
          where table_schema = 'public' and table_name = 'historique'
            and column_name = 'op_id'
       ) as en_place
union all
select 'index unique historique_op_id_unique',
       exists (
         select 1 from pg_indexes
          where schemaname = 'public' and tablename = 'historique'
            and indexname = 'historique_op_id_unique'
       );


-- ============================================================
-- 7. L'ADMINISTRATION TIENT-ELLE ENCORE À UNE ADRESSE E-MAIL ? (migration 63)
-- ============================================================
-- Tant que la 63 n'est pas passée, l'accès administrateur dépend de
-- l'adresse e-mail du patron, écrite en dur dans la base. En changer un
-- jour lui ferait perdre l'accès à ses propres codes d'activation.
--
-- Les quatre lignes doivent dire true. ATTENTION à la troisième : si la
-- table existe mais qu'elle est VIDE, plus personne n'est administrateur.
-- C'est pour ça que la migration se passe en deux fois, avec une
-- vérification au milieu.

select 'table admins' as etape,
       exists (select 1 from information_schema.tables
                where table_schema = 'public' and table_name = 'admins') as fait
union all
select 'admins protégée (sécurité au niveau des lignes)',
       coalesce((select c.relrowsecurity from pg_class c
                  join pg_namespace n on n.oid = c.relnamespace
                 where n.nspname = 'public' and c.relname = 'admins'), false)
union all
select 'est_admin() lit la table, plus l''adresse e-mail',
       coalesce((select pg_get_functiondef(p.oid) like '%from admins%'
                   from pg_proc p
                   join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'public' and p.proname = 'est_admin'
                  limit 1), false);


-- ------------------------------------------------------------
-- 7 bis. COMBIEN D'ADMINISTRATEURS ? À lancer SÉPARÉMENT, et
--        seulement si la question 7 a répondu true à « table admins ».
-- ------------------------------------------------------------
-- Pourquoi à part : nommer une table qui n'existe pas fait échouer la
-- requête ENTIÈRE avant de l'exécuter. Mise dans le bloc au-dessus, elle
-- aurait planté exactement dans le cas qu'elle sert à détecter.
--
-- Doit afficher au moins 1. Si elle affiche 0, la table existe mais elle
-- est vide : PLUS PERSONNE n'est administrateur, et il faut relancer la
-- partie A de SUPABASE_MIGRATION_63.sql avec la bonne adresse.

select count(*) as administrateurs from admins;
