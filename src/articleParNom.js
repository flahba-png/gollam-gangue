import { supabase } from "./supabase";
import { echapperLike } from "./like";

/* RETROUVER UN ARTICLE PAR SON NOM — SANS JAMAIS MENTIR.
   28 décembre 2026.

   LE DÉFAUT. Dix-huit endroits faisaient :

       const { data: p } = await supabase.from("produits")
         .select(...).eq("boutique_id", uid)
         .ilike("nom", echapperLike(nom)).maybeSingle();
       if (p) { ...corrige le stock... }

   Deux pièges dans ces trois lignes.

   1. `maybeSingle()` ÉCHOUE quand DEUX lignes correspondent. Et comme
      seul `data` est récupéré, l'erreur part à la poubelle : `p` vaut
      null, et la correction de stock est simplement SAUTÉE. Sans un mot.

   2. Rien n'empêche ces doublons d'exister. Il n'y a aucune contrainte
      d'unicité sur produits(boutique_id, nom), et les réceptions de
      transfert, de bon de commande et de livraison fournisseur insèrent
      un article sans dédoublonner — en partant justement de la branche
      « article inconnu » que ce même bug déclenche. Le défaut se nourrit
      lui-même.

   CE QUE ÇA DONNAIT EN BOUTIQUE. Un client rend un article dont le nom
   existe en double au catalogue : le stock ne revient JAMAIS, et
   l'écran affiche « ✅ retour enregistré ». Idem pour une vente annulée,
   un retour annulé, un ajustement. Le compteur de pannes (`stockRates`)
   ne ramassait que les échecs d'ÉCRITURE, jamais ceux de LECTURE.

   LA RÈGLE ICI. On ne devine pas lequel des deux articles doit recevoir
   le stock — ce serait choisir au hasard quelle marchandise existe. On
   RAPPORTE, et l'appelant doit prévenir le commerçant.

   `.limit(2)` plutôt que `maybeSingle()` : deux lignes suffisent à
   savoir qu'il y a ambiguïté, sans rapporter 400 articles ni faire
   échouer la requête. */

/* L'IDENTIFIANT D'ABORD, LE NOM SEULEMENT S'IL LE FAUT.
   28 décembre 2026, après une remarque du patron : « il y a des articles
   qui peuvent porter le même nom mais de marque différente. »

   C'est vrai, c'est légitime, et ça condamnait la règle écrite plus haut :
   deux « PATIN » de marques différentes sont DEUX articles, pas une erreur
   de catalogue. Refuser la vente serait aussi faux que l'accepter au
   hasard.

   Or l'information manquante était déjà là. La saisie transmet
   `produitId` pour chaque ligne du panier, et chaque ligne de facture
   l'enregistre. Le code le jetait pour rechercher le nom — on tenait la
   clé et on cherchait par la serrure.

   Avec l'identifiant il n'y a plus d'ambiguïté du tout : deux marques se
   distinguent, et un article RENOMMÉ depuis la vente se retrouve quand
   même, ce qu'aucune recherche par nom ne sait faire.

   Le nom reste le dernier recours — pour les lignes anciennes écrites
   avant que `produitId` existe, et pour les transferts, qui ne gardent
   que `produit_nom`. Là, et là seulement, l'ambiguïté se rapporte. */
export const trouverArticle = async ({ boutiqueId, id, nom, marque, colonnes = "*" }) => {
  if (id) {
    const { data, error } = await supabase.from("produits")
      .select(colonnes).eq("id", id).limit(1);
    if (error) return { produit: null, plusieurs: false, erreur: error.message };
    const p = (data || [])[0];
    // L'article a pu être supprimé du catalogue depuis la vente : on
    // retombe alors sur le nom, au lieu de déclarer forfait.
    if (p) return { produit: p, plusieurs: false, erreur: null };
  }
  return await trouverArticleParNom(boutiqueId, nom, colonnes, marque);
};

export const trouverArticleParNom = async (boutiqueId, nom, colonnes = "*", marque = null) => {
  const recherche = String(nom || "").trim();
  if (!boutiqueId || !recherche) {
    return { produit: null, plusieurs: false, erreur: null };
  }
  let q = supabase.from("produits")
    .select(colonnes)
    .eq("boutique_id", boutiqueId)
    .ilike("nom", echapperLike(recherche));
  /* LA MARQUE DÉPARTAGE DEUX HOMONYMES. Un « PATIN » SONLINK et un
     « PATIN » HAOJUE sont deux articles : quand l'appelant sait de
     laquelle il parle, on ne lui rend pas une ambiguïté. */
  const m = String(marque || "").trim();
  if (m) q = q.ilike("marque", echapperLike(m));
  const { data, error } = await q.limit(2);

  if (error) return { produit: null, plusieurs: false, erreur: error.message };

  const liste = data || [];
  if (liste.length === 0) return { produit: null, plusieurs: false, erreur: null };
  if (liste.length > 1) return { produit: null, plusieurs: true, erreur: null };
  return { produit: liste[0], plusieurs: false, erreur: null };
};

/* Pourquoi la recherche n'a rien donné, en français de commerçant.
   Retourne null quand l'article a été trouvé : il n'y a rien à dire. */
export const raisonIntrouvable = (r, nom) => {
  if (!r || r.produit) return null;
  if (r.erreur) return `« ${nom} » : le catalogue n'a pas répondu (${r.erreur})`;
  if (r.plusieurs) return `« ${nom} » : deux articles portent ce nom (marques différentes ?), précise lequel dans le catalogue`;
  return `« ${nom} » : article absent du catalogue`;
};
