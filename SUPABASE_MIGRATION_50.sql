-- =====================================================================
-- MIGRATION 50 — FERMER L'ACCÈS PUBLIC AUX PHOTOS ET NOTES VOCALES
--
-- PROBLÈME TROUVÉ : le stockage « chat-media » était public en lecture,
-- et n'importe qui pouvait LISTER son contenu avec la clé publique de
-- l'app (vérifié depuis l'extérieur : la liste des dossiers répond). Les
-- photos et notes vocales envoyées dans le chat d'équipe de N'IMPORTE
-- QUELLE boutique étaient donc téléchargeables par un inconnu.
--
-- Après cette migration : chaque média n'est lisible que par le patron de
-- la boutique concernée et ses employés, via une URL signée d'1 heure.
--
-- À COLLER DANS : Supabase → SQL Editor → Run
-- Ne supprime aucun fichier, ne touche à aucune donnée.
-- =====================================================================

-- 1) Le stockage n'est plus public.
update storage.buckets set public = false where id = 'chat-media';

-- 2) Lecture : réservée aux membres de la boutique dont c'est le dossier.
--    Le chemin est « <id de la boutique>/<fichier> », donc le 1er dossier
--    dit à qui appartient le média.
drop policy if exists "chatmedia_read" on storage.objects;
create policy "chatmedia_read" on storage.objects for select to authenticated
  using (
    bucket_id = 'chat-media'
    and (storage.foldername(name))[1] in (
      select id::text from boutiques where proprietaire_id = auth.uid()
      union
      select boutique_id::text from membres where user_id = auth.uid()
    )
  );

-- 3) Envoi : même règle. Avant, tout compte connecté pouvait déposer un
--    fichier dans le dossier de n'importe quelle boutique.
drop policy if exists "chatmedia_insert" on storage.objects;
create policy "chatmedia_insert" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'chat-media'
    and (storage.foldername(name))[1] in (
      select id::text from boutiques where proprietaire_id = auth.uid()
      union
      select boutique_id::text from membres where user_id = auth.uid()
    )
  );

-- 4) Suppression : seul le patron de la boutique.
drop policy if exists "chatmedia_delete" on storage.objects;
create policy "chatmedia_delete" on storage.objects for delete to authenticated
  using (
    bucket_id = 'chat-media'
    and (storage.foldername(name))[1] in (
      select id::text from boutiques where proprietaire_id = auth.uid()
    )
  );

-- VÉRIFICATION (optionnelle) : doit renvoyer public = false
select id, public from storage.buckets where id = 'chat-media';
