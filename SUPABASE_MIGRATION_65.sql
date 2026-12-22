-- =====================================================================
-- MIGRATION 65 — TROIS AJOUTS, UNE SEULE FOIS À COLLER
-- =====================================================================
--
-- Elle regroupe ce qui demande une modification de base, pour n'avoir
-- qu'un seul passage dans Supabase :
--   1) l'ouverture de caisse
--   2) les factures fournisseurs
--   3) les taxes multiples
--   4) l'encaissement d'une facture en plusieurs fois
--
-- SÛRE À RELANCER : tout est en IF NOT EXISTS.
-- AUCUNE DONNÉE EXISTANTE N'EST RÉÉCRITE.
-- =====================================================================


-- =====================================================================
-- 1) L'OUVERTURE DE CAISSE
-- =====================================================================
--
-- POURQUOI. La clôture du soir demande déjà le « fond de caisse » : ce
-- qu'il y avait dans le tiroir le matin. Mais elle le demande LE SOIR, et
-- le commerçant le tape de mémoire, après dix heures de comptoir. Un fond
-- mal rappelé fausse l'écart, et un écart faux ne sert à rien : soit il
-- accuse à tort, soit il cache un vrai trou.
--
-- On enregistre donc le fond LE MATIN, au moment où on le compte. Le soir,
-- la clôture le reprend toute seule.
--
-- Une seule ouverture par boutique et par jour : deux rendraient le fond
-- ambigu, donc l'écart inutilisable.

create table if not exists public.ouvertures_caisse (
  id           uuid primary key default gen_random_uuid(),
  boutique_id  uuid not null references public.boutiques(id) on delete cascade,
  date_iso     date not null,
  fond         integer not null default 0 check (fond >= 0),
  ouvert_par   text,
  heure        text,
  note         text,
  created_at   timestamptz not null default now()
);

create unique index if not exists ouvertures_caisse_un_par_jour
  on public.ouvertures_caisse (boutique_id, date_iso);

alter table public.ouvertures_caisse enable row level security;

drop policy if exists "ouvertures lecture" on public.ouvertures_caisse;
create policy "ouvertures lecture" on public.ouvertures_caisse
  for select using (
    boutique_id in (
      select b.id from public.boutiques b where b.proprietaire_id = auth.uid()
      union
      select m.boutique_id from public.membres m where m.user_id = auth.uid()
    )
  );

-- Le vendeur ouvre sa caisse : c'est son geste du matin, pas celui du
-- patron. L'écriture suit donc la même règle que la lecture.
drop policy if exists "ouvertures ecriture" on public.ouvertures_caisse;
create policy "ouvertures ecriture" on public.ouvertures_caisse
  for all using (
    boutique_id in (
      select b.id from public.boutiques b where b.proprietaire_id = auth.uid()
      union
      select m.boutique_id from public.membres m where m.user_id = auth.uid()
    )
  ) with check (
    boutique_id in (
      select b.id from public.boutiques b where b.proprietaire_id = auth.uid()
      union
      select m.boutique_id from public.membres m where m.user_id = auth.uid()
    )
  );


-- =====================================================================
-- 2) LES FACTURES FOURNISSEURS
-- =====================================================================
--
-- POURQUOI. Aujourd'hui il y a le bon de commande d'un côté et la dette de
-- l'autre. Il manque la pièce du milieu : la facture que le fournisseur
-- remet, avec son numéro, son montant et son état — réglée, partielle,
-- impayée. Sans elle, on ne peut pas répondre à « combien je dois à
-- APSONIC, et sur quelles factures ».

create table if not exists public.factures_fournisseurs (
  id               uuid primary key default gen_random_uuid(),
  boutique_id      uuid not null references public.boutiques(id) on delete cascade,
  fournisseur_id   uuid,
  fournisseur_nom  text not null,
  numero           text not null,
  date_iso         date not null,
  echeance         date,
  total            integer not null default 0 check (total >= 0),
  paye             integer not null default 0 check (paye >= 0),
  reste_a_payer    integer not null default 0 check (reste_a_payer >= 0),
  -- bon_commande_id relie la facture à la commande qu'elle solde, quand
  -- elle en vient. on delete set null : supprimer une commande ne doit
  -- jamais faire disparaître une facture déjà reçue.
  bon_commande_id  uuid,
  description      text,
  cree_par         text,
  created_at       timestamptz not null default now()
);

-- Un même numéro de facture ne peut pas arriver deux fois du même
-- fournisseur dans la même boutique : ce serait un double paiement.
create unique index if not exists factures_fourn_numero_unique
  on public.factures_fournisseurs (boutique_id, fournisseur_nom, numero);

create index if not exists factures_fourn_boutique
  on public.factures_fournisseurs (boutique_id);
create index if not exists factures_fourn_reste
  on public.factures_fournisseurs (boutique_id) where reste_a_payer > 0;

alter table public.factures_fournisseurs enable row level security;

drop policy if exists "factures fourn lecture" on public.factures_fournisseurs;
create policy "factures fourn lecture" on public.factures_fournisseurs
  for select using (
    boutique_id in (
      select b.id from public.boutiques b where b.proprietaire_id = auth.uid()
      union
      select m.boutique_id from public.membres m where m.user_id = auth.uid()
    )
  );

-- Payer un fournisseur engage l'argent de la boutique : propriétaire seul.
drop policy if exists "factures fourn ecriture" on public.factures_fournisseurs;
create policy "factures fourn ecriture" on public.factures_fournisseurs
  for all using (
    boutique_id in (select b.id from public.boutiques b where b.proprietaire_id = auth.uid())
  ) with check (
    boutique_id in (select b.id from public.boutiques b where b.proprietaire_id = auth.uid())
  );


-- =====================================================================
-- 3) LES TAXES MULTIPLES
-- =====================================================================
--
-- POURQUOI. Aujourd'hui une boutique porte UN taux (boutiques.taux_tva).
-- On ne peut donc pas avoir deux taux, ni une remise nommée réutilisable.
--
-- boutiques.taux_tva N'EST PAS SUPPRIMÉ : il reste la valeur par défaut,
-- et une boutique qui ne crée aucune taxe continue exactement comme avant.

create table if not exists public.taxes (
  id           uuid primary key default gen_random_uuid(),
  boutique_id  uuid not null references public.boutiques(id) on delete cascade,
  code         text not null,
  libelle      text not null,
  -- 'tva' s'ajoute au prix, 'remise' s'en retire. Un seul champ de type
  -- plutôt que deux tables : c'est le même objet vu du commerçant.
  type         text not null default 'tva' check (type in ('tva', 'remise')),
  taux         numeric(5,2) not null default 0 check (taux >= 0 and taux <= 100),
  actif        boolean not null default true,
  par_defaut   boolean not null default false,
  created_at   timestamptz not null default now()
);

create unique index if not exists taxes_code_unique
  on public.taxes (boutique_id, code);

-- Une seule taxe par défaut par type : deux rendraient le montant
-- appliqué dépendant de l'ordre de lecture.
create unique index if not exists taxes_une_seule_par_defaut
  on public.taxes (boutique_id, type) where par_defaut;

alter table public.taxes enable row level security;

drop policy if exists "taxes lecture" on public.taxes;
create policy "taxes lecture" on public.taxes
  for select using (
    boutique_id in (
      select b.id from public.boutiques b where b.proprietaire_id = auth.uid()
      union
      select m.boutique_id from public.membres m where m.user_id = auth.uid()
    )
  );

drop policy if exists "taxes ecriture" on public.taxes;
create policy "taxes ecriture" on public.taxes
  for all using (
    boutique_id in (select b.id from public.boutiques b where b.proprietaire_id = auth.uid())
  ) with check (
    boutique_id in (select b.id from public.boutiques b where b.proprietaire_id = auth.uid())
  );


-- =====================================================================
-- 4) ENCAISSER UNE FACTURE EN PLUSIEURS FOIS
-- =====================================================================
--
-- POURQUOI. Une facture n'a aujourd'hui que deux états : impayée ou payée.
-- Or un client règle souvent 50 000 le jour même et le reste le vendredi.
-- Sans montant déjà versé, le commerçant n'a que deux mauvais choix :
-- laisser « impayée » (et oublier ce qui est rentré), ou cocher « payée »
-- (et perdre la trace de ce qui reste dû).
--
-- On ajoute donc le montant déjà réglé. Le reste à payer s'en déduit, et
-- l'état « partielle » devient possible.
--
-- DÉFAUT À ZÉRO : toutes les factures existantes restent exactement dans
-- l'état où elles sont. Rien n'est réécrit.

alter table public.documents
  add column if not exists paye integer not null default 0;

-- Un versement ne peut pas être négatif. On ne borne PAS par le total :
-- une facture peut être réglée en trop (acompte sur la suivante), et
-- refuser ce cas bloquerait une situation réelle au comptoir.
alter table public.documents drop constraint if exists documents_paye_positif;
alter table public.documents add constraint documents_paye_positif check (paye >= 0);

-- Retrouver vite ce qui n'est pas soldé, toutes boutiques confondues.
create index if not exists documents_impayes
  on public.documents (boutique_id, statut) where statut <> 'payee';


-- =====================================================================
-- VÉRIFICATION — doit renvoyer 4 lignes, toutes à 1
-- =====================================================================
select 'ouvertures_caisse' as quoi,
       (select count(*) from information_schema.tables
         where table_schema = 'public' and table_name = 'ouvertures_caisse') as ok
union all
select 'factures_fournisseurs',
       (select count(*) from information_schema.tables
         where table_schema = 'public' and table_name = 'factures_fournisseurs')
union all
select 'taxes',
       (select count(*) from information_schema.tables
         where table_schema = 'public' and table_name = 'taxes')
union all
select 'colonne documents.paye',
       (select count(*) from information_schema.columns
         where table_schema = 'public' and table_name = 'documents' and column_name = 'paye');
