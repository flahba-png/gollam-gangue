-- ============================================================
-- MIGRATION 60 : vignette des articles (photo_min)
-- ============================================================
-- À COLLER DANS : Supabase -> SQL Editor -> Run
-- Sans danger : n'ajoute qu'une colonne, ne touche à aucune donnée
-- existante, et peut être relancée sans risque.
--
-- POURQUOI
-- La photo d'un article pèse environ 50 Ko. Elle n'est donc jamais
-- chargée avec le catalogue : un commerçant de 200 articles
-- téléchargerait une dizaine de méga-octets à chaque ouverture.
-- C'est pour cela que les photos n'apparaissent nulle part pendant
-- une vente, alors qu'elles existent.
--
-- `photo_min` est la même image réduite à 200 pixels : environ 2 Ko.
-- Un catalogue entier d'images devient transportable sur un téléphone
-- en réseau faible, ce qui ouvre la vente par images — pour les
-- commerçants qui ne lisent pas, et pour les autres qui iront
-- simplement plus vite.
--
-- La colonne reste vide tant qu'un article n'a pas de photo. Les
-- articles déjà photographiés reçoivent leur vignette à leur
-- prochaine sauvegarde, sans qu'il faille reprendre la photo.
-- ============================================================

alter table produits add column if not exists photo_min text;

-- Vérification (doit renvoyer une ligne) :
select column_name, data_type
  from information_schema.columns
 where table_name = 'produits' and column_name = 'photo_min';
