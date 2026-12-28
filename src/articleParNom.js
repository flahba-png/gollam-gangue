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

export const trouverArticleParNom = async (boutiqueId, nom, colonnes = "*") => {
  const recherche = String(nom || "").trim();
  if (!boutiqueId || !recherche) {
    return { produit: null, plusieurs: false, erreur: null };
  }
  const { data, error } = await supabase.from("produits")
    .select(colonnes)
    .eq("boutique_id", boutiqueId)
    .ilike("nom", echapperLike(recherche))
    .limit(2);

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
  if (r.plusieurs) return `« ${nom} » : deux articles portent ce nom, corrige le catalogue`;
  return `« ${nom} » : article absent du catalogue`;
};
