-- =====================================================================
-- MIGRATION 52 — CODES D'ACTIVATION, ET VERROU SUR LES ABONNEMENTS
--
-- DEUX CHOSES, ET LA PREMIÈRE EST URGENTE.
--
-- 1. UN TROU DE SÉCURITÉ EXISTANT. La policy "abonnement_self" est
--    "for all" : chaque commerçant a le droit d'ÉCRIRE sa propre ligne
--    d'abonnement, date_fin et plan compris. Avec la clé publique de
--    l'app — qui est publique par nature —, n'importe qui pouvait depuis
--    la console de son navigateur s'offrir le plan Entreprise jusqu'en
--    2099. Le mur d'abonnement était décoratif.
--
--    On ne retire pas la policy (l'app a besoin de lire et de créer sa
--    ligne d'essai) : un déclencheur remet simplement en place les trois
--    colonnes qui donnent des droits. Le client peut tout tenter, la base
--    repose les anciennes valeurs sans bruit.
--
-- 2. LES CODES D'ACTIVATION. Le commerçant paie comme il veut — Wave,
--    espèces, un revendeur au marché — puis tape un code dans l'app, et
--    son abonnement s'ouvre tout seul. Aucun agrégateur, aucun RCCM,
--    aucune commission, et ça marche dans tous les pays.
--
--    Le client ne voit JAMAIS la table des codes : aucune policy ne la
--    lui ouvre. Il passe par une fonction qui vérifie, consomme le code
--    et prolonge l'abonnement en une seule opération indivisible.
--
-- À COLLER DANS : Supabase → SQL Editor → Run
-- Ne détruit aucune donnée. Les abonnements existants ne bougent pas.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. LE VERROU SUR LES ABONNEMENTS
-- ---------------------------------------------------------------------

create or replace function gollam_abonnement_protege()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  est_admin boolean := lower(coalesce(auth.jwt() ->> 'email', '')) = 'flahba@icloud.com';
begin
  -- L'admin garde la main (c'est lui qui active à la main depuis l'écran
  -- Admin). auth.uid() vide = appel serveur (service_role) : on laisse
  -- passer aussi, sinon plus aucune maintenance ne serait possible.
  if est_admin or auth.uid() is null then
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

drop trigger if exists gollam_abonnement_protege on abonnements;
create trigger gollam_abonnement_protege
  before insert or update on abonnements
  for each row execute function gollam_abonnement_protege();


-- ---------------------------------------------------------------------
-- 2. LA TABLE DES CODES
-- ---------------------------------------------------------------------

create table if not exists codes_activation (
  code         text primary key,
  plan         text not null default 'pro',
  jours        integer not null default 30,
  montant      integer,
  lot          text,                    -- ex. « revendeur Bouaké déc. »
  note         text,
  cree_le      timestamptz not null default now(),
  expire_le    timestamptz,             -- un code non vendu ne traîne pas pour toujours
  utilise_le   timestamptz,
  utilise_par  uuid references auth.users(id) on delete set null
);

create index if not exists codes_activation_libres
  on codes_activation (lot, cree_le) where utilise_le is null;

alter table codes_activation enable row level security;

-- SEUL l'admin voit cette table. Aucune policy pour les autres : un
-- commerçant ne peut ni lister les codes, ni en deviner par recoupement.
drop policy if exists "codes_admin" on codes_activation;
create policy "codes_admin" on codes_activation for all
  using (lower(auth.jwt() ->> 'email') = 'flahba@icloud.com')
  with check (lower(auth.jwt() ->> 'email') = 'flahba@icloud.com');


-- ---------------------------------------------------------------------
-- 3. LE JOURNAL DES TENTATIVES (anti-force brute)
-- ---------------------------------------------------------------------
-- La fonction d'activation est appelable par n'importe quel compte
-- connecté. Sans garde-fou, on peut essayer des codes en boucle. On
-- plafonne à 10 échecs par heure et par compte.

create table if not exists codes_tentatives (
  id          bigserial primary key,
  utilisateur uuid not null,
  essaye_le   timestamptz not null default now(),
  reussi      boolean not null default false
);

create index if not exists codes_tentatives_recentes
  on codes_tentatives (utilisateur, essaye_le desc);

alter table codes_tentatives enable row level security;
-- Personne n'y touche depuis l'app : seule la fonction y écrit.


-- ---------------------------------------------------------------------
-- 4. LA FONCTION D'ACTIVATION
-- ---------------------------------------------------------------------

create or replace function utiliser_code(p_code text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid     uuid := auth.uid();
  v_code    codes_activation%rowtype;
  v_echecs  integer;
  v_base    timestamptz;
  v_fin     timestamptz;
  v_propre  text;
begin
  if v_uid is null then
    return json_build_object('ok', false, 'erreur', 'non_connecte');
  end if;

  -- Trop d'échecs récents : on arrête les frais.
  select count(*) into v_echecs
    from codes_tentatives
   where utilisateur = v_uid
     and reussi = false
     and essaye_le > now() - interval '1 hour';
  if v_echecs >= 10 then
    return json_build_object('ok', false, 'erreur', 'trop_d_essais');
  end if;

  -- On accepte le code tapé en minuscules, avec tirets ou espaces :
  -- un commerçant ne recopie pas au caractère près sur un téléphone.
  v_propre := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));

  if length(v_propre) < 6 then
    insert into codes_tentatives (utilisateur, reussi) values (v_uid, false);
    return json_build_object('ok', false, 'erreur', 'format');
  end if;

  -- CONSOMMATION ATOMIQUE. Le "utilise_le is null" dans le WHERE fait que
  -- deux tentatives simultanées ne peuvent pas gagner toutes les deux :
  -- la base n'en laisse passer qu'une seule.
  update codes_activation
     set utilise_le = now(), utilise_par = v_uid
   where code = v_propre
     and utilise_le is null
     and (expire_le is null or expire_le > now())
  returning * into v_code;

  if v_code.code is null then
    insert into codes_tentatives (utilisateur, reussi) values (v_uid, false);
    if exists (select 1 from codes_activation where code = v_propre) then
      return json_build_object('ok', false, 'erreur', 'deja_utilise');
    end if;
    return json_build_object('ok', false, 'erreur', 'inconnu');
  end if;

  -- Le drapeau qui autorise le déclencheur à laisser passer. Local à la
  -- transaction : il disparaît dès que celle-ci se termine.
  perform set_config('gollam.activation', 'ok', true);

  -- Un abonnement encore valide se PROLONGE, il ne se remplace pas :
  -- payer en avance ne doit jamais faire perdre des jours.
  select greatest(coalesce(date_fin, now()), now()) into v_base
    from abonnements where proprietaire_id = v_uid;
  v_fin := coalesce(v_base, now()) + (v_code.jours || ' days')::interval;

  insert into abonnements (proprietaire_id, plan, date_fin, montant)
  values (v_uid, v_code.plan, v_fin, coalesce(v_code.montant, 0))
  on conflict (proprietaire_id) do update
     set plan = excluded.plan,
         date_fin = excluded.date_fin,
         montant = excluded.montant;

  insert into codes_tentatives (utilisateur, reussi) values (v_uid, true);

  return json_build_object(
    'ok', true, 'plan', v_code.plan, 'jours', v_code.jours, 'date_fin', v_fin
  );
end $$;

-- Seuls les comptes connectés peuvent l'appeler.
revoke all on function utiliser_code(text) from public, anon;
grant execute on function utiliser_code(text) to authenticated;


-- =====================================================================
-- VÉRIFICATIONS — chaque requête doit renvoyer une ligne.
-- =====================================================================

-- a) Le verrou est posé
select tgname from pg_trigger where tgname = 'gollam_abonnement_protege';

-- b) La table des codes existe
select table_name from information_schema.tables where table_name = 'codes_activation';

-- c) La fonction existe
select proname from pg_proc where proname = 'utiliser_code';

-- d) Un code d'essai, à supprimer après test
-- insert into codes_activation (code, plan, jours, montant, lot)
-- values ('GLMTEST01', 'pro', 30, 5000, 'test');
