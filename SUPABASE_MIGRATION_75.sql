-- =====================================================================
-- MIGRATION 75 — SAVOIR QUELS ÉCRANS SERVENT
-- 29 décembre 2026
-- =====================================================================
--
-- Demandé par l'éditeur : savoir ce que les commerçants font de Gollam.
-- Les types d'opérations se comptent déjà dans `historique` — mais ils
-- ne disent pas si quelqu'un OUVRE un écran sans rien y faire. Or c'est
-- justement le signe le plus utile : un écran ouvert souvent et jamais
-- suivi d'une action, c'est un écran qu'on ne comprend pas.
--
-- DEUX LIMITES SONT INSCRITES DANS LA FORME DE LA TABLE, pas dans une
-- promesse. C'est voulu : une promesse se contourne, une clé primaire
-- non.
--
-- 1. UN COMPTEUR PAR JOUR, PAS UNE TRACE.
--    La clé est (boutique, écran, jour) et la seule donnée est un
--    nombre. On sait qu'un écran a été ouvert douze fois mardi ; on ne
--    peut pas savoir à quelle heure, ni dans quel ordre, ni reconstituer
--    la journée de quelqu'un. L'information n'existe pas, donc elle ne
--    peut pas fuiter ni être réclamée.
--
-- 2. PAR BOUTIQUE, PAS PAR PERSONNE.
--    Aucun `user_id`. On mesure l'usage d'un logiciel, on ne suit pas un
--    vendeur. Un patron ne pourra pas s'en servir pour surveiller son
--    employé — l'information n'y est pas non plus.
--
-- Aucun montant, aucun nom, aucun article : seulement le nom d'un écran.
-- =====================================================================


create table if not exists usage_ecrans (
  boutique_id uuid    not null references boutiques(id) on delete cascade,
  ecran       text    not null,
  jour        date    not null default current_date,
  ouvertures  integer not null default 1,
  primary key (boutique_id, ecran, jour)
);

alter table usage_ecrans enable row level security;


-- ---------------------------------------------------------------------
-- LECTURE : L'ÉDITEUR SEUL
-- ---------------------------------------------------------------------
-- Pas de politique d'écriture du tout. Les lignes n'entrent que par la
-- fonction ci-dessous, qui vérifie l'appelant. Un client ne peut donc
-- pas gonfler ses chiffres, ni toucher à ceux d'une autre boutique.

drop policy if exists usage_ecrans_lecture_admin on usage_ecrans;
create policy usage_ecrans_lecture_admin on usage_ecrans
  for select using (est_admin());


-- ---------------------------------------------------------------------
-- ÉCRITURE : SEULEMENT POUR UNE BOUTIQUE QU'ON A LE DROIT D'OUVRIR
-- ---------------------------------------------------------------------

create or replace function gollam_noter_ecran(p_boutique uuid, p_ecran text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Rien d'anonyme, et rien pour une boutique qui n'est pas la sienne.
  if auth.uid() is null then
    return;
  end if;
  if p_boutique is null or p_ecran is null or length(btrim(p_ecran)) = 0 then
    return;
  end if;
  if not exists (
    select 1 from (
      select gollam_mes_boutiques()     as id
      union
      select gollam_mes_appartenances() as id
    ) q where q.id = p_boutique
  ) then
    return;
  end if;

  -- Le nom d'écran est borné : on n'accepte pas n'importe quel texte dans
  -- une table que l'éditeur lira. 32 caractères suffisent à un onglet.
  insert into usage_ecrans (boutique_id, ecran, jour, ouvertures)
  values (p_boutique, left(btrim(p_ecran), 32), current_date, 1)
  on conflict (boutique_id, ecran, jour)
  do update set ouvertures = usage_ecrans.ouvertures + 1;
end $$;

revoke all on function gollam_noter_ecran(uuid, text) from public;
grant execute on function gollam_noter_ecran(uuid, text) to authenticated;


-- =====================================================================
-- VÉRIFICATION
-- =====================================================================
select
  (select count(*) from information_schema.columns
    where table_name = 'usage_ecrans' and column_name = 'user_id')  as doit_valoir_zero,
  (select count(*) from pg_policies
    where tablename = 'usage_ecrans' and cmd = 'SELECT')            as lecture_admin,
  (select count(*) from pg_policies
    where tablename = 'usage_ecrans' and cmd <> 'SELECT')           as ecriture_directe_doit_valoir_zero,
  (select count(*) from pg_proc
    where proname = 'gollam_noter_ecran')                           as fonction_posee;
