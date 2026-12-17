-- ========== MIGRATION 62 : photo du client ==========
-- Reconnaître un visage demande moins que lire un nom. Pour un commerçant
-- qui lit mal, c'est la seule façon de retrouver seul qui lui doit de
-- l'argent — et c'est là que l'argent fuit vraiment.
--
-- Deux colonnes, comme pour les articles :
--   photo      : l'image complète, affichée dans la fiche du client ;
--   photo_min  : la vignette (~2 Ko), la seule chargée dans les listes.
-- Sans cette séparation, ouvrir l'écran des crédits téléchargerait
-- cinquante photos pleines sur un réseau de brousse.
alter table clients add column if not exists photo text;
alter table clients add column if not exists photo_min text;
