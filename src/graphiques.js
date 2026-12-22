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
