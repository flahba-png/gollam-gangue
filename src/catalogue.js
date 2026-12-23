/* LE CATALOGUE D'ARTICLES, PARTAGÉ PAR LES DEUX ÉCRANS QUI LE MONTRENT.

   Le petit menu sous le champ de recherche (ProduitSelect) et le grand
   écran de choix (CatalogueArticles) doivent trouver EXACTEMENT les mêmes
   articles pour la même recherche. Si chacun gardait sa copie du tri et du
   filtre, ils dériveraient au premier changement, et le commerçant verrait
   deux résultats différents pour le même mot — sans jamais comprendre
   pourquoi.

   D'où ce fichier : une seule vérité, utilisée des deux côtés. */

/* Plusieurs lignes de stock peuvent porter le même nom (deux arrivages, deux
   fournisseurs). Le commerçant, lui, ne voit qu'un article : on les
   rassemble et on additionne leur stock. */
export const grouperProduits = (produits = []) => {
  const map = new Map();
  (produits || []).forEach(p => {
    const cle = (p.nom || "").trim().toLowerCase();
    if (!cle) return;
    if (map.has(cle)) {
      const g = map.get(cle);
      g.stockTotal += p.stock || 0;
      g.ids.push(p.id);
    } else {
      map.set(cle, { ...p, stockTotal: p.stock || 0, ids: [p.id] });
    }
  });
  return [...map.values()].sort((a, b) => (a.nom || "").localeCompare(b.nom || ""));
};

/* LES ACCENTS NE DOIVENT PAS BLOQUER LA RECHERCHE.

   Taper « chaine » ne trouvait pas « Chaîne de transmission » : la
   comparaison se faisait lettre à lettre, et l'accent suffisait à tout
   bloquer. En français et sur un clavier de téléphone, c'est fatal — « cle »
   ne trouvait pas « Clé », « demarreur » ne trouvait pas « Démarreur ».

   On compare donc des textes débarrassés de leurs accents, des DEUX côtés :
   ce qui est tapé et ce qui est enregistré. Un commerçant qui a saisi ses
   articles sans accents reste trouvable par quelqu'un qui en met, et
   l'inverse aussi. */
const sansAccents = (t) => (t || "")
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLowerCase();

/* La recherche porte sur le nom, mais aussi sur la référence constructeur et
   la compatibilité : dans la pièce détachée, le client arrive souvent avec
   une référence ou un modèle de moto, pas avec un nom d'article. */
export const filtrerGroupes = (groupes = [], q = "", nomsVocaux = [], limite = 30) => {
  const s = sansAccents((q || "").trim());

  /* LA DERNIÈRE ACTION COMMANDE, dans les deux sens : taper efface ce qui a
     été dit, parler efface ce qui a été tapé. Les deux filtres ne sont donc
     jamais actifs ensemble, et le patron n'a jamais à deviner lequel des
     deux s'applique. */
  if (nomsVocaux && nomsVocaux.length) {
    const rang = new Map(nomsVocaux.map((n, i) => [n.toLowerCase(), i]));
    return groupes
      .filter(g => rang.has((g.nom || "").toLowerCase()))
      .sort((x, y) => rang.get((x.nom || "").toLowerCase()) - rang.get((y.nom || "").toLowerCase()))
      .slice(0, limite);
  }

  if (!s) return groupes.slice(0, limite);
  return groupes.filter(g =>
    sansAccents(g.nom).includes(s) ||
    sansAccents(g.reference_oem).includes(s) ||
    sansAccents(g.compatibilite).includes(s)
  ).slice(0, limite);
};

/* LES FAMILLES D'ARTICLES, DÉDUITES DE CE QUI EST DÉJÀ ENREGISTRÉ.

   Elles viennent du champ « catégorie » que l'écran Stock propose déjà :
   aucune nouvelle saisie n'est demandée au commerçant. Celui qui ne l'a
   jamais rempli obtient une liste vide — et la rangée de familles ne
   s'affiche alors pas du tout, plutôt qu'une barre morte.

   Le nombre d'articles est donné avec chaque famille : on sait ce qu'on
   va trouver avant de toucher. */
export const famillesDe = (groupes = []) => {
  const map = new Map();
  (groupes || []).forEach(g => {
    const f = (g.categorie || "").trim();
    if (!f) return;
    map.set(f, (map.get(f) || 0) + 1);
  });
  return [...map.entries()]
    .map(([nom, nb]) => ({ nom, nb }))
    .sort((a, b) => a.nom.localeCompare(b.nom));
};

/* LES MARQUES — 23 déc. 2026.

   Demandé par le patron : « lors des ventes, en choisissant les
   articles, on doit pouvoir filtrer par marque ».

   Dans une boutique de pièces, le client ne dit pas « un patin de
   frein » : il dit « un patin pour CD110 ». La marque est souvent la
   PREMIÈRE chose qu'il donne, avant même la pièce. Filtrer par
   catégorie seule obligeait à parcourir toutes les marques mélangées.

   MARQUE ET CATÉGORIE SE CUMULENT, elles ne se remplacent pas : on veut
   « les patins de CD110 », pas « les patins » ou « tout le CD110 ». */
export const marquesDe = (groupes = []) => {
  const map = new Map();
  (groupes || []).forEach(g => {
    const m = (g.marque || "").trim();
    if (!m) return;
    map.set(m, (map.get(m) || 0) + 1);
  });
  return [...map.entries()]
    .map(([nom, nb]) => ({ nom, nb }))
    .sort((a, b) => a.nom.localeCompare(b.nom));
};

/* Garder une seule marque. Chaîne vide = toutes. */
export const garderMarque = (groupes = [], marque = "") =>
  !marque ? groupes
          : (groupes || []).filter(g => (g.marque || "").trim() === marque);

/* Garder une seule famille. Une chaîne vide veut dire « toutes », qui
   reste le comportement par défaut. */
export const garderFamille = (groupes = [], famille = "") =>
  !famille ? groupes
           : (groupes || []).filter(g => (g.categorie || "").trim() === famille);

/* Un groupe rassemble plusieurs lignes de stock : la vignette est celle du
   premier de ses articles qui en a une. */
export const vignetteDeGroupe = (g, vignettes = {}) => {
  for (const id of (g?.ids || [g?.id])) if (vignettes[id]) return vignettes[id];
  return "";
};
