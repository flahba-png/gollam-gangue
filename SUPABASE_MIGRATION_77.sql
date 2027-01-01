-- =====================================================================
-- MIGRATION 77 — L'EMAIL ADMIN DANS UNE BOUTIQUE : TOUT OU RIEN
-- 1er janvier 2027
-- =====================================================================
--
-- Décision d'Amadou : son email (l'administrateur de Gollam), là où un
-- patron l'ajoute dans son équipe, a TOUS les accès — ou n'est pas
-- ajouté. Pas de « simple vendeur » pour cet email.
--
-- ET C'EST LE PATRON QUI DÉCIDE. L'écran lui montre clairement la
-- conséquence avant d'ajouter ; s'il accepte, c'est tout ; s'il refuse,
-- rien ne passe ; et il peut retirer quand il veut. Ce verrou ne fait
-- qu'empêcher un entre-deux (admin ajouté « à moitié ») — il ne donne
-- jamais un accès que le patron ne contrôle pas.
--
-- POURQUOI UN TRIGGER SÉPARÉ, ET PAS UNE MODIF DE gollam_membre_protege.
-- On NE touche PAS `gollam_membre_protege()` (migration 73). Un trigger
-- à part n'agit que sur les lignes portant l'email admin : s'il a un
-- défaut, il ne casse QUE l'accès d'Amadou, jamais l'équipe d'un client.
--
-- L'ORDRE DES DEUX TRIGGERS COMPTE, ET IL JOUE POUR NOUS. Les triggers
-- d'un même évènement s'exécutent par ordre alphabétique :
-- « gollam_membre_admin_plein » passe AVANT « gollam_membre_protege ».
-- Sur une modification faite par un NON-propriétaire (Amadou qui réclame
-- sa propre fiche), protege remet ensuite role/permissions à l'ancien :
-- Amadou ne peut donc PAS s'élever lui-même. Seul le patron élève — à
-- l'insert (protege ne s'y déclenche pas) et à ses propres updates.
-- =====================================================================


-- ---------------------------------------------------------------------
-- A. SAVOIR SI UN EMAIL EST CELUI D'UN ADMIN (pour l'écran)
-- ---------------------------------------------------------------------
-- Ne rend QUE les emails admin présents dans la liste fournie : on ne
-- peut rien apprendre qu'on n'avait pas déjà sous les yeux. security
-- definer pour lire auth.users ; stable, sans effet de bord.

create or replace function gollam_emails_admin_parmi(p_emails text[])
returns setof text
language sql
security definer
stable
set search_path = public
as $$
  select lower(u.email)
    from auth.users u
    join admins a on a.user_id = u.id
   where lower(u.email) = any (select lower(x) from unnest(p_emails) as x);
$$;


-- ---------------------------------------------------------------------
-- B. LE VERROU : email admin dans `membres` => accès complet
-- ---------------------------------------------------------------------
-- Les clés posées ici DOIVENT correspondre à PERMS_TOUT (permissions.js).
-- Un test du projet compare les deux : si une clé est ajoutée côté JS et
-- oubliée ici, il échoue.

create or replace function gollam_membre_admin_plein()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.email is not null and exists (
    select 1 from auth.users u
      join admins a on a.user_id = u.id
     where lower(u.email) = lower(new.email)
  ) then
    new.role := 'gerant';
    new.permissions := jsonb_build_object(
      'stock_modifier', true,
      'prix_achat_voir', true,
      'credit_accorder', true,
      'vente_modifier', true,
      'documents_emettre', true,
      'clients_modifier', true,
      'journal_voir', true,
      'boutiques_toutes_voir', true,
      'benefice_voir', true,
      'caisse_voir', true
    );
  end if;
  return new;
end $$;

drop trigger if exists gollam_membre_admin_plein on membres;
create trigger gollam_membre_admin_plein
  before insert or update on membres
  for each row execute function gollam_membre_admin_plein();


-- =====================================================================
-- VÉRIFICATION — à lire après avoir exécuté le reste
-- =====================================================================
select
  to_regproc('gollam_emails_admin_parmi(text[])') is not null as rpc_ok,
  to_regproc('gollam_membre_admin_plein()')       is not null as fonction_ok,
  exists (
    select 1 from pg_trigger
     where tgname = 'gollam_membre_admin_plein'
       and tgrelid = 'membres'::regclass
  ) as trigger_ok;
-- =====================================================================
