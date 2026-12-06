-- ============================================================
-- MIGRATION 48 — Le pays de la boutique
-- ============================================================
--
-- Un commerçant malien a saisi le numéro de son client (8 chiffres, format
-- local). L'application collait « 225 » devant tout numéro local : la relance
-- WhatsApp est partie vers un numéro ivoirien qui n'avait rien à voir.
--
-- Le code sait désormais choisir l'indicatif selon le pays réglé. Mais ce
-- réglage vivait sur le téléphone du patron. Or ce n'est pas lui le problème :
-- c'est l'EMPLOYÉ. Un vendeur qui ouvre Gollam sur son propre téléphone n'a
-- jamais vu l'écran de réglages, et retombait donc sur la Côte d'Ivoire.
--
-- En posant le pays sur la boutique, tout le monde en hérite : patron,
-- vendeurs, et chaque nouvel appareil.
--
-- 'CI' par défaut, pour ne rien changer aux comptes déjà en place.
-- Pas de clé étrangère, pas de règle de sécurité à toucher : la table
-- boutiques a déjà les siennes, et le pays se lit comme le nom ou la ville.
--
-- À coller dans Supabase → SQL Editor → RUN. Idempotent, sans risque.

alter table boutiques add column if not exists pays text default 'CI';

-- Les boutiques créées avant cette migration n'ont rien dans la colonne :
-- on leur met explicitement 'CI', pour qu'aucune ligne ne reste à null.
update boutiques set pays = 'CI' where pays is null;

-- Vérification — à lire après exécution.
select column_name, data_type, column_default
from information_schema.columns
where table_name = 'boutiques' and column_name = 'pays';
