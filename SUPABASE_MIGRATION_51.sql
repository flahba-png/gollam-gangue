-- =====================================================================
-- MIGRATION 51 — ANTI-DOUBLON DES OPÉRATIONS (réseau faible)
--
-- POURQUOI : sur un réseau faible, une vente peut partir, être enregistrée
-- par la base, mais la réponse se perdre en route. L'app ne peut pas savoir
-- si elle est passée. Si elle renonce, la vente est perdue ; si elle
-- réessaie, elle risque d'être comptée deux fois.
--
-- L'app pose désormais un numéro unique sur chaque opération AVANT de
-- l'envoyer. Cette migration dit à la base de refuser deux fois le même
-- numéro : le doublon devient impossible, même si l'app se trompe.
--
-- À COLLER DANS : Supabase → SQL Editor → Run
-- Ne modifie aucune donnée existante. Les anciennes lignes gardent op_id
-- à NULL, et un index unique ignore les NULL : rien n'est bloqué.
-- =====================================================================

alter table historique add column if not exists op_id text;

-- Un même numéro ne peut pas être enregistré deux fois.
create unique index if not exists historique_op_id_unique
  on historique (op_id) where op_id is not null;

-- VÉRIFICATION : doit renvoyer une ligne (la colonne existe).
select column_name, data_type
from information_schema.columns
where table_name = 'historique' and column_name = 'op_id';
