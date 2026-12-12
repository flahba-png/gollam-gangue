-- ============================================================
-- MIGRATION 57 — Un numéro de document ne peut plus servir deux fois
-- ============================================================
--
-- Trouvée à l'audit du 12 décembre 2026.
--
-- La colonne était `numero text`, sans contrainte. Rien, côté base,
-- n'empêchait deux documents de porter le même numéro. Le seul garde-fou
-- était dans l'application, et il avait trois trous :
--
--   1. L'erreur de lecture était ignorée : réseau faible, liste vide,
--      et la numérotation REPARTAIT À 0001 sur un numéro déjà émis.
--   2. Aucune borne : PostgREST coupe à 1 000 lignes, donc au-delà de
--      1 000 documents le maximum était cherché dans 1 000 lignes
--      arbitraires — plus bas que le vrai.
--   3. Deux vendeurs sur deux téléphones lisaient le même maximum au
--      même instant et écrivaient le même numéro.
--
-- Les trois premiers sont réparés dans l'application. Celui-ci est le
-- dernier rempart : même en cas de course entre deux caisses, la base
-- refuse le doublon et l'application redemande un numéro.
--
-- Un BON DE VENTE est le justificatif d'une vente. Deux documents au
-- même numéro, c'est une comptabilité qu'on ne peut plus défendre.
--
-- ------------------------------------------------------------
-- ÉTAPE 1 — REGARDER AVANT DE CONTRAINDRE
-- ------------------------------------------------------------
-- Lance d'abord CECI SEUL. S'il ne renvoie aucune ligne, passe à
-- l'étape 2. S'il en renvoie, l'étape 2 échouerait : les doublons
-- existent déjà et il faut les renuméroter à la main d'abord.

select boutique_id, type, numero, count(*) as combien
from documents
where numero is not null
group by boutique_id, type, numero
having count(*) > 1
order by combien desc;

-- ------------------------------------------------------------
-- ÉTAPE 2 — POSER LA CONTRAINTE
-- ------------------------------------------------------------
-- À lancer seulement si l'étape 1 n'a rien renvoyé.
--
-- Un index UNIQUE plutôt qu'une contrainte : il sert aussi à accélérer
-- la recherche du dernier numéro, que l'application fait maintenant en
-- base (order by numero desc limit 1) au lieu de tout télécharger.
--
-- `where numero is not null` : d'anciennes lignes peuvent ne pas avoir
-- de numéro, et plusieurs NULL ne doivent pas se gêner entre eux.

create unique index if not exists documents_numero_unique
  on documents (boutique_id, type, numero)
  where numero is not null;

-- ------------------------------------------------------------
-- VÉRIFIER
-- ------------------------------------------------------------
-- Doit renvoyer une ligne nommée documents_numero_unique.

select indexname from pg_indexes
where tablename = 'documents' and indexname = 'documents_numero_unique';
