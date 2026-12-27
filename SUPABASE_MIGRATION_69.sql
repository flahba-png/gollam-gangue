-- ════════════════════════════════════════════════════════════════
-- MIGRATION 69 — VOIR SES UTILISATEURS SANS VOIR LEUR COMMERCE
-- 27 décembre 2026
--
-- Le patron, qui a 21 clients en gratuit : « est-ce que je peux avoir
-- dans l'écran admin une carte où se trouvent les utilisateurs ? »
--
-- Aujourd'hui l'écran admin ne lit que `abonnements` : il montre qui
-- paie quoi, jamais qui utilise l'application. Et la RLS de `boutiques`
-- ne connaît que deux cas — tu ES la boutique, ou tu es membre de la
-- boutique. Un administrateur n'y a aucun droit. La liste reviendrait
-- vide.
--
-- ─────────────────────────────────────────────────────────────────
-- LE CHOIX QUI COMPTE, ET IL EST DÉLIBÉRÉ
--
-- Le chemin court serait une policy « est_admin() peut tout lire » sur
-- boutiques, puis sur historique pour compter les ventes. Ça marche,
-- et ça donne à un seul compte la lecture du commerce de 21 maisons :
-- leurs clients, leurs prix, leurs marges, leurs dettes.
--
-- Ces 21 commerçants n'ont pas confié leur livre de comptes. Ils ont
-- accepté d'essayer un outil. La différence tient à ce qu'on peut
-- lire, et une base ne pardonne pas : ce qui est lisible sera lu un
-- jour, par curiosité ou par accident.
--
-- Cette migration n'ouvre donc AUCUNE table. Elle ajoute une fonction
-- qui rend des COMPTEURS, et rien d'autre :
--   · le nom de la boutique et sa ville — pour savoir qui et où ;
--   · l'e-mail — pour pouvoir les joindre, c'est le minimum du support ;
--   · la date de la dernière opération — pour voir qui a décroché ;
--   · COMBIEN d'opérations sur 30 jours — pour voir qui s'en sert.
--
-- Jamais un montant. Jamais un nom de client. Jamais un article.
-- On mesure l'USAGE de l'application, pas le commerce des gens.
--
-- Si un jour le besoin change — facturer à l'usage, par exemple — on
-- ajoutera une colonne ici, en sachant ce qu'on ajoute. C'est tout le
-- but de passer par une fonction plutôt que par une porte ouverte.
-- ════════════════════════════════════════════════════════════════

create or replace function gollam_admin_boutiques()
returns table (
  boutique_id   uuid,
  nom           text,
  ville         text,
  email         text,
  creee_le      timestamptz,
  derniere_op   text,
  ops_30j       bigint,
  membres       bigint
)
language sql
security definer           -- contourne la RLS, d'où le garde ci-dessous
set search_path = public
as $$
  -- LE GARDE. Sans cette ligne, n'importe quel compte connecté
  -- appellerait la fonction et lirait les 21 boutiques. security definer
  -- retire le filet de la RLS : il faut le remettre à la main.
  select
    b.id,
    b.nom,
    b.ville,
    b.email,
    b.created_at,
    (select max(h.date_iso) from historique h where h.boutique_id = b.id),
    (select count(*) from historique h
      where h.boutique_id = b.id
        and h.date_iso >= to_char(current_date - 30, 'YYYY-MM-DD')),
    (select count(*) from membres m where m.boutique_id = b.id)
  from boutiques b
  where est_admin()
  order by b.created_at desc;
$$;

-- Personne d'autre que les comptes connectés ne peut même l'appeler ;
-- et parmi eux, seul un administrateur obtient des lignes.
revoke all on function gollam_admin_boutiques() from public, anon;
grant execute on function gollam_admin_boutiques() to authenticated;


-- ─────────────────────────────────────────────────────────────────
-- VÉRIFICATIONS — à lancer juste après, dans la même fenêtre.
-- ─────────────────────────────────────────────────────────────────

-- a) La fonction existe et elle est bien security definer.
select proname, prosecdef as security_definer
  from pg_proc where proname = 'gollam_admin_boutiques';
-- Attendu : une ligne, security_definer = true

-- b) LE TEST QUI COMPTE : combien de boutiques TU vois.
--    Tu es administrateur, donc tu dois voir toutes tes boutiques.
--    Si ça renvoie 0, c'est que ton compte n'est pas dans `admins` :
--    ne continue pas, dis-le moi.
select count(*) as boutiques_visibles from gollam_admin_boutiques();

-- c) Aucun montant n'est sorti. Cette requête doit échouer avec
--    « column ... does not exist » — c'est la preuve que la fonction
--    ne rend rien du commerce de tes clients.
-- select montant from gollam_admin_boutiques();
