/* ══════════════════════════════════════════════════════════════════
   MODIFIER UNE VENTE DÉJÀ ENREGISTRÉE — 27 décembre 2026.

   Demandé par le patron après une soirée entière passée à remonter à
   la main une dette qu'un retour avait effacée :
   « On doit avoir un bouton de modification des ventes. »

   Jusqu'ici, corriger une vente n'offrait que deux outils, tous deux
   brutaux : la SUPPRIMER, ou en RETOURNER des articles. Pour ajouter
   une pièce oubliée, il n'y avait rien. Les vendeurs se rabattaient
   donc sur le retour, qui n'est pas fait pour ça.

   CE FICHIER NE PARLE À PERSONNE. Pas de Supabase, pas de React : il
   ne fait que du calcul, et c'est voulu. Tout ce qui décide du stock
   et de l'argent d'un commerçant doit pouvoir se vérifier par des
   tests, sans base ni écran.

   LE PRINCIPE : on ne réécrit pas, on calcule un ÉCART. L'ancien
   panier et le nouveau sont comparés ligne à ligne ; seule la
   différence touche le stock et la dette. Un article qu'on n'a pas
   touché ne bouge pas, même d'un aller-retour.
   ══════════════════════════════════════════════════════════════════ */

/* Deux lignes désignent le même article si elles portent le même
   identifiant produit. À défaut — les ventes d'avant le 22 déc. 2026
   n'ont que le nom — on compare les noms sans casse ni espaces en
   trop. Un nom reste moins sûr qu'un identifiant : c'est un repli,
   pas la règle. */
export const normNom = (s) => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");
export const cleLigne = (l) => (l?.produitId ? `id:${l.produitId}` : `nom:${normNom(l?.nom)}`);

const qteDe = (l) => Math.max(0, parseInt(l?.qte, 10) || 0);
const puDe = (l) => Math.max(0, Number(l?.pu) || 0);

/* ─────────────────────────────────────────────────────────────────
   CE QUE LE STOCK DOIT FAIRE.

   Rend une liste d'écarts. `sortir` positif = il faut RETIRER du
   stock (le client emporte plus qu'avant). Négatif = il faut RENDRE
   (le client rapporte, ou la ligne a été retirée de la vente).

   Les articles présents des deux côtés avec la même quantité
   n'apparaissent pas : il n'y a rien à faire, et toucher au stock
   pour rien, c'est se donner une occasion de se tromper.
   ───────────────────────────────────────────────────────────────── */
export const deltaStock = (anciennes = [], nouvelles = []) => {
  const par = new Map();
  const noter = (l, signe) => {
    const cle = cleLigne(l);
    if (!par.has(cle)) par.set(cle, { cle, produitId: l?.produitId || null, nom: l?.nom || "", sortir: 0 });
    const e = par.get(cle);
    if (!e.produitId && l?.produitId) e.produitId = l.produitId;
    if (!e.nom && l?.nom) e.nom = l.nom;
    e.sortir += signe * qteDe(l);
  };
  (nouvelles || []).forEach(l => noter(l, 1));   // ce qui part aujourd'hui
  (anciennes || []).forEach(l => noter(l, -1));  // ce qui était déjà parti
  return [...par.values()].filter(e => e.sortir !== 0);
};

/* ─────────────────────────────────────────────────────────────────
   LES TOTAUX, RECALCULÉS EXACTEMENT COMME À LA VENTE.

   Mêmes bornes que `ecrireOperation` : la remise ne peut être ni
   négative (elle augmenterait le total) ni supérieure au brut, et
   l'avance ne peut dépasser le total (elle donnerait une dette
   négative, qui se soustrait de ce que doivent les autres clients
   partout où les restes sont additionnés).

   `couts` associe la clé d'une ligne à son coût unitaire réel
   (prix d'achat + frais). Un article dont on ignore le coût compte
   pour zéro : la marge annoncée est alors trop belle, mais jamais
   inventée en sens inverse.
   ───────────────────────────────────────────────────────────────── */
export const recalculer = ({ lignes = [], remise = 0, avance = 0, couts = {} } = {}) => {
  const propres = (lignes || []).filter(l => qteDe(l) > 0);
  const totalBrut = propres.reduce((s, l) => s + puDe(l) * qteDe(l), 0);
  const gainBrut = propres.reduce((s, l) => {
    const cout = Number(couts[cleLigne(l)]) || 0;
    return s + (puDe(l) - cout) * qteDe(l);
  }, 0);
  const remiseBornee = Math.min(Math.max(0, Number(remise) || 0), totalBrut);
  const total = totalBrut - remiseBornee;
  const gain = gainBrut - remiseBornee;
  const avanceBornee = Math.min(Math.max(0, parseInt(avance, 10) || 0), total);
  return {
    lignes: propres,
    totalBrut,
    remise: remiseBornee,
    total,
    gain,
    avance: avanceBornee,
    reste: total - avanceBornee,
    resume: propres.map(l => `${qteDe(l)}x ${l.nom}`).join(", "),
    nbArticles: propres.length,
  };
};

/* ─────────────────────────────────────────────────────────────────
   CE QUI EMPÊCHE D'ENREGISTRER.

   Rend la liste des raisons de refuser, en toutes lettres. Vide =
   la modification peut passer.

   `stockDispo` donne, par clé de ligne, ce qui est AUJOURD'HUI sur
   l'étagère. On n'y ajoute pas ce que la vente avait déjà sorti :
   `deltaStock` ne réclame que le supplément.

   `dejaVerse` est ce que le client a déjà payé sur cette vente. Une
   vente ne peut pas rétrécir en dessous : sinon le carnet devrait de
   l'argent au client, ce que Gollam ne sait pas représenter.
   ───────────────────────────────────────────────────────────────── */
export const verifierModif = ({ ecarts = [], stockDispo = {}, total = 0, dejaVerse = 0 } = {}) => {
  const refus = [];
  for (const e of ecarts) {
    if (e.sortir <= 0) continue;
    const dispo = Number(stockDispo[e.cle]);
    if (!Number.isFinite(dispo)) { refus.push(`${e.nom} : introuvable dans le stock.`); continue; }
    if (dispo < e.sortir) refus.push(`${e.nom} : il en faut ${e.sortir} de plus, il n'en reste que ${dispo}.`);
  }
  if ((Number(dejaVerse) || 0) > (Number(total) || 0)) {
    refus.push(`Le client a déjà versé plus que le nouveau total. Rends-lui la différence à la main avant de réduire la vente.`);
  }
  return refus;
};

/* ─────────────────────────────────────────────────────────────────
   CE QUI A CHANGÉ, ÉCRIT POUR ÊTRE LU.

   Sert deux fois : à l'écran avant de valider — on ne demande pas à
   quelqu'un de confirmer ce qu'il ne voit pas — et dans le journal
   d'audit après coup.
   ───────────────────────────────────────────────────────────────── */
export const resumeModif = (avant = {}, apres = {}) => {
  const lignes = [];
  for (const e of deltaStock(avant.lignes || [], apres.lignes || [])) {
    lignes.push(e.sortir > 0 ? `+${e.sortir} ${e.nom}` : `−${-e.sortir} ${e.nom}`);
  }
  if ((avant.total || 0) !== (apres.total || 0)) lignes.push(`total : ${avant.total || 0} → ${apres.total || 0}`);
  if ((avant.remise || 0) !== (apres.remise || 0)) lignes.push(`remise : ${avant.remise || 0} → ${apres.remise || 0}`);
  if (normNom(avant.client) !== normNom(apres.client)) lignes.push(`client : ${avant.client || "—"} → ${apres.client || "—"}`);
  if ((avant.mode_paiement || "") !== (apres.mode_paiement || "")) lignes.push(`paiement : ${avant.mode_paiement || "—"} → ${apres.mode_paiement || "—"}`);
  if ((avant.date_iso || "") !== (apres.date_iso || "")) lignes.push(`date : ${avant.date_iso || "—"} → ${apres.date_iso || "—"}`);
  if ((avant.credit || false) !== (apres.credit || false)) lignes.push(apres.credit ? "passe à CRÉDIT" : "passe à COMPTANT");
  return lignes;
};
