-- ════════════════════════════════════════════════════════════════
-- MIGRATION 68 — QUI A FAIT CE DOCUMENT
-- 24 décembre 2026
--
-- Le patron, en comparant au logiciel qu'il remplace : « je ne vois
-- pas le vendeur ici ». Leurs cartes portent « FATIM », « NELLY ».
--
-- POURQUOI ÇA COMPTE, au-delà de l'affichage : quand un bon de vente
-- pose question — une remise étrange, un prix inhabituel, un client
-- mécontent — la première chose qu'on cherche, c'est QUI l'a établi.
-- Aujourd'hui la réponse n'existe nulle part dans `documents`.
--
-- ON ÉCRIT LE NOM, PAS SEULEMENT L'IDENTIFIANT. Un document est remis
-- à un client et peut être imprimé des mois plus tard : si l'employé
-- a quitté la boutique, un `user_id` ne dira plus rien à personne.
-- Le nom reste lisible pour toujours. C'est le même choix que pour les
-- mouvements de stock, qui enregistrent déjà `monNom`.
--
-- RIEN N'EST OBLIGATOIRE : les documents existants gardent la valeur
-- NULL, et l'écran n'affiche la ligne que lorsqu'elle est remplie. On
-- n'invente pas un vendeur sur les 14 documents déjà en base.
-- ════════════════════════════════════════════════════════════════

ALTER TABLE documents ADD COLUMN IF NOT EXISTS vendeur text;

-- Un nom, pas un roman : une saisie accidentelle de 10 000 caractères
-- ne doit pas passer. Vide = NULL, pour que « pas de vendeur » n'ait
-- qu'une seule écriture possible.
ALTER TABLE documents DROP CONSTRAINT IF EXISTS documents_vendeur_court;
ALTER TABLE documents ADD CONSTRAINT documents_vendeur_court
  CHECK (vendeur IS NULL OR (length(vendeur) BETWEEN 1 AND 120));

-- « Tous les bons de FATIM ce mois-ci » doit rester rapide quand il y
-- en aura des milliers. Index partiel : les lignes sans vendeur ne
-- pèsent pas dedans.
CREATE INDEX IF NOT EXISTS documents_vendeur_idx
  ON documents (boutique_id, vendeur)
  WHERE vendeur IS NOT NULL;
