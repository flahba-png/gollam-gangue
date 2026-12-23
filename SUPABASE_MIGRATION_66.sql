-- ════════════════════════════════════════════════════════════════════
-- MIGRATION 66 — LE JOURNAL, LISIBLE PAR QUI LE PATRON AUTORISE
-- 23 décembre 2026
--
-- POURQUOI. Le patron a demandé qui a accès au journal, et a voulu les
-- deux choses à la fois : caché par défaut aux gérants, ET donné à qui
-- il veut. C'est donc une permission, pas un rôle.
--
-- CE QUI NE CHANGE PAS, ET QUI EST L'ESSENTIEL :
--   - AUCUNE règle de suppression. AUCUNE règle de modification.
--     Avec la RLS active, ce qui n'est pas autorisé est REFUSÉ : le
--     journal reste en AJOUT SEUL. Personne ne peut effacer ni réécrire
--     une ligne depuis l'application, quel que soit son rôle.
--   - L'écriture reste ouverte à tout membre : le journal doit
--     enregistrer l'acte de celui qui le commet.
--
-- CE QUI CHANGE : la lecture, réservée au propriétaire, s'ouvre aussi
-- aux membres dont la fiche porte journal_voir = true.
--
-- À LANCER DANS : Supabase → SQL Editor → New query → Run.
-- Sans cette migration, un gérant autorisé verra le bandeau
-- « Journal ILLISIBLE » au lieu d'une page vide trompeuse.
-- ════════════════════════════════════════════════════════════════════

-- ── journal_audit ───────────────────────────────────────────────────
drop policy if exists "audit_select_owner" on journal_audit;
create policy "audit_select_owner" on journal_audit for select
  using (
    boutique_id in (select id from boutiques where proprietaire_id = auth.uid())
    or boutique_id in (
      select boutique_id from membres
      where user_id = auth.uid()
        and coalesce(permissions ->> 'journal_voir', 'false') = 'true'
    )
  );

-- ── logs_modifications ──────────────────────────────────────────────
drop policy if exists "logsmod_select_owner" on logs_modifications;
create policy "logsmod_select_owner" on logs_modifications for select
  using (
    boutique_id in (select id from boutiques where proprietaire_id = auth.uid())
    or boutique_id in (
      select boutique_id from membres
      where user_id = auth.uid()
        and coalesce(permissions ->> 'journal_voir', 'false') = 'true'
    )
  );

-- ── VÉRIFICATION (n'affiche aucune donnée de client) ────────────────
-- Doit rendre 2 lignes « select » et AUCUNE ligne « delete »/« update ».
select tablename, cmd, policyname
from pg_policies
where tablename in ('journal_audit', 'logs_modifications')
order by tablename, cmd;
