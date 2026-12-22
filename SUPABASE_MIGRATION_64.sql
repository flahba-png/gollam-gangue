-- =====================================================================
-- MIGRATION 64 — LES TRANCHES DE PRIX, RÉGLÉES UNE FOIS POUR TOUTES
-- =====================================================================
--
-- POURQUOI.
-- Aujourd'hui les paliers (demi-gros, gros) se règlent ARTICLE PAR ARTICLE :
-- prix_demi_gros, prix_gros, seuil_demi_gros, seuil_gros sont des colonnes de
-- la table produits. Sur une boutique de 2 700 articles, c'est 2 700 fois le
-- même réglage. En pratique, personne ne le fait : les paliers restent vides
-- et le gros se négocie de tête, au comptoir.
--
-- LE CHOIX DE FOND : DES POURCENTAGES, PAS DES FRANCS.
-- Une tranche partagée par tout le stock ne peut pas porter un prix en
-- francs — le prix du gros n'est pas le même pour un pneu et pour un bidon.
-- Elle porte donc un SEUIL (à partir de combien) et une REMISE EN POURCENT,
-- appliquée au prix de vente de chaque article.
--
-- CE QUI EXISTE N'EST PAS TOUCHÉ.
-- Les colonnes de produits restent, et elles GAGNENT sur la tranche : un
-- article dont le patron a réglé le prix de gros à la main garde son prix.
-- Aucune donnée n'est réécrite par cette migration. L'ordre est :
--      prix écrit sur l'article  >  tranche de l'article  >  tranche par
--      défaut de la boutique  >  pas de palier
--
-- SÛRE À RELANCER : tout est en IF NOT EXISTS / ON CONFLICT.
-- =====================================================================

-- 1) LA TABLE DES TRANCHES -------------------------------------------
create table if not exists public.tranches_prix (
  id                uuid primary key default gen_random_uuid(),
  boutique_id       uuid not null references public.boutiques(id) on delete cascade,
  nom               text not null,
  -- Demi-gros : à partir de seuil_demi_gros unités, remise pct_demi_gros %.
  seuil_demi_gros   integer not null default 0 check (seuil_demi_gros >= 0),
  pct_demi_gros     numeric(5,2) not null default 0 check (pct_demi_gros >= 0 and pct_demi_gros <= 90),
  -- Gros : à partir de seuil_gros unités, remise pct_gros %.
  seuil_gros        integer not null default 0 check (seuil_gros >= 0),
  pct_gros          numeric(5,2) not null default 0 check (pct_gros >= 0 and pct_gros <= 90),
  -- La tranche appliquée aux articles qui n'en désignent aucune.
  par_defaut        boolean not null default false,
  actif             boolean not null default true,
  cree_par          text,
  created_at        timestamptz not null default now()
);

-- Le seuil du gros doit être au-dessus de celui du demi-gros, sinon le
-- demi-gros ne s'applique jamais et le réglage ment au commerçant.
alter table public.tranches_prix drop constraint if exists tranches_prix_seuils_coherents;
alter table public.tranches_prix add constraint tranches_prix_seuils_coherents
  check (seuil_gros = 0 or seuil_demi_gros = 0 or seuil_gros > seuil_demi_gros);

-- Une seule tranche par défaut par boutique : deux rendraient le prix
-- appliqué dépendant de l'ordre de lecture, donc imprévisible.
create unique index if not exists tranches_prix_une_seule_par_defaut
  on public.tranches_prix (boutique_id) where par_defaut;

create index if not exists tranches_prix_boutique on public.tranches_prix (boutique_id);

-- 2) LE LIEN DEPUIS LES ARTICLES --------------------------------------
-- on delete set null : supprimer une tranche ne doit JAMAIS supprimer des
-- articles. L'article retombe simplement sur la tranche par défaut.
alter table public.produits
  add column if not exists tranche_id uuid references public.tranches_prix(id) on delete set null;

create index if not exists produits_tranche on public.produits (tranche_id);

-- 3) QUI A LE DROIT ----------------------------------------------------
alter table public.tranches_prix enable row level security;

drop policy if exists "tranches lecture" on public.tranches_prix;
create policy "tranches lecture" on public.tranches_prix
  for select using (
    boutique_id in (
      select b.id from public.boutiques b where b.proprietaire_id = auth.uid()
      union
      select m.boutique_id from public.membres m where m.user_id = auth.uid()
    )
  );

-- Écriture réservée au propriétaire : une remise de gros engage la marge de
-- la boutique, ce n'est pas un réglage de vendeur.
drop policy if exists "tranches ecriture" on public.tranches_prix;
create policy "tranches ecriture" on public.tranches_prix
  for all using (
    boutique_id in (select b.id from public.boutiques b where b.proprietaire_id = auth.uid())
  ) with check (
    boutique_id in (select b.id from public.boutiques b where b.proprietaire_id = auth.uid())
  );

-- 4) VÉRIFICATION ------------------------------------------------------
-- Doit renvoyer 3 lignes : la table, la colonne, et la RLS active.
select 'table tranches_prix' as quoi,
       (select count(*) from information_schema.tables
         where table_schema = 'public' and table_name = 'tranches_prix') as ok
union all
select 'colonne produits.tranche_id',
       (select count(*) from information_schema.columns
         where table_schema = 'public' and table_name = 'produits' and column_name = 'tranche_id')
union all
select 'RLS active',
       (select count(*) from pg_tables
         where schemaname = 'public' and tablename = 'tranches_prix' and rowsecurity);
