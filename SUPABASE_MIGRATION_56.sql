-- =====================================================================
-- MIGRATION 56 — L'ABONNEMENT DU PATRON DOIT PROFITER À SES EMPLOYÉS
--
-- LE DÉFAUT, signalé par le patron le 10 déc. 2026. Dans App.jsx,
-- l'abonnement n'était chargé que pour un propriétaire :
--     if (proprio) { ... setAbonnement(abo) }
-- Pour un employé, abonnement restait nul, et planEffectif(null) renvoie
-- 'gratuit'. Résultat : un patron qui paie Entreprise avait des vendeurs
-- en plan GRATUIT — historique tronqué, transferts et journal fermés.
-- Ce sont pourtant les employés qui se servent de l'app toute la journée.
--
-- POURQUOI UNE FONCTION ET PAS UNE POLICY. Un employé n'a pas le droit de
-- lire la ligne d'abonnement de son patron, et c'est bien ainsi : elle
-- contient son email, le montant payé, son nom. On n'ouvre donc pas la
-- table. Cette fonction ne rend que deux choses — le plan et la date de
-- fin — et seulement à quelqu'un qui possède la boutique ou qui y est
-- inscrit comme membre.
--
-- LE PLAN EST NEUTRALISÉ À L'EXPIRATION. Si la date est passée, la
-- fonction renvoie 'expire', que planEffectif traduit en 'gratuit'. Sans
-- cela, un patron qui arrête de payer laisserait ses vendeurs profiter
-- des fonctions payantes indéfiniment.
--
-- SI TU NE COLLES PAS CETTE MIGRATION, rien ne casse : l'app ne trouve
-- pas la fonction, retombe sur le plan gratuit, et se comporte comme
-- aujourd'hui. Le correctif est simplement sans effet.
--
-- À COLLER DANS : Supabase → SQL Editor → Run
-- =====================================================================

create or replace function gollam_plan_boutique(p_boutique uuid)
returns table (plan_actif text, fin timestamptz)
language sql
security definer
stable
set search_path = public
as $$
  select
    case when a.date_fin > now() then a.plan else 'expire' end,
    a.date_fin
  from boutiques b
  join abonnements a on a.proprietaire_id = b.proprietaire_id
  where b.id = p_boutique
    and auth.uid() is not null
    and (
      -- soit la boutique est à moi
      b.proprietaire_id = auth.uid()
      -- soit j'y travaille
      or exists (
        select 1 from membres m
         where m.boutique_id = b.id and m.user_id = auth.uid()
      )
    );
$$;

-- Un visiteur non connecté n'a rien à y faire : la fonction filtre déjà
-- sur auth.uid(), mais autant ne pas la lui proposer.
revoke all on function gollam_plan_boutique(uuid) from public, anon;
grant execute on function gollam_plan_boutique(uuid) to authenticated;


-- =====================================================================
-- VÉRIFICATIONS
-- =====================================================================

-- a) La fonction existe
select proname from pg_proc where proname = 'gollam_plan_boutique';

-- b) Elle ne doit RIEN renvoyer ici : l'éditeur SQL n'a pas d'identité
--    connectée, donc auth.uid() est nul. Zéro ligne = le filtre marche.
select * from gollam_plan_boutique(
  (select id from boutiques limit 1)
);

-- c) Les tables répondent toujours
select count(*) from produits;
