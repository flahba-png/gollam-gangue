// ════════════════════════════════════════════════════════════════════
// L'EXPORT DU STOCK EN EXCEL — 23 décembre 2026
// ════════════════════════════════════════════════════════════════════
//
// Le patron : « Dans les stocks, on doit pouvoir exporter l'information
// du stock comme un fichier Excel. »
//
// ──────────────────────────────────────────────────────────────────
// LE POINT LE PLUS IMPORTANT DE CE FICHIER : LE PRIX D'ACHAT.
// ──────────────────────────────────────────────────────────────────
//
// Toute la permission `prix_achat_voir` consiste à CACHER le prix
// d'achat et le bénéfice à l'écran. Un export qui les met dans un
// fichier rend ce travail inutile en un clic : le vendeur n'a plus
// besoin de les voir, il les emporte.
//
// Et c'est pire qu'un écran : un fichier se copie, s'envoie sur
// WhatsApp, et ne laisse aucune trace dans le journal. C'est la fuite la
// plus propre qu'on puisse offrir à quelqu'un qui veut ouvrir la
// boutique d'en face avec les tarifs de son patron.
//
// D'OÙ `voirPrixAchat`, OBLIGATOIRE ET FAUX PAR DÉFAUT. Oublier de le
// passer n'expose rien. C'est l'inverse du réflexe habituel, et c'est
// voulu : un oubli doit retirer de l'information, jamais en ajouter.
//
// ──────────────────────────────────────────────────────────────────
// DES NOMBRES, PAS DU TEXTE.
// ──────────────────────────────────────────────────────────────────
//
// `fmt()` rend « 12 500 F » — joli à l'écran, inutilisable dans Excel :
// la somme d'une colonne de texte vaut zéro. Or le commerçant exporte
// PRÉCISÉMENT pour additionner, trier et filtrer. Les montants partent
// donc en nombres bruts ; c'est Excel qui met la forme.
//
// LE COÛT RÉEL N'EST PAS LE PRIX D'ACHAT. C'est `prix_achat +
// frais_unitaire` : le transport compte. Même règle que prixPlancher.js,
// qui bloque les ventes à perte — un export qui donnerait un autre coût
// contredirait le blocage, et le commerçant croirait à un bug.

import * as XLSX from "xlsx";
import { today } from "./theme";

/* LE COÛT VRAI D'UN ARTICLE. Une seule définition, reprise de
   prixPlancher.js : deux copies finiraient par diverger, et c'est le
   chiffre sur lequel repose le blocage des ventes à perte. */
export const coutReel = (p) => (parseInt(p?.prix_achat) || 0) + (parseInt(p?.frais_unitaire) || 0);

/* LES COLONNES.

   L'ordre est celui dans lequel on lit une fiche au comptoir : ce que
   c'est, où ça va, combien il y en a, combien ça coûte. */
export const colonnesExport = ({ voirPrixAchat = false } = {}) => {
  const base = [
    ["Article", p => p?.nom || ""],
    ["Catégorie", p => p?.categorie || ""],
    ["Marque", p => p?.marque || ""],
    ["Référence", p => p?.reference || ""],
    ["Code-barres", p => p?.code_barre || ""],
    ["Compatibilité", p => p?.compatibilite || ""],
    ["Stock", p => parseInt(p?.stock) || 0],
    ["Qté par carton", p => parseInt(p?.unites_par_carton) || 1],
    /* `?? 2` et non `|| 2` : un seuil à 0 est un choix légitime
       (« ne m'alerte jamais »), que `||` écraserait. Même règle qu'à
       l'import. */
    ["Seuil d'alerte", p => (p?.seuil_alerte ?? 2)],
    ["Prix de vente", p => parseInt(p?.prix_vente) || 0],
  ];

  /* LES TROIS COLONNES SENSIBLES, ENSEMBLE ET SOUS LE MÊME GARDE. Les
     séparer, c'est garantir qu'un jour on en rajoutera une quatrième à
     côté du mauvais `if`. */
  const sensibles = [
    ["Prix d'achat", p => parseInt(p?.prix_achat) || 0],
    ["Frais unitaires", p => parseInt(p?.frais_unitaire) || 0],
    ["Coût réel", p => coutReel(p)],
    ["Marge unitaire", p => (parseInt(p?.prix_vente) || 0) - coutReel(p)],
    ["Valeur du stock", p => (parseInt(p?.stock) || 0) * coutReel(p)],
  ];

  return voirPrixAchat ? [...base, ...sensibles] : base;
};

/* LES LIGNES, prêtes pour la feuille. */
export const lignesExport = (produits = [], options = {}) => {
  const cols = colonnesExport(options);
  return (produits || []).map(p => {
    const ligne = {};
    cols.forEach(([titre, lire]) => { ligne[titre] = lire(p); });
    return ligne;
  });
};

/* LE NOM DU FICHIER.

   On nettoie le nom de la boutique : un « / » ou un « : » dedans et le
   téléchargement échoue sans message sur certains navigateurs. La date
   est dans le nom parce qu'un export de stock n'a de sens qu'à une date
   — sans elle, le commerçant se retrouve avec trois « stock.xlsx » dans
   ses téléchargements et ne sait plus lequel est à jour. */
export const nomFichierExport = (boutique) => {
  const nom = (boutique?.nom || "stock").replace(/[\\/:*?"<>|]/g, "-").trim() || "stock";
  const d = today().replace(/\//g, "-");
  return `Stock ${nom} ${d}.xlsx`;
};

/* L'EXPORT LUI-MÊME.

   Rend le nombre de lignes écrites, pour que l'écran puisse le dire :
   « 3 719 articles exportés » est une confirmation, « ✅ Exporté » n'en
   est pas une — le commerçant ne saurait pas si le fichier est complet.
   C'est la même leçon que la sauvegarde, où une pagination oubliée
   aurait annoncé « complète » avec 1 000 lignes sur 3 719. */
export const exporterStockExcel = (produits = [], { boutique = null, voirPrixAchat = false } = {}) => {
  const lignes = lignesExport(produits, { voirPrixAchat });
  const entetes = colonnesExport({ voirPrixAchat }).map(([titre]) => titre);

  /* On passe les en-têtes explicitement : sans elles, une feuille vide
     sortirait SANS AUCUNE colonne, et le commerçant croirait son stock
     vide alors que c'est son filtre qui l'est. */
  const feuille = XLSX.utils.json_to_sheet(lignes, { header: entetes });

  /* Des largeurs lisibles. Un export où tout est en « ##### » oblige à
     élargir quinze colonnes à la main avant de pouvoir lire quoi que ce
     soit. */
  feuille["!cols"] = entetes.map(t => ({ wch: Math.max(10, Math.min(28, t.length + 6)) }));

  const classeur = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(classeur, feuille, "Stock");
  XLSX.writeFile(classeur, nomFichierExport(boutique));

  return lignes.length;
};
