-- =====================================================================
-- MIGRATION 55 — FINIR PROPREMENT LA RÉPARATION DE LA 54
--
-- La récursion est réglée. Reste une maladresse de ma part : j'avais
-- retiré le droit d'exécuter gollam_mes_boutiques() et
-- gollam_mes_appartenances() aux appels anonymes.
--
-- Or les policies appellent ces fonctions pour TOUT appel, y compris
-- avant connexion. Un visiteur non connecté recevait donc une erreur
-- 42501 au lieu d'une réponse vide. Ce n'est pas une fuite — il ne voit
-- toujours rien — mais une erreur n'est pas une réponse : l'app peut
-- l'afficher comme une panne, et elle brouille toute surveillance.
--
-- Donner ce droit à anon ne révèle rien. Les deux fonctions filtrent sur
-- auth.uid(), qui vaut NULL sans connexion : elles ne renvoient aucune
-- ligne. C'est ceinture et bretelles ci-dessous, écrit explicitement.
--
-- À COLLER DANS : Supabase → SQL Editor → Run
-- =====================================================================

-- Le filtre sur auth.uid() est rendu explicite : sans connexion, la
-- fonction sort vide, quoi qu'il arrive.
create or replace function gollam_mes_boutiques()
returns setof uuid
language sql
security definer
stable
set search_path = public
as $$
  select id from boutiques
   where auth.uid() is not null and proprietaire_id = auth.uid();
$$;

create or replace function gollam_mes_appartenances()
returns setof uuid
language sql
security definer
stable
set search_path = public
as $$
  select boutique_id from membres
   where auth.uid() is not null and user_id = auth.uid();
$$;

grant execute on function gollam_mes_boutiques() to anon, authenticated;
grant execute on function gollam_mes_appartenances() to anon, authenticated;


-- =====================================================================
-- VÉRIFICATIONS — les deux doivent répondre sans erreur.
-- =====================================================================
select count(*) from produits;
select count(*) from membres;
