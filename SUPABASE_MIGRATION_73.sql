-- =====================================================================
-- MIGRATION 73 — UN EMPLOYÉ QUI PART NE DOIT PAS DISPARAÎTRE
-- 28 décembre 2026
-- =====================================================================
--
-- DEUX CHOSES, ET LA SECONDE REND LA PREMIÈRE SÛRE.
--
--
-- 1. LA COLONNE `actif`
--
-- Aujourd'hui, retirer un employé veut dire supprimer sa fiche. Or
-- toutes les tables sont en cascade sur la boutique, et l'historique
-- garde `vendeur_nom` en texte : on perd le lien entre les ventes et
-- la personne qui les a faites. Un vendeur qui part emporte donc la
-- preuve de ce qu'il a vendu, et plus personne ne peut rien vérifier.
--
-- On le désactive au lieu de l'effacer. Il ne peut plus entrer, sa
-- fiche reste, son travail reste rattaché à lui.
--
--
-- 2. LE DÉCLENCHEUR DOIT PROTÉGER CETTE COLONNE
--
-- `gollam_membre_protege()` (migration 53) remet en place ce qu'un
-- employé tenterait de changer dans sa propre fiche : boutique_id,
-- role, permissions, email. Il ne protège que les colonnes QU'IL
-- NOMME — tout le reste passe.
--
-- Ajouter `actif` sans toucher au déclencheur ouvrirait donc une porte
-- précise : un employé renvoyé, dont la policy "membres_claim"
-- l'autorise encore à modifier sa ligne par son email, pourrait écrire
-- actif = true depuis la console de son navigateur et revenir dans la
-- boutique. La désactivation ne vaudrait rien.
--
-- Les deux gestes sont donc dans la même migration, et dans cet ordre.
--
--
-- 3. RATTACHER LES FICHES À UN user_id, PAS À UN E-MAIL
--
-- Réparation ponctuelle, pas un changement de règle. Les fiches dont
-- l'e-mail correspond à un compte existant reçoivent son user_id. Les
-- policies continuent de reconnaître l'e-mail tant que user_id est
-- vide — c'est ce qui permet à une invitation d'être réclamée.
--
-- C'est la racine de l'affaire de Duékoué : deux comptes pour la même
-- personne, et des fiches qui pendaient dans le vide.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. LA COLONNE
-- ---------------------------------------------------------------------

alter table membres
  add column if not exists actif boolean not null default true;

-- Personne n'est désactivé par cette migration : on ajoute une
-- possibilité, on ne change l'état de personne.
update membres set actif = true where actif is null;


-- ---------------------------------------------------------------------
-- 2. LE DÉCLENCHEUR, AVEC `actif` PROTÉGÉ
-- ---------------------------------------------------------------------
-- Recopié de la migration 53, à une ligne près. On le réécrit en entier
-- plutôt que de le rafistoler : une fonction de sécurité doit se lire
-- d'un bloc, sans avoir à retrouver ce qu'une autre migration a changé.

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
  -- lui qui nomme, change un rôle, ajuste les permissions, et c'est lui
  -- qui désactive.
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
  -- AJOUTÉ LE 28 DÉCEMBRE 2026. Sans cette ligne, un employé désactivé
  -- se réactive lui-même et la désactivation ne protège rien.
  new.actif          := old.actif;
  return new;
end $$;


-- ---------------------------------------------------------------------
-- 3. RATTACHER CE QUI PEUT L'ÊTRE
-- ---------------------------------------------------------------------
-- Une seule fois, sur les fiches qui pendent dans le vide.

update membres m
   set user_id = u.id
  from auth.users u
 where m.user_id is null
   and m.email is not null
   and lower(m.email) = lower(u.email);


-- =====================================================================
-- VÉRIFICATION — à lire après avoir exécuté le reste
-- =====================================================================
select
  (select count(*) from membres)                            as fiches,
  (select count(*) from membres where actif)                as actives,
  (select count(*) from membres where user_id is null)      as pendantes,
  (select count(*) from pg_proc
    where proname = 'gollam_membre_protege'
      and prosrc like '%new.actif%')                        as colonne_protegee;
