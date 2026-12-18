-- Migration 63 : l'administration ne dépend plus d'une adresse e-mail
--
-- AVANT : six endroits comparaient l'adresse du patron, écrite en dur dans
-- la base (migrations 18, 31, 43 et 52). Changer d'adresse — ou se la faire
-- fermer par son fournisseur — lui faisait perdre l'accès à ses propres
-- codes d'activation, aux abonnements et au journal des erreurs, sans aucun
-- moyen de se le redonner depuis l'application.
--
-- APRÈS : une table des administrateurs, par identifiant de compte.
-- L'identifiant ne change jamais, même si l'adresse change. Un seul endroit
-- décide, la fonction est_admin(), que l'application interroge déjà.
--
-- RIEN NE CHANGE DANS L'APPLICATION : est_admin() garde son nom et sa
-- réponse. Seul ce qu'elle regarde change.
--
-- À COLLER DANS SUPABASE : supabase.com → projet gangue-platform →
-- SQL Editor → New query → Run. En DEUX fois, pas en une seule.


-- =====================================================================
-- PARTIE A — la table, et toi dedans. À lancer en premier.
-- =====================================================================

create table if not exists admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  note       text,
  ajoute_le  timestamptz not null default now()
);

-- SÉCURITÉ ACTIVÉE, AUCUNE RÈGLE : personne ne lit ni n'écrit cette table
-- depuis l'application. Seule une fonction à droits élevés la consulte.
-- C'est le même choix que pour codes_tentatives (migration 52), et c'est ce
-- qui empêche quelqu'un de s'ajouter lui-même comme administrateur.
alter table admins enable row level security;

-- REMPLACE ton-email-ici PAR TON ADRESSE, entre les apostrophes.
insert into admins (user_id, note)
select id, 'patron'
  from auth.users
 where lower(email) = lower('ton-email-ici')
on conflict (user_id) do nothing;


-- =====================================================================
-- VÉRIFICATION — à lancer seule, et à LIRE avant la partie B.
-- =====================================================================
-- Elle doit afficher UNE ligne, avec administrateurs = 1.
-- Si elle affiche 0, l'adresse n'était pas la bonne : corrige-la et relance
-- la partie A. NE LANCE PAS la partie B tant que tu ne vois pas 1, sinon tu
-- te fermes la porte à toi-même.

select count(*) as administrateurs from admins;


-- =====================================================================
-- PARTIE B — on bascule. À lancer SEULEMENT après avoir vu 1 ci-dessus.
-- =====================================================================

-- 1. La fonction que l'application interroge déjà. Même nom, même réponse.
create or replace function est_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from admins where user_id = auth.uid());
$$;

revoke all on function est_admin() from public, anon;
grant execute on function est_admin() to authenticated;


-- 2. Les abonnements (remplace la règle de la migration 18).
drop policy if exists "abonnement_admin" on abonnements;
create policy "abonnement_admin" on abonnements for all
  using (est_admin())
  with check (est_admin());


-- 3. Le journal des erreurs (remplace la règle de la migration 31).
drop policy if exists "erreurs_admin" on erreurs;
create policy "erreurs_admin" on erreurs for select
  using (est_admin());


-- 4. Les codes d'activation (remplace la règle de la migration 52).
--    C'est la plus importante : un commerçant qui pourrait lire cette table
--    y lirait des codes non utilisés, et s'offrirait un abonnement.
drop policy if exists "codes_admin" on codes_activation;
create policy "codes_admin" on codes_activation for all
  using (est_admin())
  with check (est_admin());


-- 5. Le garde-fou des abonnements (migration 52). Sa variable locale
--    s'appelait est_admin, ce qui aurait masqué la fonction du même nom :
--    elle est renommée v_admin pour que l'appel atteigne bien la fonction.
create or replace function gollam_abonnement_protege()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin boolean := est_admin();
begin
  -- L'admin garde la main (c'est lui qui active à la main depuis l'écran
  -- Admin). auth.uid() vide = appel serveur (service_role) : on laisse
  -- passer aussi, sinon plus aucune maintenance ne serait possible.
  if v_admin or auth.uid() is null then
    return new;
  end if;

  -- Drapeau posé UNIQUEMENT par utiliser_code(), et seulement le temps de
  -- la transaction. Le client ne peut pas le poser : set_config n'est pas
  -- exposé par l'API, et aucune de nos fonctions ne le lui propose.
  if coalesce(current_setting('gollam.activation', true), '') = 'ok' then
    return new;
  end if;

  if TG_OP = 'INSERT' then
    -- Première connexion : l'essai est accordé par la BASE, pas par
    -- l'app. Sinon il suffisait d'insérer sa ligne avec une date lointaine.
    new.plan := 'essai';
    new.montant := 0;
    new.date_fin := now() + interval '30 days';
    return new;
  end if;

  -- Mise à jour : le client peut corriger son nom ou son email, jamais ce
  -- qui lui donne des droits.
  new.plan := old.plan;
  new.date_fin := old.date_fin;
  new.montant := old.montant;
  return new;
end $$;


-- =====================================================================
-- APRÈS : pour ajouter un second administrateur un jour, relance la
-- partie A avec son adresse. Pour en retirer un :
--   delete from admins where user_id = (select id from auth.users
--                                        where lower(email) = lower('...'));
-- Ne retire jamais le dernier : plus personne ne pourrait en remettre.
-- =====================================================================
