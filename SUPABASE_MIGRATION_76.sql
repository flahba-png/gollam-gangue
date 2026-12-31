-- ════════════════════════════════════════════════════════════════
-- MIGRATION 76 — LIRE LES PLANTAGES DU TERRAIN
-- 31 décembre 2026
--
-- AVANT : depuis la migration 31, chaque erreur JavaScript et chaque
-- promesse rejetée sur le téléphone d'un commerçant s'écrit dans la
-- table `erreurs`, avec sa trace complète. Et PERSONNE NE LES LIT.
-- Aucun écran de l'application ne les affiche.
--
-- Autrement dit : un détecteur d'incendie branché, sans sonnerie. Si
-- l'application se fige chez un utilisateur demain matin, c'est
-- enregistré dans la base et l'éditeur ne le saura jamais — sauf si le
-- commerçant pense à appeler. Or c'est exactement le défaut qu'on ne
-- signale pas : quand l'écran se fige, on referme et on réessaie.
--
-- APRÈS : une fonction qui rend les plantages des 7 derniers jours,
-- REGROUPÉS, et classés par le nombre de comptes touchés.
--
--
-- POURQUOI CLASSER PAR COMPTES ET NON PAR FRÉQUENCE
--
-- C'est le choix le plus important de cette migration.
--
-- Un plantage qui part 200 fois depuis UN SEUL compte, c'est le plus
-- souvent un téléphone fatigué, une connexion qui saute, un cas
-- particulier. Le MÊME plantage qui part 2 fois depuis TROIS comptes
-- différents est un vrai défaut de l'application.
--
-- Un classement par fréquence ferait donc courir après le mauvais
-- problème, et il le ferait avec aplomb : le gros chiffre serait en
-- haut. On classe par comptes touchés d'abord, fréquence ensuite.
--
--
-- CE QUE LA FONCTION NE REND JAMAIS
--
-- La table `erreurs` stocke `user_email` : les VRAIES adresses des
-- clients. La fonction les COMPTE sans jamais les rendre. On apprend
-- « 3 comptes touchés », jamais lesquels. L'écran Contrôle n'a aucun
-- besoin de les connaître pour décider quoi corriger, et une adresse
-- affichée est une adresse qui finit dans une capture d'écran.
--
-- Elle ne rend pas non plus la trace technique (`stack`) : elle est
-- longue, illisible sur un téléphone, et elle peut contenir des bouts
-- de données au passage. Pour creuser un plantage précis, le tableau
-- de bord Supabase reste là.
-- ════════════════════════════════════════════════════════════════


-- 1. UN INDEX SUR LA DATE.
--    La fonction ne lit que 7 jours. Sans index, elle parcourt toute la
--    table à chaque ouverture de l'écran Contrôle — et cette table ne
--    fait que grossir.
create index if not exists erreurs_created_at_idx on erreurs (created_at desc);


-- 2. LA LECTURE.
create or replace function gollam_admin_plantages()
returns table (
  signature   text,          -- le message débarrassé de ses chiffres : sert de regroupement
  exemple     text,          -- un message entier, pour comprendre de quoi il s'agit
  ecran       text,          -- le chemin où ça arrive le plus souvent
  comptes     bigint,        -- combien de comptes DIFFÉRENTS touchés — le tri se fait là-dessus
  fois        bigint,        -- combien de fois en tout
  premier     timestamptz,
  dernier     timestamptz
)
language sql
security definer           -- contourne la RLS, d'où le garde ci-dessous
set search_path = public
as $$
  -- LE GARDE. Sans `where est_admin()`, n'importe quel compte connecté
  -- appellerait la fonction et lirait les plantages des 21 boutiques.
  -- security definer retire le filet de la RLS : il faut le remettre à
  -- la main, exactement comme dans la migration 69.
  with recentes as (
    select
      -- LES CHIFFRES SAUTENT. Un même bug écrit « ... at line 412 » ou
      -- « ... undefined (lu 37) » selon le moment : sans ça, le même
      -- défaut compterait pour dix. On remplace donc toute suite de
      -- chiffres par N avant de regrouper.
      --
      -- C'est volontairement grossier. Regrouper trop large vaut mieux
      -- que trop étroit : un groupe de trop se voit à l'œil, dix
      -- groupes qui sont le même bug ne se voient pas du tout.
      left(regexp_replace(coalesce(message, '(sans message)'), '[0-9]+', 'N', 'g'), 160) as sig,
      message as msg,
      -- Le chemin seul : pas le domaine, pas les paramètres.
      coalesce(
        nullif(split_part(regexp_replace(coalesce(url, ''), '^https?://[^/]+', ''), '?', 1), ''),
        '/'
      ) as chemin,
      -- Les comptes sont COMPTÉS, jamais rendus. Les erreurs survenues
      -- hors connexion n'ont pas d'adresse : elles comptent toutes pour
      -- un seul « anonyme », ce qui les empêche de gonfler le chiffre.
      coalesce(user_email, 'anonyme') as qui,
      created_at
    from erreurs
    where created_at >= now() - interval '7 days'
      and est_admin()
  )
  select
    sig,
    (array_agg(msg order by created_at desc))[1],
    (array_agg(chemin order by created_at desc))[1],
    count(distinct qui),
    count(*),
    min(created_at),
    max(created_at)
  from recentes
  group by sig
  order by count(distinct qui) desc, count(*) desc, max(created_at) desc
  limit 50;
$$;

-- Personne d'autre que les comptes connectés ne peut même l'appeler ;
-- et parmi eux, seul un administrateur obtient des lignes.
revoke all on function gollam_admin_plantages() from public, anon;
grant execute on function gollam_admin_plantages() to authenticated;


-- 3. DE QUOI VIDER LE VIEUX.
--    Supabase en gratuit a une limite de taille, et rien ne nettoie
--    cette table. Un seul bug qui boucle chez quelqu'un peut y écrire
--    beaucoup de lignes. Au-delà de 30 jours, un plantage n'apprend
--    plus rien : l'application a changé entre-temps.
create or replace function gollam_admin_purger_erreurs()
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare efface bigint;
begin
  -- Le même garde, et il compte double ici : cette fonction EFFACE.
  if not est_admin() then
    raise exception 'Réservé à l''administrateur.';
  end if;
  delete from erreurs where created_at < now() - interval '30 days';
  get diagnostics efface = row_count;
  return efface;
end;
$$;

revoke all on function gollam_admin_purger_erreurs() from public, anon;
grant execute on function gollam_admin_purger_erreurs() to authenticated;
