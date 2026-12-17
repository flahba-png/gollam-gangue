-- ============================================================
-- MIGRATION 61 : étiquette vocale des articles (voix)
-- ============================================================
-- À COLLER DANS : Supabase -> SQL Editor -> Run
-- Sans danger : n'ajoute qu'une colonne, ne touche à aucune
-- donnée existante, et peut être relancée sans risque.
--
-- POURQUOI
-- Un commerçant qui ne sait pas lire ne peut rien faire d'une
-- liste de noms écrits. Il peut en revanche enregistrer deux
-- secondes de SA voix disant « bidon d'huile », et la réécouter
-- plus tard en touchant la photo de l'article.
--
-- Ce n'est PAS de la reconnaissance vocale. L'application ne
-- comprend rien et ne transcrit rien : elle rejoue le son. D'où
-- trois propriétés qu'aucun service de transcription n'offre :
--   - ça marche hors ligne, sans serveur ni abonnement ;
--   - ça marche en dioula, en bambara, en baoulé — c'est sa
--     voix, pas un modèle de langue ;
--   - ça ne se trompe jamais, puisqu'il n'y a rien à comprendre.
--
-- L'étiquette est enregistrée en 8 kHz / 8 bits : environ 16 Ko
-- pour deux secondes, quatre fois moins qu'un message vocal du
-- chat. Elle n'est chargée qu'au moment où on l'écoute, jamais
-- avec le catalogue.
--
-- Le nom écrit du produit reste obligatoire : c'est lui qui
-- s'imprime sur le reçu du client. L'étiquette vocale s'ajoute,
-- elle ne remplace rien.
-- ============================================================

alter table produits add column if not exists voix text;

-- Vérification (doit renvoyer une ligne) :
select column_name, data_type
  from information_schema.columns
 where table_name = 'produits' and column_name = 'voix';
