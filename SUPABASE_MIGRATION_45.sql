-- ============================================================
-- MIGRATION 45 — Grille d'abonnement à trois plans
-- ============================================================
--
-- Avant : un prix unique (18 000 F/mois) et trois états (essai | actif | expire).
-- Après : trois plans (gratuit | pro | entreprise) et un prix qui suit le
--         nombre de boutiques — 5 000 F chacune, plafonné à 25 000 F.
--
-- Pourquoi : l'entreprise de l'oncle (3 boutiques, 8 personnes) payait
-- exactement comme un commerçant seul avec 40 articles. Le prix ne suivait pas
-- la valeur : trop cher en bas, bien trop bas en haut.
--
-- Cette migration ne supprime rien et ne bloque personne.

-- 1. Les anciens abonnés payants deviennent « pro ».
--    'essai' et 'expire' gardent leur sens : le premier est l'essai en cours,
--    le second déclenche l'écran d'offre puis la bascule en gratuit.
update abonnements set plan = 'pro' where plan = 'actif';

-- 2. Le nouveau défaut est le plan gratuit, pas un état d'erreur.
alter table abonnements alter column plan set default 'gratuit';

-- 3. Les valeurs acceptées. Le CHECK protège contre une faute de frappe qui
--    ferait silencieusement retomber un client payant en gratuit.
alter table abonnements drop constraint if exists abonnements_plan_valide;
alter table abonnements add constraint abonnements_plan_valide
  check (plan in ('essai', 'gratuit', 'pro', 'entreprise', 'expire'));

-- 4. Le montant suit maintenant le nombre de boutiques.
--    18 000 était l'ancien tarif unique : on le remplace par le prix réel du
--    client, calculé sur ses boutiques (5 000 chacune, plafond 25 000).
alter table abonnements alter column montant set default 5000;

-- AUCUN prix existant ne monte. Un client qui paie deja 18 000 F et qui tient
-- 5 boutiques passerait a 25 000 F : on lui augmenterait son tarif sans l'avoir
-- prevenu. C'est ce qui fait partir un commercant pour de bon, et ce qui se
-- raconte. Chacun garde le plus bas des deux montants.
update abonnements a
set montant = least(
      coalesce(nullif(a.montant, 0), 2147483647),
      least(
        greatest((select count(*) from boutiques b where b.proprietaire_id = a.proprietaire_id), 1) * 5000,
        25000))
where a.plan in ('pro', 'entreprise');

-- 5. Le nombre de boutiques facturées, figé au moment du paiement.
--    Sans cette colonne, ouvrir une boutique changerait rétroactivement le
--    montant d'un mois déjà réglé.
alter table abonnements add column if not exists boutiques_facturees integer;

update abonnements a
set boutiques_facturees = greatest(
      (select count(*) from boutiques b where b.proprietaire_id = a.proprietaire_id), 1)
where a.boutiques_facturees is null;

-- 6. Vérification — à lire après exécution.
--    Aucune ligne ne doit porter un plan hors de la liste, ni un montant
--    supérieur au plafond.
select plan, count(*) as comptes, min(montant) as mini, max(montant) as maxi
from abonnements
group by plan
order by plan;
