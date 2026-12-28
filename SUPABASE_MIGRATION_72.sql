-- =====================================================================
-- MIGRATION 72 — LES TRANSFERTS APPARTIENNENT AUX BOUTIQUES,
--                PLUS AU COMPTE QUI LES A SAISIS
--
-- 28 décembre 2026.
--
-- CE QUI N'ALLAIT PAS. La règle datait de la migration 4 :
--
--     using (proprietaire_id = auth.uid())
--
-- Or `proprietaire_id` était écrit par l'application avec le compte
-- CONNECTÉ. Conséquence : un gérant envoie 20 casques d'Issia vers
-- Duékoué. Le stock sort d'Issia à la seconde. Le patron ouvre Gollam :
-- 20 casques en moins à Issia, rien de plus à Duékoué, et aucune ligne
-- de transfert pour l'expliquer. La base ne la lui montrait pas.
--
-- De la marchandise qui s'évapore à l'écran, alors que tout le code de
-- Transferts.jsx est écrit avec le plus grand soin pour que ça
-- n'arrive JAMAIS. Le soin était au bon endroit, la portée non.
--
-- LA BONNE PORTÉE. Jamais « ce que j'ai saisi », mais « ce qui touche
-- mes boutiques » — exactement comme produits, historique et credits
-- depuis la migration 7. Les transferts étaient la dernière table à
-- raisonner par compte.
--
-- CE QUE ÇA RESSERRE AU PASSAGE. Avant, `proprietaire_id` étant une
-- colonne ordinaire écrite par le client, n'importe qui pouvait insérer
-- un transfert en s'y inscrivant lui-même. Désormais l'écriture exige
-- une boutique RÉELLEMENT possédée ou dont on est membre — et boutiques
-- est, elle, correctement verrouillée (migration 53).
--
-- À COLLER DANS : Supabase → SQL Editor → Run
-- Ne détruit aucune donnée. Aucun transfert existant ne bouge.
-- =====================================================================

drop policy if exists "transferts_own" on transferts;
create policy "transferts_own" on transferts for all
  using (
    source_id in (select id from boutiques where proprietaire_id = auth.uid())
    or dest_id in (select id from boutiques where proprietaire_id = auth.uid())
    or source_id in (select boutique_id from membres where user_id = auth.uid())
    or dest_id in (select boutique_id from membres where user_id = auth.uid())
  )
  with check (
    source_id in (select id from boutiques where proprietaire_id = auth.uid())
    or dest_id in (select id from boutiques where proprietaire_id = auth.uid())
    or source_id in (select boutique_id from membres where user_id = auth.uid())
    or dest_id in (select boutique_id from membres where user_id = auth.uid())
  );


-- ---------------------------------------------------------------------
-- RATTRAPAGE DES FICHES DÉJÀ ÉCRITES
--
-- Les transferts passés portent le compte de celui qui les a saisis.
-- La nouvelle règle ne s'en sert plus pour décider qui voit quoi, mais
-- on remet la colonne d'équerre : elle reste lue par l'écran Admin, et
-- une colonne qui ment finit toujours par tromper quelqu'un.
-- ---------------------------------------------------------------------

update transferts t
   set proprietaire_id = b.proprietaire_id
  from boutiques b
 where b.id = t.source_id
   and t.proprietaire_id <> b.proprietaire_id;


-- =====================================================================
-- VÉRIFICATIONS — chacune doit renvoyer une ligne.
-- =====================================================================

-- a) La règle passe bien par boutiques, et non par proprietaire_id seul
select polname from pg_policy
 where polname = 'transferts_own'
   and pg_get_expr(polqual, polrelid) like '%boutiques%';

-- b) Plus aucun transfert ne porte un compte étranger à sa boutique source
select count(*) as fiches_incoherentes
  from transferts t
  join boutiques b on b.id = t.source_id
 where t.proprietaire_id <> b.proprietaire_id;
