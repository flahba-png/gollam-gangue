-- ════════════════════════════════════════════════════════════════════
-- MIGRATION 67 — LA CAISSE DIT ENFIN CE QUI EST SORTI
-- 23 décembre 2026
--
-- POURQUOI. Deux trous trouvés en lisant la sauvegarde du patron :
--
--   1. LA CLÔTURE OUBLIAIT LES DÉPENSES. Son attendu était
--      `fond + ventes en espèces`, sans jamais déduire ce qui sortait du
--      tiroir. Ses 4 dépenses étaient TOUTES en espèces (111 000 F) —
--      dont une de 100 000 F, qui lui a annoncé ce soir-là 100 000 F de
--      manque dans sa caisse. Un écart faux accuse quelqu'un.
--
--   2. LES PAIEMENTS FOURNISSEURS N'EXISTAIENT NULLE PART. 4 020 000 F
--      versés d'après `dettes_fournisseurs`, zéro ligne dans
--      `historique`.
--
-- LE CHOIX DE FOND : UN TYPE À PART, PAS UNE « DÉPENSE ».
--   Le bénéfice se calcule `marge - depenses`, et la marge a DÉJÀ déduit
--   le prix d'achat des articles vendus. Enregistrer un règlement de
--   fournisseur en dépense aurait soustrait deux fois le coût de la même
--   marchandise — 4 millions de bénéfice en moins, pour une correction
--   censée aider.
--
--        UN PAIEMENT FOURNISSEUR EST UN MOUVEMENT DE CAISSE,
--        PAS UNE CHARGE. La charge a été comptée à la vente.
--
-- CE QUE FAIT CETTE MIGRATION : elle ajoute UNE colonne de confort.
-- L'application fonctionne déjà sans elle (elle réessaie l'écriture sans
-- la colonne), et l'écart de caisse est juste dans les deux cas :
-- `attendu_especes` est calculé avant l'écriture. La colonne sert à
-- RELIRE plus tard le détail d'une clôture passée.
--
-- AUCUNE DONNÉE N'EST RÉÉCRITE. SÛRE À RELANCER.
-- À LANCER DANS : Supabase → SQL Editor → New query → Run.
-- ════════════════════════════════════════════════════════════════════

alter table public.clotures
  add column if not exists sorties_especes integer not null default 0;

-- Un montant sorti ne peut pas être négatif : ce serait une entrée, et
-- elle a déjà sa place dans les ventes.
alter table public.clotures drop constraint if exists clotures_sorties_positives;
alter table public.clotures add constraint clotures_sorties_positives
  check (sorties_especes >= 0);

-- Retrouver vite les journées où de l'argent est sorti du tiroir.
create index if not exists clotures_avec_sorties
  on public.clotures (boutique_id, date) where sorties_especes > 0;


-- ════════════════════════════════════════════════════════════════════
-- VÉRIFICATION — doit renvoyer 1 ligne, à 1.
-- ════════════════════════════════════════════════════════════════════
select 'colonne clotures.sorties_especes' as quoi,
       (select count(*) from information_schema.columns
         where table_schema = 'public'
           and table_name = 'clotures'
           and column_name = 'sorties_especes') as ok;
