-- ============================================================
-- MIGRATION 58 — Remettre le vrai montant sur les abonnements Entreprise
-- ============================================================
--
-- Pourquoi, le 13 décembre 2026 :
--
-- Jusqu'au correctif de la veille, l'écran des codes d'activation
-- enregistrait TOUJOURS `plan: 'pro'` et `montant: 5000`, même quand un
-- abonnement Entreprise était vendu. La fonction `utiliser_code` écrivait
-- bien le bon plan dans `abonnements`, mais le montant restait celui du Pro.
--
-- Résultat : des clients à 25 000 F enregistrés à 5 000 F. Le client n'était
-- pas lésé — c'est la base qui mentait. Et comme l'écran Admin additionne
-- `montant` pour afficher le chiffre d'affaires, ce chiffre était faux.
--
-- Le correctif protège les ventes à venir. Les lignes déjà écrites, non :
-- elles sont encore là, avec leur mauvais montant.
--
-- CE FICHIER NE CHANGE PAS CE QUE PAIE UN CLIENT. Il ne corrige pas un
-- tarif, il corrige un enregistrement. Décider de facturer la différence à
-- quelqu'un est une autre question, qui ne se règle pas en SQL.
--
-- ------------------------------------------------------------
-- ÉTAPE 1 — REGARDER AVANT D'ÉCRIRE
-- ------------------------------------------------------------
-- Lance CECI SEUL. Rien n'est modifié : la requête liste exactement les
-- lignes que l'étape 2 toucherait, avec l'ancien et le nouveau montant.
--
-- Regarde la colonne `ecart` : c'est ce qui manquait, par mois et par
-- client. Et regarde `depuis_le` : un écart de 20 000 F sur huit mois n'est
-- pas le même sujet qu'un écart d'une semaine.
--
-- Si une ligne te surprend — un client que tu croyais en Pro, ou un montant
-- que tu as fixé toi-même exprès — ARRÊTE-TOI et montre-la-moi. L'étape 2
-- corrigerait tout d'un bloc, y compris un montant que tu avais voulu.

select proprietaire_id,
       nom,
       plan,
       coalesce(boutiques_facturees, 1) as boutiques,
       coalesce(montant, 0)             as montant_enregistre,
       25000                            as montant_attendu,
       25000 - coalesce(montant, 0)     as ecart,
       date_fin,
       created_at                       as depuis_le
from abonnements
where plan = 'entreprise'
  and coalesce(montant, 0) <> 25000
order by ecart desc, created_at;

-- ------------------------------------------------------------
-- ÉTAPE 1 bis — LE MÊME CONTRÔLE SUR LE PLAN PRO
-- ------------------------------------------------------------
-- Le Pro se paie 5 000 F par boutique, plafonné à 4 boutiques. Un montant
-- qui ne correspond pas au nombre de boutiques facturées est soit une
-- remise que tu as accordée, soit une erreur du même genre.
--
-- Celle-ci est INFORMATIVE. L'étape 2 ne touche PAS au Pro : une remise
-- consentie à un commerçant ne doit pas être écrasée par un script.

select proprietaire_id,
       nom,
       coalesce(boutiques_facturees, 1)                        as boutiques,
       coalesce(montant, 0)                                    as montant_enregistre,
       least(coalesce(boutiques_facturees, 1), 4) * 5000       as montant_theorique
from abonnements
where plan = 'pro'
  and coalesce(montant, 0) <> least(coalesce(boutiques_facturees, 1), 4) * 5000
order by nom;

-- ------------------------------------------------------------
-- ÉTAPE 2 — CORRIGER
-- ------------------------------------------------------------
-- À lancer seulement après avoir lu l'étape 1 et accepté chaque ligne.
--
-- `returning` n'est pas décoratif : il te renvoie la liste de ce qui a
-- vraiment changé. Un `update` muet ne dit pas s'il a touché 2 lignes ou
-- 11, et c'est précisément ce qu'on veut savoir ici.
--
-- Pour épargner une ligne que tu veux garder telle quelle, ajoute :
--   and proprietaire_id <> 'colle-ici-son-identifiant'

update abonnements
set montant = 25000
where plan = 'entreprise'
  and coalesce(montant, 0) <> 25000
returning proprietaire_id, nom, montant;

-- ------------------------------------------------------------
-- VÉRIFIER
-- ------------------------------------------------------------
-- Doit renvoyer 0. S'il reste quelque chose, l'étape 2 n'a pas tout pris.

select count(*) as restent_a_corriger
from abonnements
where plan = 'entreprise'
  and coalesce(montant, 0) <> 25000;
