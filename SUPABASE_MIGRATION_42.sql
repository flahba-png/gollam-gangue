-- Migration 42 : SÉCURITÉ — un employé ne peut plus effacer les preuves
--
-- Avant : les membres d'une boutique avaient un droit « for all » sur
-- historique, produits et credits — donc le droit de SUPPRIMER. Un vendeur
-- pouvait effacer une vente via l'API, sans passer par l'application.
-- Après : les employés lisent, créent et modifient ; SEUL LE PROPRIÉTAIRE
-- peut supprimer. C'est ce qui rend la traçabilité anti-vol réelle.
--
-- À coller dans Supabase → SQL Editor → RUN. Idempotent, sans risque.

-- ===== HISTORIQUE =====
drop policy if exists "histo_membre" on historique;
drop policy if exists "histo_membre_lecture_ecriture" on historique;
drop policy if exists "histo_suppression_proprietaire" on historique;

create policy "histo_membre_lecture_ecriture" on historique for select
  using (boutique_id in (select id from boutiques where proprietaire_id = auth.uid())
      or boutique_id in (select boutique_id from membres where user_id = auth.uid()));
create policy "histo_insert_membre" on historique for insert
  with check (boutique_id in (select id from boutiques where proprietaire_id = auth.uid())
           or boutique_id in (select boutique_id from membres where user_id = auth.uid()));
create policy "histo_update_membre" on historique for update
  using (boutique_id in (select id from boutiques where proprietaire_id = auth.uid())
      or boutique_id in (select boutique_id from membres where user_id = auth.uid()))
  with check (boutique_id in (select id from boutiques where proprietaire_id = auth.uid())
           or boutique_id in (select boutique_id from membres where user_id = auth.uid()));
-- Suppression réservée au patron
create policy "histo_suppression_proprietaire" on historique for delete
  using (boutique_id in (select id from boutiques where proprietaire_id = auth.uid()));

-- ===== PRODUITS =====
drop policy if exists "prod_membre" on produits;
drop policy if exists "prod_suppression_proprietaire" on produits;

create policy "prod_select_membre" on produits for select
  using (boutique_id in (select id from boutiques where proprietaire_id = auth.uid())
      or boutique_id in (select boutique_id from membres where user_id = auth.uid()));
create policy "prod_insert_membre" on produits for insert
  with check (boutique_id in (select id from boutiques where proprietaire_id = auth.uid())
           or boutique_id in (select boutique_id from membres where user_id = auth.uid()));
create policy "prod_update_membre" on produits for update
  using (boutique_id in (select id from boutiques where proprietaire_id = auth.uid())
      or boutique_id in (select boutique_id from membres where user_id = auth.uid()))
  with check (boutique_id in (select id from boutiques where proprietaire_id = auth.uid())
           or boutique_id in (select boutique_id from membres where user_id = auth.uid()));
create policy "prod_suppression_proprietaire" on produits for delete
  using (boutique_id in (select id from boutiques where proprietaire_id = auth.uid()));

-- ===== CRÉDITS =====
drop policy if exists "credits_membre" on credits;
drop policy if exists "credits_suppression_proprietaire" on credits;

create policy "credits_select_membre" on credits for select
  using (boutique_id in (select id from boutiques where proprietaire_id = auth.uid())
      or boutique_id in (select boutique_id from membres where user_id = auth.uid()));
create policy "credits_insert_membre" on credits for insert
  with check (boutique_id in (select id from boutiques where proprietaire_id = auth.uid())
           or boutique_id in (select boutique_id from membres where user_id = auth.uid()));
create policy "credits_update_membre" on credits for update
  using (boutique_id in (select id from boutiques where proprietaire_id = auth.uid())
      or boutique_id in (select boutique_id from membres where user_id = auth.uid()))
  with check (boutique_id in (select id from boutiques where proprietaire_id = auth.uid())
           or boutique_id in (select boutique_id from membres where user_id = auth.uid()));
-- Une fiche de crédit soldée est supprimée par l'app lors d'un paiement complet :
-- on autorise donc la suppression aux membres SEULEMENT si la dette est à zéro.
create policy "credits_suppression" on credits for delete
  using (
    boutique_id in (select id from boutiques where proprietaire_id = auth.uid())
    or (coalesce(reste_a_payer, 0) = 0
        and boutique_id in (select boutique_id from membres where user_id = auth.uid()))
  );
