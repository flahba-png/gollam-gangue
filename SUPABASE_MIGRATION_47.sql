-- ============================================================
-- MIGRATION 47 — Joindre un produit, une vente ou un crédit
-- ============================================================
--
-- C'est la seule chose que WhatsApp ne saura jamais faire, et donc la seule
-- raison pour l'équipe d'ouvrir Gollam plutôt que WhatsApp.
--
--   « Il reste combien de sacs de riz ? »  + la fiche du produit
--   → le patron voit le nom, le STOCK RÉEL et le prix, et répond en un clic.
--
-- On ne stocke QU'UNE RÉFÉRENCE, pas une copie :
--   { "type": "produit", "id": 42, "libelle": "Sac de riz 25kg" }
--
-- Pourquoi pas une copie des valeurs : le stock affiché doit être celui
-- d'AUJOURD'HUI, pas celui d'hier soir quand le message a été envoyé. Une
-- copie figée mentirait au moment précis où on la consulte.
--
-- Le `libelle` ne sert que de repli : si le produit a été supprimé depuis,
-- la bulle affiche son nom au lieu d'un trou.
--
-- À coller dans Supabase → SQL Editor → RUN. Idempotent, sans risque.

alter table messages add column if not exists piece_jointe jsonb;

-- Seuls trois types sont acceptés. Sans cette contrainte, une faute de
-- frappe dans le code produirait une bulle vide que personne ne saurait
-- expliquer six mois plus tard.
alter table messages drop constraint if exists messages_piece_jointe_valide;
alter table messages add constraint messages_piece_jointe_valide check (
  piece_jointe is null
  or (piece_jointe ? 'type'
      and piece_jointe ->> 'type' in ('produit', 'vente', 'credit')
      and piece_jointe ? 'id')
);

-- Vérification — à lire après exécution.
select column_name, data_type
from information_schema.columns
where table_name = 'messages' and column_name = 'piece_jointe';
