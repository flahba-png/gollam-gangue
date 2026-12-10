-- =====================================================================
-- MIGRATION 53 — FERMER LES DEUX PORTES DE LA TABLE « MEMBRES »
--
-- Audit de sécurité demandé par le patron le 10 déc. 2026.
--
-- POURQUOI CETTE TABLE EN PARTICULIER. Toutes les tables de données
-- (produits, historique, crédits, clients, documents…) accordent l'accès
-- ainsi : « cette boutique m'appartient, OU je suis membre de cette
-- boutique ». MEMBRES EST DONC LA CLÉ DE TOUT LE RESTE. Deux défauts y
-- ouvraient des portes.
--
--
-- PORTE 1 — UN VENDEUR POUVAIT SE PROMOUVOIR GÉRANT. (certain)
--
-- La policy "membres_claim" permet à un employé de modifier SA PROPRE
-- ligne, reconnue par son email. Elle existe pour une raison légitime :
-- à sa première connexion, il doit pouvoir inscrire son user_id dans sa
-- fiche. Mais aucune colonne n'était protégée.
--
-- Un vendeur pouvait donc, depuis la console de son navigateur, écrire
-- role = 'gerant' et se donner toutes les permissions — dont
-- benefice_voir et prix_achat_voir. C'est exactement ce que le patron
-- cache à ses vendeurs, et c'était contournable en une ligne.
--
--
-- PORTE 2 — N'IMPORTE QUI POUVAIT S'INVITER DANS UNE AUTRE BOUTIQUE.
--
-- La policy "membres_owner" vérifiait « proprietaire_id = auth.uid() ».
-- Or proprietaire_id est une colonne ORDINAIRE, écrite par le client
-- lui-même au moment de l'insertion. Il suffisait donc d'insérer :
--
--     { proprietaire_id: <moi>, boutique_id: <boutique d'un AUTRE>,
--       user_id: <moi>, role: 'gerant' }
--
-- pour devenir membre de la boutique d'un autre commerçant, et lire et
-- écrire tout son stock, ses ventes, ses clients et ses dettes.
--
-- Il faut connaître l'identifiant de la boutique visée. Il n'est pas
-- devinable — mais UN ANCIEN EMPLOYÉ LE CONNAÎT. Retiré de l'équipe le
-- matin, il pouvait se réinscrire lui-même l'après-midi. C'est l'attaque
-- réaliste, et elle rendait le bouton « Retirer » illusoire.
--
-- LE CORRECTIF : l'appartenance ne découle plus d'une colonne que le
-- client écrit, mais d'une boutique RÉELLEMENT possédée — et boutiques
-- est, elle, correctement verrouillée.
--
-- À COLLER DANS : Supabase → SQL Editor → Run
-- Ne détruit aucune donnée. Les équipes existantes ne bougent pas.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. L'APPARTENANCE DÉCOULE DE LA PROPRIÉTÉ RÉELLE DE LA BOUTIQUE
-- ---------------------------------------------------------------------

drop policy if exists "membres_owner" on membres;
create policy "membres_owner" on membres for all
  using (
    boutique_id in (select id from boutiques where proprietaire_id = auth.uid())
  )
  with check (
    boutique_id in (select id from boutiques where proprietaire_id = auth.uid())
  );

-- Inchangées, et sûres : lecture de sa propre fiche, et récupération de
-- celle-ci à la première connexion. C'est le déclencheur ci-dessous qui
-- borne ce que la récupération a le droit de changer.
drop policy if exists "membres_self" on membres;
create policy "membres_self" on membres for select
  using (lower(email) = lower(auth.jwt() ->> 'email'));

drop policy if exists "membres_claim" on membres;
create policy "membres_claim" on membres for update
  using (lower(email) = lower(auth.jwt() ->> 'email'))
  with check (lower(email) = lower(auth.jwt() ->> 'email'));


-- ---------------------------------------------------------------------
-- 2. UN EMPLOYÉ NE PEUT INSCRIRE QUE SON user_id, RIEN D'AUTRE
-- ---------------------------------------------------------------------

create or replace function gollam_membre_protege()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  est_proprio boolean;
begin
  -- Appel serveur (maintenance) : on laisse passer.
  if auth.uid() is null then
    return new;
  end if;

  -- Le patron de la boutique garde la main sur toute la fiche : c'est
  -- lui qui nomme, change un rôle, ajuste les permissions.
  select exists (
    select 1 from boutiques b
     where b.id = new.boutique_id and b.proprietaire_id = auth.uid()
  ) into est_proprio;

  if est_proprio then
    return new;
  end if;

  -- Sinon, c'est l'employé qui récupère sa fiche. Un seul geste lui est
  -- permis : dire « c'est moi ». Tout le reste est remis en place sans
  -- bruit — il peut tout tenter, rien ne bouge.
  new.user_id        := auth.uid();
  new.boutique_id    := old.boutique_id;
  new.proprietaire_id := old.proprietaire_id;
  new.email          := old.email;
  new.role           := old.role;
  new.permissions    := old.permissions;
  return new;
end $$;

drop trigger if exists gollam_membre_protege on membres;
create trigger gollam_membre_protege
  before update on membres
  for each row execute function gollam_membre_protege();


-- =====================================================================
-- VÉRIFICATIONS — chacune doit renvoyer une ligne.
-- =====================================================================

-- a) Le déclencheur est posé
select tgname from pg_trigger where tgname = 'gollam_membre_protege';

-- b) membres_owner passe bien par boutiques (et non par proprietaire_id)
select polname from pg_policy
 where polname = 'membres_owner'
   and pg_get_expr(polqual, polrelid) like '%boutiques%';

-- c) Le verrou des abonnements de la migration 52 est toujours là
select tgname from pg_trigger where tgname = 'gollam_abonnement_protege';
