-- Migration 43 : l'email de l'admin quitte le navigateur
--
-- Avant : l'application comparait, dans le code livré au navigateur,
-- l'email connecté à VITE_ADMIN_EMAIL. Résultat : l'adresse personnelle du
-- propriétaire se retrouvait en clair dans le fichier JavaScript publié,
-- lisible par n'importe qui inspectant l'app.
--
-- Après : c'est la base qui répond « es-tu l'admin ? ». L'adresse n'existe
-- plus que dans Postgres. Le navigateur ne reçoit qu'un vrai/faux.
--
-- Rappel : ceci concerne l'AFFICHAGE de l'onglet. La protection réelle des
-- données reste la policy RLS "abonnement_admin", inchangée.
--
-- À coller dans Supabase → SQL Editor → RUN. Idempotent, sans risque.

create or replace function est_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select lower(coalesce(auth.jwt() ->> 'email', '')) = 'flahba@icloud.com';
$$;

-- Tout utilisateur connecté peut poser la question ; seule la sienne reçoit
-- « true ». Personne ne peut lire l'adresse elle-même.
revoke all on function est_admin() from public;
grant execute on function est_admin() to authenticated;
