/* ===== CE QU'UN CLASSEUR EXCEL CONTIENT VRAIMENT =====

   Signalé le 14 décembre 2026 par l'employé d'un commerçant : après un
   import depuis Excel, une partie de ses articles n'apparaissait nulle
   part. Reproduit, mesuré : sur un classeur de 5 produits répartis en
   trois feuilles (une par marque, comme tout le monde fait),
   l'application en importait 2 et annonçait « ✅ Import terminé » sans
   un mot sur les 3 autres.

   Deux hypothèses fausses étaient codées en dur :

   1. « Le classeur n'a qu'une feuille. » `wb.SheetNames[0]` et rien
      d'autre. Or un commerçant range par marque, par fournisseur ou par
      mois. Les feuilles 2 et suivantes n'étaient pas refusées : elles
      étaient ignorées, ce qui est pire, parce que le compte affiché
      avait l'air juste.

   2. « Les titres de colonnes sont en ligne 1. » Beaucoup de fichiers
      commencent par un titre (« INVENTAIRE GANGUE SERVICES »), parfois
      suivi d'une ligne vide. L'application prenait ce titre pour la
      ligne des en-têtes : les menus d'association ne proposaient alors
      qu'une seule colonne portant le nom de la boutique, et le vrai
      en-tête devenait le premier produit importé.

   Ces deux fonctions ne touchent pas à la base et ne dépendent pas de
   React : elles se testent sur de vraies données. */

// La ligne des titres est la première qui porte au moins DEUX cellules
// remplies. Un titre de document occupe une seule cellule ; un en-tête
// en a forcément plusieurs (au minimum le nom et un prix). On ne
// cherche pas au-delà de la 20ᵉ ligne : plus bas, ce n'est plus un
// en-tête mal placé, c'est un fichier qu'on ne sait pas lire.
export const trouverEntete = (rows) => {
  const fin = Math.min(rows.length, 20);
  for (let i = 0; i < fin; i += 1) {
    const remplies = (rows[i] || []).filter(c => String(c ?? "").trim() !== "").length;
    if (remplies >= 2) return i;
  }
  return 0;
};

// Sépare une feuille en { entetes, lignes }. `ligneEntete` est renvoyé
// pour pouvoir le dire à l'écran : si on a sauté trois lignes, le
// commerçant doit pouvoir vérifier que c'était bien du décor.
export const decouper = (rows) => {
  const i = trouverEntete(rows);
  const entetes = (rows[i] || []).map(h => String(h ?? "").trim());
  const lignes = rows.slice(i + 1).filter(r => r.some(c => String(c ?? "").trim() !== ""));
  return { entetes, lignes, ligneEntete: i };
};

// Les feuilles ont-elles exactement les mêmes colonnes ? On ne propose
// « toutes les feuilles » QUE dans ce cas. Fusionner des feuilles aux
// colonnes différentes produirait des prix dans la colonne du stock :
// un dégât silencieux de plus, exactement ce qu'on répare ici.
export const memesColonnes = (feuilles) => {
  if (feuilles.length < 2) return false;
  const ref = feuilles[0].entetes.map(h => h.toLowerCase()).join("|");
  if (!ref.replace(/\|/g, "")) return false;
  return feuilles.every(f => f.entetes.map(h => h.toLowerCase()).join("|") === ref);
};
