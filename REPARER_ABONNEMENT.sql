-- =====================================================================
-- RÉPARER UN ABONNEMENT SUPPRIMÉ PAR ERREUR
--
-- À coller dans Supabase → SQL Editor. Exécute les étapes UNE PAR UNE,
-- en remplaçant l'email à chaque fois. Ne lance pas tout d'un coup.
--
-- Pourquoi ça marche : le déclencheur gollam_abonnement_protege laisse
-- passer quand auth.uid() est nul — c'est le cas dans l'éditeur SQL.
-- Tu peux donc écrire le vrai plan et la vraie date.
-- =====================================================================


-- ---------------------------------------------------------------------
-- ÉTAPE 1 — QU'EST-CE QUI EXISTE EN CE MOMENT ?
-- Remplace l'email par celui du client concerné.
-- ---------------------------------------------------------------------
select proprietaire_id, email, nom, plan, date_fin, montant, created_at
  from abonnements
 where lower(email) = lower('CLIENT@EXEMPLE.COM');

-- Trois cas possibles :
--   • AUCUNE LIGNE  → le client n'a pas rouvert l'app. Va à l'étape 3a.
--   • UNE LIGNE 'essai' créée aujourd'hui → l'app l'a recréée. Étape 3b.
--   • UNE LIGNE correcte → rien à faire, tu avais supprimé autre chose.


-- ---------------------------------------------------------------------
-- ÉTAPE 2 — RETROUVER CE QU'IL AVAIT VRAIMENT
--
-- Si le client a activé par CODE, tout est encore écrit ici : le plan,
-- la durée, le montant, et le jour de l'activation. C'est la source la
-- plus sûre, elle n'a pas été touchée par la suppression.
-- ---------------------------------------------------------------------
select c.code, c.plan, c.jours, c.montant, c.utilise_le,
       -- La date de fin telle qu'elle avait été calculée
       (c.utilise_le + (c.jours || ' days')::interval) as date_fin_probable
  from codes_activation c
  join auth.users u on u.id = c.utilise_par
 where lower(u.email) = lower('CLIENT@EXEMPLE.COM')
 order by c.utilise_le desc;

-- Rien ici ? Alors tu l'avais activé à la main depuis ton écran Admin :
-- il n'en reste aucune trace automatique. Reprends la date et le montant
-- dans tes échanges WhatsApp ou ton cahier, puis continue.


-- ---------------------------------------------------------------------
-- ÉTAPE 3a — LA LIGNE A DISPARU : LA RECRÉER
-- Remplace l'email, le plan, la date de fin et le montant.
-- Plans possibles : 'essai', 'pro', 'entreprise'
-- ---------------------------------------------------------------------
insert into abonnements (proprietaire_id, email, nom, plan, date_fin, montant)
select u.id,
       u.email,
       coalesce((select b.nom from boutiques b
                  where b.proprietaire_id = u.id
                  order by b.created_at limit 1), ''),
       'pro',                          -- ← LE PLAN
       timestamptz '2027-06-30 23:59', -- ← LA DATE DE FIN
       25000                           -- ← LE MONTANT PAYÉ
  from auth.users u
 where lower(u.email) = lower('CLIENT@EXEMPLE.COM');


-- ---------------------------------------------------------------------
-- ÉTAPE 3b — L'APP A RECRÉÉ UN ESSAI : REMETTRE LES BONNES VALEURS
-- ---------------------------------------------------------------------
update abonnements
   set plan     = 'pro',                          -- ← LE PLAN
       date_fin = timestamptz '2027-06-30 23:59', -- ← LA DATE DE FIN
       montant  = 25000                           -- ← LE MONTANT PAYÉ
 where lower(email) = lower('CLIENT@EXEMPLE.COM');


-- ---------------------------------------------------------------------
-- ÉTAPE 4 — VÉRIFIER
-- ---------------------------------------------------------------------
select email, plan, date_fin, montant,
       (date_fin > now()) as encore_actif,
       date_fin::date - current_date as jours_restants
  from abonnements
 where lower(email) = lower('CLIENT@EXEMPLE.COM');

-- Le client doit fermer puis rouvrir Gollam pour voir son plan revenir.
