-- ════════════════════════════════════════════════════════════════
-- MIGRATION 71 — OÙ EST VRAIMENT LA BOUTIQUE
-- 27 décembre 2026
--
-- Le panneau « Mes utilisateurs » pose chaque boutique sur le CENTRE
-- de sa ville, parce que c'est tout ce qu'on sait d'elle : un nom de
-- ville tapé au clavier. Vingt commerçants d'Abidjan se retrouvent
-- empilés sur le même point.
--
-- Le patron a montré Snap Map. Ce qui fait la force de cette carte
-- n'est pas son dessin : c'est que chaque point est une position
-- réelle. Sans ça, la plus belle carte du monde reste approximative.
--
-- ─── QUI MARQUE, ET POURQUOI C'EST LUI ───
--
-- Décision du patron, le 27 décembre 2026 : « moi seul, le
-- propriétaire de l'application ». Pas les commerçants, pas leurs
-- vendeurs. Lui.
--
-- C'est cohérent avec sa façon de travailler : il fait des tournées,
-- il va voir ses clients dans leur boutique. Debout devant la
-- devanture, il marque. Ce qu'on enregistre est alors l'ADRESSE D'UN
-- COMMERCE, relevée par celui qui s'y est rendu — pas la position
-- d'une personne, et jamais un suivi.
--
-- Une première version faisait marquer chaque commerçant depuis son
-- propre téléphone, avec un écran de consentement. Elle est
-- abandonnée : le patron ne veut pas demander ça à ses clients, et
-- il a raison de ne pas faire apparaître une demande de
-- géolocalisation dans une application de caisse.
--
-- ─── DEUX RÈGLES QUI NE SE NÉGOCIENT PAS ───
--
-- 1. SEUL L'ADMINISTRATEUR ÉCRIT. `est_admin()` garde les deux
--    fonctions, et la table reste fermée en écriture par la RLS.
--    Aucun commerçant ne peut poser un point, ni sur sa boutique ni
--    sur celle d'un autre.
--
-- 2. ÇA S'EFFACE. `gollam_retirer_position` remet tout à vide, sans
--    condition. Si un commerçant demande que sa boutique ne soit
--    plus pointée, c'est une seule opération — et il faut que ce
--    soit possible sans discussion.
--
-- CE QU'ON N'ENREGISTRE PAS, ET QUI NE DOIT JAMAIS ÊTRE AJOUTÉ ICI :
-- un historique. Une seule position par boutique, écrasée si on la
-- refait. Pas de table d'historique, pas de relevé répété. Le jour
-- où quelqu'un voudra « garder les anciennes positions », ce sera un
-- autre objet que celui-ci, et il faudra le décider en le sachant.
-- ════════════════════════════════════════════════════════════════

alter table boutiques add column if not exists latitude          double precision;
alter table boutiques add column if not exists longitude         double precision;
-- La précision annoncée par le téléphone, en mètres. Nulle quand le
-- point a été posé à la main sur la carte — et c'est une information
-- utile : elle distingue « relevé sur place » de « placé à vue ».
alter table boutiques add column if not exists position_precision_m real;
alter table boutiques add column if not exists position_prise_le  timestamptz;
-- Comment le point a été posé : 'gps' (sur place, pendant une
-- tournée) ou 'main' (placé sur la carte depuis le bureau). Sans
-- cette colonne, les deux se ressemblent à l'écran, alors que l'un
-- vaut la devanture et l'autre le quartier.
alter table boutiques add column if not exists position_source text
  check (position_source in ('gps','main'));


-- ─────────────────────────────────────────────────────────────────
-- POSER LE POINT — administrateur seulement
-- ─────────────────────────────────────────────────────────────────
create or replace function gollam_marquer_position(
  p_boutique  uuid,
  p_lat       double precision,
  p_lon       double precision,
  p_source    text default 'gps',
  p_precision real default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  touchees int;
begin
  -- La MÊME porte que le panneau « Mes utilisateurs » (migration 69).
  -- Un seul endroit décide qui est administrateur, et c'est
  -- `est_admin()` : deux définitions dériveraient, et l'une des deux
  -- finirait plus permissive que l'autre sans que personne le voie.
  if not est_admin() then
    raise exception 'Réservé à l''administrateur de Gollam.';
  end if;

  if p_source is null or p_source not in ('gps','main') then
    raise exception 'Origine de la position inconnue.';
  end if;

  -- Des coordonnées hors de la Terre sont une erreur de lecture du
  -- capteur, pas une boutique. On refuse plutôt que d'enregistrer un
  -- point qui finirait dessiné au milieu de l'océan.
  if p_lat is null or p_lon is null
     or p_lat < -90 or p_lat > 90
     or p_lon < -180 or p_lon > 180 then
    raise exception 'Position hors limites.';
  end if;

  update boutiques
     set latitude             = p_lat,
         longitude            = p_lon,
         position_source      = p_source,
         position_precision_m = p_precision,
         position_prise_le    = now()
   where id = p_boutique;

  get diagnostics touchees = row_count;
  -- Un identifiant de boutique qui n'existe pas doit se dire, pas
  -- rendre un succès silencieux : sinon on croit avoir marqué une
  -- boutique et le point n'apparaît jamais.
  if touchees = 0 then
    raise exception 'Boutique introuvable.';
  end if;
end;
$$;

revoke all on function gollam_marquer_position(uuid, double precision, double precision, text, real) from public, anon;
grant execute on function gollam_marquer_position(uuid, double precision, double precision, text, real) to authenticated;


-- ─────────────────────────────────────────────────────────────────
-- L'EFFACER — sans condition à remplir
-- ─────────────────────────────────────────────────────────────────
create or replace function gollam_retirer_position(p_boutique uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not est_admin() then
    raise exception 'Réservé à l''administrateur de Gollam.';
  end if;

  update boutiques
     set latitude = null, longitude = null, position_source = null,
         position_precision_m = null, position_prise_le = null
   where id = p_boutique;
end;
$$;

revoke all on function gollam_retirer_position(uuid) from public, anon;
grant execute on function gollam_retirer_position(uuid) to authenticated;


-- ─────────────────────────────────────────────────────────────────
-- LE PANNEAU ADMIN REÇOIT LA POSITION QUAND ELLE EXISTE
--
-- Cette migration REMPLACE la 70, qui n'avait pas encore été
-- appliquée : la fonction rend ici le téléphone (apport de la 70) ET
-- la position. Il n'y a donc qu'un seul SQL à passer.
--
-- Elle rend les coordonnées et RIEN DE PLUS qu'avant : toujours
-- aucun montant, aucun nom de client, aucun article.
-- ─────────────────────────────────────────────────────────────────
drop function if exists gollam_admin_boutiques();

create or replace function gollam_admin_boutiques()
returns table (
  boutique_id   uuid,
  nom           text,
  ville         text,
  email         text,
  telephone     text,
  latitude      double precision,
  longitude     double precision,
  position_src  text,
  position_le   timestamptz,
  creee_le      timestamptz,
  derniere_op   text,
  ops_30j       bigint,
  membres       bigint
)
language sql
security definer
set search_path = public
as $$
  select
    b.id,
    b.nom,
    b.ville,
    coalesce(b.email, a.email),      -- celui de la boutique d'abord
    a.telephone,
    b.latitude,
    b.longitude,
    b.position_source,
    b.position_prise_le,
    b.created_at,
    (select max(h.date_iso) from historique h where h.boutique_id = b.id),
    (select count(*) from historique h
      where h.boutique_id = b.id
        and h.date_iso >= to_char(current_date - 30, 'YYYY-MM-DD')),
    (select count(*) from membres m where m.boutique_id = b.id)
  from boutiques b
  left join abonnements a on a.proprietaire_id = b.id
  where est_admin()
  order by b.created_at desc;
$$;

revoke all on function gollam_admin_boutiques() from public, anon;
grant execute on function gollam_admin_boutiques() to authenticated;


-- ─────────────────────────────────────────────────────────────────
-- VÉRIFICATIONS
-- ─────────────────────────────────────────────────────────────────

-- a) LE TEST QUI COMPTE : toujours le même nombre de boutiques.
--    Tu en avais 21. Si ce chiffre a bougé, arrête et préviens-moi.
select count(*) as boutiques_visibles from gollam_admin_boutiques();

-- b) Combien ont déjà un point. Juste après la migration c'est zéro,
--    et c'est normal : tu n'as encore rien marqué.
select
  count(*) filter (where latitude is not null)             as avec_position,
  count(*) filter (where position_src = 'gps')             as relevees_sur_place,
  count(*) filter (where position_src = 'main')            as placees_a_la_main,
  count(*)                                                  as total
from gollam_admin_boutiques();

-- c) Les colonnes sont bien là.
select column_name, data_type
  from information_schema.columns
 where table_name = 'boutiques'
   and column_name in ('latitude','longitude','position_precision_m',
                       'position_prise_le','position_source')
 order by column_name;
