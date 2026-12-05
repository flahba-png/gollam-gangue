-- ============================================================
-- MIGRATION 44 — Date du dernier mouvement de chaque produit
-- ============================================================
-- Pourquoi : dans le catalogue Stock, un produit à 0 n'apprend rien tant qu'on
-- ne sait pas s'il s'est vidé ce matin ou s'il dort depuis trois mois. C'est la
-- différence entre "recommander d'urgence" et "arrêter d'en acheter".
--
-- On stocke la DATE MÉTIER (celle saisie dans l'app, modifiable), pas l'instant
-- d'écriture : une vente du samedi tapée le lundi doit marquer le samedi.
--
-- À coller dans Supabase → SQL Editor → Run.

alter table produits
  add column if not exists dernier_mouvement date;

-- Rattrapage : on récupère la dernière date connue dans l'historique.
-- Les ventes gardent le détail des lignes dans details_facture.lignes[].nom,
-- ce qui permet de retrouver le produit de façon fiable (sans lire le texte).
with mouvements as (
  select
    h.boutique_id,
    lower(trim(ligne ->> 'nom')) as nom_cle,
    max(h.date_iso::date)        as le_jour
  from historique h
       cross join lateral jsonb_array_elements(
         case
           when jsonb_typeof(h.details_facture -> 'lignes') = 'array'
             then h.details_facture -> 'lignes'
           else '[]'::jsonb
         end
       ) as ligne
  where h.date_iso ~ '^\d{4}-\d{2}-\d{2}$'
  group by h.boutique_id, lower(trim(ligne ->> 'nom'))
)
update produits p
   set dernier_mouvement = m.le_jour
  from mouvements m
 where m.boutique_id = p.boutique_id
   and lower(trim(p.nom)) = m.nom_cle
   and p.dernier_mouvement is null;

-- Filet : un produit jamais vu dans l'historique prend sa date de création,
-- pour ne pas afficher "aucun mouvement" sur un catalogue fraîchement importé.
update produits
   set dernier_mouvement = created_at::date
 where dernier_mouvement is null
   and created_at is not null;

create index if not exists idx_produits_dernier_mouvement
  on produits (boutique_id, dernier_mouvement);
