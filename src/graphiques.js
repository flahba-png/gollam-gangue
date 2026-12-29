/* LES CHIFFRES DES GRAPHIQUES.

   Séparés de l'affichage exprès : un calcul se prouve par un test, un
   dessin se regarde. Mélanger les deux rend le calcul intestable.

   Relevé chez un concurrent le 21 déc. 2026 : évolution des ventes en
   barres, palmarès des produits, anneaux de répartition, activité par
   heure, et un filtre jour / semaine / mois / année sur l'ensemble.
   Chez nous il n'y avait que six mois de chiffre d'affaires. */

/* ─────────────────────────────────────────────────────────────────────
   LIRE UNE OPÉRATION

   Deux formats cohabitent dans la base et cohabiteront longtemps :
     - les lignes récentes : { nom, qte, pu, total }
     - les anciennes       : { nom, quantite, prixVente }
   On lit les deux partout. Supprimer la tolérance effacerait le passé. */

const qteDe = (l) => parseInt(l?.qte ?? l?.quantite) || 0;
const puDe  = (l) => parseInt(l?.pu ?? l?.prixVente) || 0;
const totalDe = (l) => parseInt(l?.total) || qteDe(l) * puDe(l);

/* Une vente compte en positif, un retour en négatif. Un retour oublié
   gonfle le chiffre d'affaires : on croit avoir vendu ce qui est revenu. */
const SIGNE = { vente: 1, credit: 1, retour: -1, avoir: -1 };
const estVente = (h) => SIGNE[h?.type] !== undefined;

const montantDe = (h) => (SIGNE[h.type] || 0) * (parseInt(h.montant) || 0);

/* ─────────────────────────────────────────────────────────────────────
   LES PÉRIODES

   `debut` est le premier instant compté, `label` ce qu'on écrit en titre.
   `pas` dit comment découper l'axe du temps à l'intérieur. */

export const PERIODES = {
  jour:    { label: "Aujourd'hui",  jours: 1,   pas: "heure" },
  semaine: { label: "7 derniers jours", jours: 7,   pas: "jour" },
  mois:    { label: "30 derniers jours", jours: 30,  pas: "jour" },
  annee:   { label: "12 derniers mois", jours: 365, pas: "mois" },
};

/* Le début d'une période. Pour « aujourd'hui » on part de MINUIT, pas de
   « il y a 24 heures » : un commerçant qui ouvre à 8 h veut la journée en
   cours, pas les ventes d'hier soir mélangées aux siennes. */
export const debutPeriode = (cle, maintenant = Date.now()) => {
  const d = new Date(maintenant);
  if (cle === "jour") { d.setHours(0, 0, 0, 0); return d.getTime(); }
  const p = PERIODES[cle] || PERIODES.mois;
  d.setHours(0, 0, 0, 0);
  return d.getTime() - (p.jours - 1) * 86400000;
};

const quandDe = (h) => new Date(h.created_at || h.date_iso || h.date || 0).getTime();

export const filtrerPeriode = (historique = [], cle = "mois", maintenant = Date.now()) => {
  const debut = debutPeriode(cle, maintenant);
  return historique.filter(h => estVente(h) && quandDe(h) >= debut);
};

/* ─────────────────────────────────────────────────────────────────────
   1) L'ÉVOLUTION DES VENTES

   Des barres, une par pas de temps. On remplit TOUS les pas, même vides :
   un trou sauté ferait croire à une série continue et cacherait le jour
   où la boutique n'a rien vendu — qui est justement l'information. */

const deuxChiffres = (n) => String(n).padStart(2, "0");

export const evolutionVentes = (historique = [], cle = "mois", maintenant = Date.now()) => {
  const p = PERIODES[cle] || PERIODES.mois;
  const ventes = filtrerPeriode(historique, cle, maintenant);
  const cases = new Map();

  const clePour = (t) => {
    const d = new Date(t);
    if (p.pas === "heure") return `${deuxChiffres(d.getHours())}`;
    if (p.pas === "mois") return `${d.getFullYear()}-${deuxChiffres(d.getMonth() + 1)}`;
    return `${d.getFullYear()}-${deuxChiffres(d.getMonth() + 1)}-${deuxChiffres(d.getDate())}`;
  };

  // D'abord les cases vides, dans l'ordre du temps.
  const now = new Date(maintenant);
  if (p.pas === "heure") {
    for (let h = 0; h <= now.getHours(); h++) cases.set(deuxChiffres(h), { label: `${deuxChiffres(h)}h`, value: 0 });
  } else if (p.pas === "mois") {
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      cases.set(`${d.getFullYear()}-${deuxChiffres(d.getMonth() + 1)}`,
        { label: d.toLocaleDateString("fr-FR", { month: "short" }), value: 0 });
    }
  } else {
    for (let i = p.jours - 1; i >= 0; i--) {
      const d = new Date(maintenant - i * 86400000);
      cases.set(`${d.getFullYear()}-${deuxChiffres(d.getMonth() + 1)}-${deuxChiffres(d.getDate())}`,
        { label: `${deuxChiffres(d.getDate())}/${deuxChiffres(d.getMonth() + 1)}`, value: 0 });
    }
  }

  ventes.forEach(h => {
    const k = clePour(quandDe(h));
    const c = cases.get(k);
    if (c) c.value += montantDe(h);
  });

  return [...cases.values()];
};

/* ─────────────────────────────────────────────────────────────────────
   2) LE PALMARÈS DES ARTICLES

   Deux classements, parce qu'ils ne donnent pas le même gagnant :
   l'article qui PART le plus n'est pas celui qui RAPPORTE le plus. Un
   commerçant qui ne verrait que les quantités remplirait son magasin de
   petits articles qui tournent et ne gagnent rien. */

export const topArticles = (historique = [], cle = "mois", par = "ca", n = 10, maintenant = Date.now()) => {
  const map = new Map();
  filtrerPeriode(historique, cle, maintenant).forEach(h => {
    const signe = SIGNE[h.type] || 0;
    const lignes = h.details_facture?.lignes;
    if (!Array.isArray(lignes)) return;
    lignes.forEach(l => {
      const nom = String(l.nom || "").trim();
      if (!nom) return;
      const k = nom.toLowerCase();
      if (!map.has(k)) map.set(k, { nom, unites: 0, ca: 0 });
      const e = map.get(k);
      e.unites += signe * qteDe(l);
      e.ca += signe * totalDe(l);
    });
  });
  return [...map.values()]
    .filter(e => e.ca > 0 || e.unites > 0)
    .sort((a, b) => (par === "unites" ? b.unites - a.unites : b.ca - a.ca))
    .slice(0, n);
};

/* ─────────────────────────────────────────────────────────────────────
   3) LES ANNEAUX

   Une part n'a de sens qu'avec son pourcentage : « 340 000 » ne dit pas
   si c'est beaucoup. On renvoie donc toujours les deux.

   LE RESTE EST REGROUPÉ. Au-delà de six parts, un anneau devient
   illisible sur un téléphone : les petites deviennent des traits qu'on ne
   peut ni voir ni toucher. On garde les cinq premières et on nomme la
   sixième « Autres » — en gardant son détail, pour qui veut le lire. */

export const MAX_PARTS = 5;

export const enParts = (entrees = [], max = MAX_PARTS) => {
  const positives = entrees.filter(e => (e.valeur || 0) > 0)
    .sort((a, b) => b.valeur - a.valeur);
  const total = positives.reduce((s, e) => s + e.valeur, 0);
  if (total <= 0) return { parts: [], total: 0 };

  const gardees = positives.slice(0, max);
  const reste = positives.slice(max);
  const parts = gardees.map(e => ({ ...e, pct: Math.round((e.valeur / total) * 1000) / 10 }));
  if (reste.length > 0) {
    const somme = reste.reduce((s, e) => s + e.valeur, 0);
    parts.push({ nom: "Autres", valeur: somme, pct: Math.round((somme / total) * 1000) / 10,
      detail: reste.map(e => e.nom) });
  }
  return { parts, total };
};

/* Répartition de la VALEUR du stock par catégorie. On pèse par la valeur,
   pas par le nombre d'articles : 300 vis et un moteur, ce n'est pas la
   même immobilisation d'argent, et c'est l'argent qui intéresse. */
export const stockParCategorie = (produits = []) => {
  const map = new Map();
  produits.forEach(p => {
    const q = p.stock || 0;
    if (q <= 0) return;
    const cat = String(p.categorie || "").trim() || "Sans catégorie";
    map.set(cat, (map.get(cat) || 0) + (p.prix_vente || 0) * q);
  });
  return enParts([...map.entries()].map(([nom, valeur]) => ({ nom, valeur })));
};

/* Répartition des modes de règlement. `paiements` existe quand la vente a
   été réglée en plusieurs fois ; sinon c'est `mode_paiement`. Ignorer les
   paiements mixtes ferait disparaître l'orange money d'un panier payé
   moitié-moitié. */
export const parModeReglement = (historique = [], cle = "mois", maintenant = Date.now()) => {
  const map = new Map();
  const ajouter = (mode, montant) => {
    const m = String(mode || "especes").trim() || "especes";
    map.set(m, (map.get(m) || 0) + montant);
  };
  filtrerPeriode(historique, cle, maintenant).forEach(h => {
    if ((SIGNE[h.type] || 0) <= 0) return;
    const pm = h.paiements;
    if (pm && typeof pm === "object" && Object.keys(pm).length) {
      Object.entries(pm).forEach(([mode, m]) => ajouter(mode, parseInt(m) || 0));
      return;
    }
    ajouter(h.mode_paiement, parseInt(h.montant) || 0);
  });
  return enParts([...map.entries()].map(([nom, valeur]) => ({ nom, valeur })), 6);
};

/* ─────────────────────────────────────────────────────────────────────
   4) L'ACTIVITÉ PAR HEURE

   À quelle heure la boutique travaille. Ça décide d'une chose concrète :
   quand mettre le deuxième vendeur, et quand fermer. On couvre les 24
   heures — une case vide à 15 h est une information, pas un trou. */

export const activiteParHeure = (historique = [], cle = "mois", maintenant = Date.now()) => {
  const heures = Array.from({ length: 24 }, (_, h) => ({ label: `${deuxChiffres(h)}h`, value: 0, ventes: 0 }));
  filtrerPeriode(historique, cle, maintenant).forEach(h => {
    if ((SIGNE[h.type] || 0) <= 0) return;
    const t = quandDe(h);
    if (!t) return;
    const i = new Date(t).getHours();
    heures[i].value += parseInt(h.montant) || 0;
    heures[i].ventes += 1;
  });
  return heures;
};

/* Le total d'une période, pour le titre : un graphique sans son total
   oblige à additionner les barres à l'œil. */
export const totalPeriode = (historique = [], cle = "mois", maintenant = Date.now()) => {
  const v = filtrerPeriode(historique, cle, maintenant);
  return {
    ca: v.reduce((s, h) => s + montantDe(h), 0),
    ventes: v.filter(h => (SIGNE[h.type] || 0) > 0).length,
    retours: v.filter(h => (SIGNE[h.type] || 0) < 0).length,
  };
};

/* ═══════════════════════════════════════════════════════════════════════
   LA COMPARAISON AVEC LA PÉRIODE PRÉCÉDENTE — 22 déc. 2026

   Relevé sur le tableau de bord d'un concurrent : chaque chiffre porte sa
   variation. « 134,9M F  −16,98 % ». C'est ÇA qui fait un tableau de bord.

   Un chiffre seul ne dit rien. « 134 millions », c'est bien ou mal ? Le
   patron ne peut le savoir qu'en se rappelant le mois d'avant — donc il ne
   le sait pas. La flèche répond à sa place.

   ON COMPARE À LA MÊME DURÉE, JUSTE AVANT : les 30 jours d'avant les 30
   derniers, et non « le mois dernier » au sens du calendrier. Comparer 30
   jours à un mois de 31 montrerait une baisse qui n'existe pas.
   ═══════════════════════════════════════════════════════════════════════ */

/* La période d'avant : même durée, collée à celle d'aujourd'hui. */
export const periodePrecedente = (cle = "mois", maintenant = Date.now()) => {
  const p = PERIODES[cle] || PERIODES.mois;
  const debut = debutPeriode(cle, maintenant);
  const duree = p.jours * 86400000;
  return { debut: debut - duree, fin: debut };
};

const entre = (historique, debut, fin) =>
  historique.filter(h => {
    if (!estVente(h)) return false;
    const t = quandDe(h);
    return t >= debut && t < fin;
  });

/* LA VARIATION, EN POURCENTAGE.

   `null` quand la période précédente est à ZÉRO, et jamais « +100 % » :
   on ne peut pas mesurer une progression à partir de rien. Afficher
   « +∞ » ou « +100 % » au premier mois d'activité serait un mensonge
   flatteur, exactement au moment où le commerçant a besoin d'un repère
   honnête. On écrit alors « nouveau » et on n'invente pas de chiffre. */
export const variation = (maintenantV, avantV) => {
  const a = Number(avantV) || 0;
  const m = Number(maintenantV) || 0;
  if (a === 0) return null;
  return Math.round(((m - a) / Math.abs(a)) * 1000) / 10;
};

/* Les indicateurs d'une période, avec leur variation.

   `clients` compte les PERSONNES distinctes, pas les ventes : deux achats
   du même client font un client. C'est le nombre qui dit si la clientèle
   s'élargit, et il ne se déduit pas du nombre de ventes. */
const indicateursBruts = (ops) => {
  const clients = new Set();
  let ca = 0, marge = 0, ventes = 0;
  ops.forEach(h => {
    const signe = SIGNE[h.type] || 0;
    const m = parseInt(h.montant) || 0;
    ca += signe * m;
    marge += parseInt(h.benefice_etabli) || 0;
    if (signe > 0) {
      ventes += 1;
      const nom = (h.details_facture?.client || "").trim().toLowerCase();
      const tel = (h.details_facture?.clientPhone || "").replace(/\D/g, "");
      const cle = tel || nom;
      if (cle && nom !== "client comptoir") clients.add(cle);
    }
  });
  return { ca, marge, ventes, clients: clients.size,
    panier: ventes > 0 ? Math.round(ca / ventes) : 0 };
};

export const indicateursPeriode = (historique = [], cle = "mois", maintenant = Date.now()) => {
  const debut = debutPeriode(cle, maintenant);
  const prec = periodePrecedente(cle, maintenant);

  const act = indicateursBruts(entre(historique, debut, maintenant + 1));
  const avant = indicateursBruts(entre(historique, prec.debut, prec.fin));

  const sortie = {};
  Object.keys(act).forEach(k => {
    sortie[k] = { valeur: act[k], avant: avant[k], variation: variation(act[k], avant[k]) };
  });
  return sortie;
};

/* ─────────────────────────────────────────────────────────────────────
   L'ÉTAT DU STOCK, EN TROIS PARTS

   Relevé chez le concurrent : un anneau « 2 724 produits » découpé en
   disponible / alerte / rupture. Chez nous les trois nombres existaient,
   mais séparés : on ne voyait pas la proportion, qui est l'information.

   ON COMPTE LES RÉFÉRENCES, PAS LA VALEUR. Ailleurs (stockParCategorie)
   on pèse par l'argent, parce que la question est « où dort mon capital ».
   Ici la question est « combien d'articles je ne peux plus vendre » — et
   un article en rupture pèse pareil qu'il coûte 200 F ou 80 000 F, parce
   que c'est un client qui repart les mains vides dans les deux cas. */
export const etatStock = (produits = []) => {
  let dispo = 0, alerte = 0, rupture = 0;
  produits.forEach(p => {
    const q = p.stock || 0;
    if (q <= 0) rupture += 1;
    else if (q <= (p.seuil_alerte ?? 2)) alerte += 1;
    else dispo += 1;
  });
  const total = dispo + alerte + rupture;
  return {
    total, dispo, alerte, rupture,
    parts: total === 0 ? [] : [
      { nom: "Disponibles", valeur: dispo, pct: Math.round((dispo / total) * 1000) / 10 },
      { nom: "Stock faible", valeur: alerte, pct: Math.round((alerte / total) * 1000) / 10 },
      { nom: "En rupture", valeur: rupture, pct: Math.round((rupture / total) * 1000) / 10 },
    ].filter(x => x.valeur > 0),
  };
};

/* ═══════════════════════════════════════════════════════════════
   COMPARER LA PÉRIODE AFFICHÉE, ET PAS UNE AUTRE — 29 déc. 2026.

   « Dans l'accueil je vois le filtrage par date 2 fois. » Il avait
   raison : l'écran portait deux rangées de périodes dont trois
   libellés étaient identiques au mot près — « Aujourd'hui »,
   « 7 derniers jours », « 30 derniers jours ». L'une disait ce qu'on
   montre, l'autre à quoi on compare.

   On avait tenté de s'en sortir en les intitulant mieux. Ça n'a pas
   suffi : deux réglages de temps sur un écran restent deux réglages,
   quoi qu'on écrive au-dessus. La seconde rangée disparaît.

   CE QUI AVAIT RETENU LA FUSION, et qui est traité ici : les deux jeux
   de bornes ne se correspondaient pas, et la flèche de comparaison se
   serait mise à mentir. On ne rapproche donc pas deux jeux — on n'en
   garde qu'un. La comparaison se calcule sur les bornes EXACTES de
   l'affichage, et sur la fenêtre de même longueur qui la précède.
   « Ce mois » du 1er au 29 se compare aux 29 jours d'avant, pas à
   un mois théorique de 30 jours.
   ═══════════════════════════════════════════════════════════════ */

const isoDe = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/* La fenêtre de même longueur juste avant celle-ci. Renvoie `null`
   quand il n'y a pas de bornes — « depuis le début » n'a pas d'avant,
   et inventer une comparaison serait pire que ne pas en montrer. */
export const fenetrePrecedente = ({ debut, fin } = {}) => {
  if (!debut || !fin) return null;
  const d0 = new Date(`${debut}T12:00:00`);
  const d1 = new Date(`${fin}T12:00:00`);
  if (Number.isNaN(d0.getTime()) || Number.isNaN(d1.getTime())) return null;
  const jours = Math.round((d1 - d0) / 86400000) + 1;
  if (jours <= 0) return null;
  const finAvant = new Date(d0); finAvant.setDate(finAvant.getDate() - 1);
  const debutAvant = new Date(d0); debutAvant.setDate(debutAvant.getDate() - jours);
  return { debut: isoDe(debutAvant), fin: isoDe(finAvant), jours };
};

/* On filtre sur `date_iso`, la date MÉTIER, exactement comme la liste
   et les totaux de l'écran. Une ligne sans date métier est écartée :
   la compter d'office la ferait apparaître dans deux périodes à la
   fois, et les totaux ne s'additionneraient plus. */
const dansBornes = (h, { debut, fin }) => {
  const d = h?.date_iso || "";
  if (!d) return false;
  if (debut && d < debut) return false;
  if (fin && d > fin) return false;
  return true;
};

export const indicateursSurBornes = (historique = [], bornes = {}) => {
  const prec = fenetrePrecedente(bornes);
  const act = indicateursBruts(historique.filter((h) => dansBornes(h, bornes)));
  if (!prec) {
    // Pas de période précédente : on donne les valeurs, sans flèche.
    const seul = {};
    Object.keys(act).forEach((k) => { seul[k] = { valeur: act[k], avant: null, variation: null }; });
    return { indic: seul, jours: null };
  }
  const avant = indicateursBruts(historique.filter((h) => dansBornes(h, prec)));
  const sortie = {};
  Object.keys(act).forEach((k) => {
    sortie[k] = { valeur: act[k], avant: avant[k], variation: variation(act[k], avant[k]) };
  });
  return { indic: sortie, jours: prec.jours };
};
