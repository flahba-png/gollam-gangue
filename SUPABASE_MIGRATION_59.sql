-- Migration 59 : nouveau type de ligne de journal « dette_avant »
--
-- Sert à tracer l'enregistrement d'une dette contractée AVANT Gollam
-- (le carnet papier qu'on fait entrer dans l'application).
--
-- Pourquoi un type à part plutôt que « vente » : le journal est compté de
-- deux façons différentes selon les écrans. Les statistiques additionnent
-- le champ `montant` — une ligne à zéro n'y change rien — MAIS elles
-- comptent aussi le NOMBRE de lignes de type « vente », et la clôture
-- ajoute le vendeur de chaque « vente » à la liste des vendeurs du jour.
-- Une vieille dette enregistrée sous le type « vente » ajouterait donc une
-- vente fantôme au compteur du jour. D'où un type qui lui est propre.
--
-- À coller dans Supabase → SQL Editor → RUN. Idempotent, sans risque :
-- la contrainte est remplacée, aucune donnée n'est touchée.

alter table historique drop constraint if exists historique_type_check;
alter table historique add constraint historique_type_check
  check (type in ('vente', 'depense', 'ajout', 'transfert', 'retour', 'inventaire', 'sortie', 'dette_avant'));

-- Vérification : doit renvoyer la liste ci-dessus.
select pg_get_constraintdef(oid) as contrainte_actuelle
from pg_constraint
where conname = 'historique_type_check';
