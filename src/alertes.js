import { ageEnJours, SEUIL_RETARD } from "./theme";

// ============================================================
// ALERTES — ce qui demande une action, en un seul endroit
// ============================================================
//
// Tout est calculé à partir des données déjà chargées par l'application :
// aucune requête supplémentaire, aucune table, et ça marche hors connexion.
//
// La règle de tri : l'ARGENT d'abord. Un commerçant qui ouvre Gollam le matin
// doit voir en premier ce qui lui coûte le plus cher — les crédits dehors
// avant les ruptures de stock, les ruptures avant les messages.
//
// Et on ne crée jamais une alerte pour une chose sur laquelle il ne peut rien
// faire. Une alerte qu'on ne peut pas traiter, on apprend à l'ignorer — et on
// finit par ignorer les autres avec.

export const TONS = { urgent: "rouge", attention: "orange", info: "neutre" };

// Fenêtre pour juger qu'un produit "se vend".
export const JOURS_ROTATION = 60;

// Noms des produits réellement vendus récemment, d'après l'historique déjà
// chargé. Le rapprochement se fait sur le nom, comme ailleurs dans l'app.
const vendusRecemment = (historique, jours) => {
  const limite = Date.now() - jours * 86400000;
  const noms = new Set();
  for (const h of historique || []) {
    if (h.type !== "vente") continue;
    const quand = new Date(h.created_at || 0).getTime();
    if (!quand || quand < limite) continue;
    for (const l of h.details_facture?.lignes || []) {
      if (l?.nom) noms.add(String(l.nom).trim().toLowerCase());
    }
    if (h.details_facture?.article) noms.add(String(h.details_facture.article).trim().toLowerCase());
  }
  return noms;
};

export const calculerAlertes = ({
  credits = [], produits = [], transferts = [], boutiqueActive = null,
  historique = [], msgNonLus = 0, seuilRetard = SEUIL_RETARD,
} = {}) => {
  const liste = [];

  // Un stock à zéro n'est une alerte que si le produit SE VEND. Sur un vrai
  // catalogue, près de la moitié des références dorment à zéro depuis
  // toujours : annoncer "609 produits en rupture" n'appelle aucune action, et
  // on apprend à ignorer la cloche. Sans historique, pas de vente, donc pas
  // d'alerte de rupture — c'est le bon silence.
  const actifs = vendusRecemment(historique, JOURS_ROTATION);
  const seVend = (p) => actifs.has(String(p?.nom || "").trim().toLowerCase());

  // 1. L'argent qui dort dehors. C'est presque toujours le plus gros montant
  //    en jeu, et le plus facile à oublier.
  const retards = credits.filter(c => ageEnJours(c) > seuilRetard);
  if (retards.length > 0) {
    // La colonne s'appelle reste_a_payer ; `reste` est gardé en repli pour les
    // enregistrements plus anciens.
    const total = retards.reduce(
      (t, c) => t + (parseInt(c.reste_a_payer ?? c.reste) || 0), 0);
    const plusVieux = retards.reduce((m, c) => Math.max(m, ageEnJours(c)), 0);
    liste.push({
      id: "credits_retard",
      ton: "urgent",
      icone: "credits",
      titre: `${retards.length} client${retards.length > 1 ? "s" : ""} en retard`,
      detail: `${plusVieux} jours pour le plus ancien`,
      montant: total,
      onglet: "credits",
    });
  }

  // 2. Ce qu'il ne peut plus vendre. Une rupture est une vente perdue, chaque
  //    jour, en silence.
  const ruptures = produits.filter(p => (parseInt(p.stock) || 0) <= 0 && seVend(p));
  if (ruptures.length > 0) {
    liste.push({
      id: "stock_zero",
      ton: "urgent",
      icone: "stock",
      titre: `${ruptures.length} produit${ruptures.length > 1 ? "s" : ""} en rupture`,
      detail: ruptures.slice(0, 3).map(p => p.nom).filter(Boolean).join(", "),
      onglet: "fournisseurs",
    });
  }

  // 3. Ce qui va manquer. Séparé des ruptures : ce n'est pas la même urgence,
  //    et les mélanger ferait un seul gros chiffre qu'on ne regarde plus.
  const bas = produits.filter(p => {
    const s = parseInt(p.stock) || 0;
    return s > 0 && s <= (p.seuil_alerte ?? 2) && seVend(p);
  });
  if (bas.length > 0) {
    liste.push({
      id: "stock_bas",
      ton: "attention",
      icone: "sorties",
      titre: `${bas.length} produit${bas.length > 1 ? "s" : ""} bientôt épuisé${bas.length > 1 ? "s" : ""}`,
      detail: bas.slice(0, 3).map(p => p.nom).filter(Boolean).join(", "),
      onglet: "fournisseurs",
    });
  }

  // 4. Du stock envoyé qui attend d'être reçu. Tant que personne n'accuse
  //    réception, la marchandise n'est nulle part dans les comptes.
  const aRecevoir = transferts.filter(
    t => t.statut === "en_attente" && (!boutiqueActive || t.dest_id === boutiqueActive.id)
  );
  if (aRecevoir.length > 0) {
    liste.push({
      id: "transferts",
      ton: "attention",
      icone: "transferts",
      titre: `${aRecevoir.length} transfert${aRecevoir.length > 1 ? "s" : ""} à réceptionner`,
      detail: "Le stock n'est compté nulle part tant qu'il n'est pas reçu",
      onglet: "transferts",
    });
  }

  // 5. Les messages en dernier : c'est le moins coûteux à rater, et l'onglet
  //    porte déjà son propre compteur.
  if (msgNonLus > 0) {
    liste.push({
      id: "messages",
      ton: "info",
      icone: "chat",
      titre: `${msgNonLus} message${msgNonLus > 1 ? "s" : ""} non lu${msgNonLus > 1 ? "s" : ""}`,
      detail: "",
      onglet: "chat",
    });
  }

  return liste;
};

// Le chiffre sur la pastille. Les alertes urgentes seules : mettre un badge
// rouge pour trois produits bientôt épuisés apprend à ne plus le regarder.
export const compterUrgentes = (alertes = []) =>
  alertes.filter(a => a.ton === "urgent").length;
