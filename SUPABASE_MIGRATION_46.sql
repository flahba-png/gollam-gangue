-- ============================================================
-- MIGRATION 46 — Répondre, supprimer, et savoir qui a lu
-- ============================================================
--
-- Trois gestes que toute l'équipe connaît déjà par WhatsApp, et qu'elle
-- cherchera dès le premier jour dans Gollam :
--
--   repond_a  : citer un message précis. Dès qu'on est trois dans le groupe,
--               sans citation on ne sait plus qui répond à quoi.
--   supprime  : retirer son propre message. Un vendeur annonce un prix faux ;
--               aujourd'hui ce prix reste affiché pour toujours.
--   lu_par    : qui a lu. Le patron doit pouvoir distinguer « il n'a pas vu »
--               de « il a vu et il n'a rien fait ». Ce n'est pas la même
--               conversation le lendemain.
--
-- Rien n'est supprimé, rien ne change pour les messages déjà écrits.
-- À coller dans Supabase → SQL Editor → RUN. Idempotent, sans risque.

-- 1. Le message cité. On garde l'identifiant seulement : le texte cité est
--    relu depuis le message d'origine, pour qu'une suppression le fasse
--    disparaître partout. ON DELETE SET NULL : effacer un message ne doit
--    jamais emporter les réponses qu'il a reçues.
alter table messages
  add column if not exists repond_a bigint references messages(id) on delete set null;

-- 2. La suppression est un DRAPEAU, pas un DELETE.
--    Effacer vraiment la ligne detruirait la preuve : dans un commerce, un
--    message efface est souvent exactement celui qui comptait. On garde la
--    trace, on cache le contenu. C'est aussi ce que fait WhatsApp.
alter table messages add column if not exists supprime boolean not null default false;
alter table messages add column if not exists supprime_le timestamptz;

-- 3. Qui a lu, et quand. Un objet { "user_id": "date" } : pas de table en
--    plus, pas de jointure, et ça marche hors connexion comme le reste.
alter table messages add column if not exists lu_par jsonb not null default '{}'::jsonb;

-- 4. Le fil se lit toujours du plus ancien au plus récent, par boutique.
create index if not exists idx_messages_boutique_date on messages (boutique_id, created_at);
create index if not exists idx_messages_repond_a on messages (repond_a);

-- 5. SÉCURITÉ — on ne modifie que SES PROPRES messages.
--    Sans cette règle, un vendeur pourrait effacer la consigne du patron et
--    dire ensuite qu'il ne l'a jamais reçue.
drop policy if exists "msg_update_membre" on messages;
drop policy if exists "msg_update_auteur" on messages;
drop policy if exists "msg_marquer_lu" on messages;

create policy "msg_update_auteur" on messages for update
  using (expediteur_id = auth.uid())
  with check (expediteur_id = auth.uid());

-- 5 bis. Marquer comme lu passe par une FONCTION, pas par une policy.
--
--    Une deuxième policy "for update" ouverte aux membres aurait annulé la
--    précédente : en Postgres, dès qu'UNE policy autorise, l'écriture passe.
--    Le vendeur aurait pu modifier n'importe quel message. Et RLS ne sait pas
--    protéger une colonne en particulier.
--
--    Cette fonction n'écrit QUE lu_par, et seulement sur un message de la
--    boutique du lecteur. Le reste du message lui reste inaccessible.
create or replace function marquer_message_lu(p_message_id bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update messages
     set lu_par = coalesce(lu_par, '{}'::jsonb)
                  || jsonb_build_object(auth.uid()::text, now())
   where id = p_message_id
     and expediteur_id <> auth.uid()
     and (boutique_id in (select id from boutiques where proprietaire_id = auth.uid())
       or boutique_id in (select boutique_id from membres where user_id = auth.uid()));
end;
$$;

revoke all on function marquer_message_lu(bigint) from public;
grant execute on function marquer_message_lu(bigint) to authenticated;

-- 6. Vérification — à lire après exécution. Les trois colonnes doivent sortir.
select column_name, data_type, column_default
from information_schema.columns
where table_name = 'messages'
  and column_name in ('repond_a', 'supprime', 'supprime_le', 'lu_par')
order by column_name;
