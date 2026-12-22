# Déploiement du 22 décembre 2026

Tout est prêt et poussé. **Rien n'est en ligne.** Tes commerçants
travaillent toujours sur la version de dimanche. Tu déploies quand tu veux.

L'ordre compte : **les migrations d'abord, le déploiement ensuite.**
L'inverse marcherait aussi (chaque écran sait dire « base pas encore à
jour » au lieu de planter), mais tes commerçants verraient des écrans
vides en attendant.

---

## 1. Les deux migrations

Tableau de bord Supabase → ton projet → **SQL Editor** → **New query**.

Colle le contenu de `SUPABASE_MIGRATION_64.sql`, clique **Run**.
Puis pareil avec `SUPABASE_MIGRATION_65.sql`.

Les deux finissent par un tableau de vérification. **Toutes les lignes
doivent afficher 1.** Si une seule affiche 0, arrête-toi et dis-le-moi :
ne déploie pas.

Les deux sont sûres à relancer : si tu les passes deux fois, rien ne
casse et rien n'est écrasé. Aucune donnée existante n'est touchée, et
`boutiques.taux_tva` reste en place.

**64** — les tranches de prix.
**65** — l'ouverture de caisse, les factures fournisseurs, les taxes,
et la colonne `paye` des documents (l'encaissement en plusieurs fois).

---

## 2. Le déploiement

    cd "C:\Users\hp\OneDrive\Desktop\gangue-platform"
    npx wrangler deploy

Colle-moi la sortie. Je vérifie que le bon fichier est bien en ligne
avant qu'on dise que c'est fait.

---

## 3. Ce que tes commerçants verront changer

**Un seul changement visible sur un document existant : la TVA.**

Avant, un article à 10 000 F se facturait **11 800 F** sur un bon de
vente : la taxe s'ajoutait par-dessus le prix. Mais ta comptabilité, tes
statistiques et ton rapport mensuel la RETIRAIENT du prix. Les deux
chiffres ne se rejoignaient jamais.

Maintenant, 10 000 F reste **10 000 F**, taxe comprise, extraite pour la
déclaration. C'est la convention de ta compta, et la seule juste pour du
détail : le prix de l'étagère est ce que le client paie.

**Pour revenir en arrière :** `TAXE_DANS_LE_PRIX` dans `src/taxes.js`,
à passer de `true` à `false`. Un seul mot à changer.

Le reste n'enlève rien et ne déplace rien. Ce sont des ajouts.

---

## 3 bis. Trois défauts corrigés le même jour

Ceux-là ne demandent aucune migration. Ils marchent dès le déploiement.

**Un client créé dans « Clients & Messages » existe maintenant partout.**
Avant, l'écran le voyait et le reste de l'application non : tu créais une
fiche, tu allais vendre, ton client n'existait pas. Deux listes vivaient
en parallèle et ne se parlaient pas.

**Vendre au coût ou en dessous ne passe plus en silence.**
Et attention, le défaut était pire que ce qu'on croyait : le vrai coût
d'un article, c'est son prix d'achat PLUS le transport. Un article acheté
10 000 et transporté pour 500 a coûté 10 500. Vendu à 10 200, il était
au-dessus du prix d'achat et perdait quand même 300 F — invisible, même
en vérifiant à la main.

  - Toi, tu vois la perte exacte sur la ligne et le total avant
    d'enregistrer. Tu peux passer : écouler un stock mort à perte, c'est
    parfois la bonne décision, et ce n'est pas à l'application d'en
    décider à ta place.
  - Le vendeur, lui, est arrêté. Il ne voit pas les coûts, il ne peut pas
    juger. Son message ne porte AUCUN chiffre : le montant de la perte
    lui donnerait ton prix d'achat par simple soustraction.

  Ce que ça ne fait pas : un vendeur curieux peut deviner le coût en
  baissant le prix jusqu'à voir l'alerte. Tout plancher révèle le
  plancher. Ça protège contre l'erreur, pas contre quelqu'un qui cherche.

**Les articles ne s'affichent plus trop gros.**
La grille s'adapte à la largeur de l'écran, et la photo est passée de
toute la largeur à une vignette de 52 px à côté du nom. La carte a perdu
les deux tiers de sa hauteur ; le nom, lui, a gagné une ligne. Comme les
trois écrans partagent le même choix d'articles, ça vaut pour la vente,
le bon de vente et le bon de commande.

---

## 4. Les nouveaux écrans

| Où | Quoi |
|---|---|
| Accueil | Les variations (+/− %), le filtre de période, l'état du stock |
| Rapports → Graphiques | 5 graphiques, filtre de période, 2 impressions |
| Stock | Compteurs, « si je vends tout », passé de chaque article |
| Stock → Tranches de prix | Les paliers de gros réutilisables |
| Réglages → Taxes | Les taux nommés |
| Achats → Factures fournisseurs | La pièce entre le bon de commande et la dette |
| Caisse | L'ouverture, comptée le matin |
| Documents | L'encaissement en plusieurs fois |

---

## 5. Si quelque chose tourne mal

Rien n'est perdu : la version précédente est le commit `bdd569e`.

    git revert HEAD
    npx wrangler deploy

Les migrations, elles, n'ont pas besoin d'être annulées : elles ajoutent
des tables et une colonne que l'ancienne version ignore simplement.
