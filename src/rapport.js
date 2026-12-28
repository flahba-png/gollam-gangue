import { fmt, envoyerWhatsApp } from "./theme";
import { ventesParProduit } from "./analytics";
import { esc } from "./securite";
import { extraireTVA } from "./taxes";

// Rapport mensuel du patron : les chiffres qui comptent, en une page.
// PDF via impression navigateur + résumé texte envoyable WhatsApp.

const moisLabel = (moisISO) => {
  try {
    const [a, m] = moisISO.split("-");
    return new Date(parseInt(a), parseInt(m) - 1, 1).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
  } catch { return moisISO; }
};

// Agrège les chiffres du mois (moisISO = "AAAA-MM")
export const chiffresDuMois = (historique, credits, moisISO) => {
  const duMois = historique.filter(h => (h.date_iso || "").startsWith(moisISO));
  let ca = 0, depenses = 0, marge = 0, nbVentes = 0;
  for (const h of duMois) {
    if (h.type === "vente") { ca += h.montant || 0; marge += h.benefice_etabli || 0; nbVentes++; }
    else if (h.type === "retour") { ca -= h.montant || 0; marge += h.benefice_etabli || 0; }
    else if (h.type === "depense") depenses += h.montant || 0;
  }
  const top = ventesParProduit(duMois).slice(0, 5);
  const creances = (credits || []).reduce((s, c) => s + (c.reste_a_payer || 0), 0);
  const nbDebiteurs = new Set((credits || []).filter(c => (c.reste_a_payer || 0) > 0).map(c => (c.client || "").toLowerCase())).size;
  return { ca, depenses, marge, benefice: marge - depenses, nbVentes, top, creances, nbDebiteurs };
};

export const imprimerRapportMensuel = (historique, credits, boutique, moisISO) => {
  const k = chiffresDuMois(historique, credits, moisISO);
  const label = moisLabel(moisISO);
  const topHTML = k.top.map((p, i) => `
    <tr><td>${i + 1}</td><td>${esc(p.nom)}</td><td style="text-align:center">${p.unites}</td>
    <td style="text-align:right">${fmt(p.ca)}</td><td style="text-align:right">${fmt(Math.round(p.marge))}</td></tr>`).join("");

  const w = window.open("", "_blank", "width=800,height=900");
  // Fenetre refusee par le telephone : on le dit au lieu de planter
  // sur la ligne suivante. ouvrirImpression le faisait deja, pas les autres.
  if (!w || !w.document) return BLOQUEE;
  w.document.write(`<html><head><title>Rapport ${esc(label)} — ${esc(boutique?.nom || "")}</title><style>
    body{font-family:Arial,sans-serif;color:#222;max-width:700px;margin:auto;padding:30px}
    h1{font-size:20px;margin:0} .sub{color:#666;font-size:13px;margin-bottom:20px}
    .kpis{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:22px}
    .kpi{border:1px solid #e5e5e5;border-radius:10px;padding:14px}
    .kpi .l{font-size:10px;color:#888;text-transform:uppercase;letter-spacing:0.5px}
    .kpi .v{font-size:22px;font-weight:bold;margin-top:4px}
    .green{color:#0a8a5e} .red{color:#c02626} .blue{color:#1d6fd1}
    h2{font-size:13px;text-transform:uppercase;color:#888;border-bottom:2px solid #eee;padding-bottom:6px;margin:24px 0 8px}
    table{width:100%;border-collapse:collapse;font-size:13px}
    th{background:#f5f5f5;text-align:left;padding:7px 8px;font-size:10px;text-transform:uppercase}
    td{padding:7px 8px;border-bottom:1px solid #f0f0f0}
    .foot{margin-top:34px;text-align:center;font-size:11px;color:#999;border-top:1px solid #ddd;padding-top:12px}
    .barre{display:flex;gap:8px;justify-content:space-between;align-items:center;background:#0a8a5e;color:#fff;padding:10px 14px;border-radius:10px;margin-bottom:18px}
    .barre button{background:#fff;color:#0a8a5e;border:none;border-radius:6px;padding:9px 14px;font-weight:bold;font-size:14px;cursor:pointer}
    @media print{.noprint{display:none!important}}
  </style></head><body>
    <div class="barre noprint">
      <button id="btn-retour" type="button">← Retour</button>
      <span style="font-weight:bold">Rapport mensuel</span>
      <button id="btn-imprimer" type="button">🖨️ Imprimer / PDF</button>
    </div>
    <h1>${esc(boutique?.nom || "Boutique")} — Rapport mensuel</h1>
    <div class="sub">${esc(label)} · ${esc(boutique?.ville || "")}${boutique?.rccm ? " · RCCM " + esc(boutique.rccm) : ""}</div>
    <div class="kpis">
      <div class="kpi"><div class="l">Chiffre d'affaires</div><div class="v green">${fmt(k.ca)}</div></div>
      <div class="kpi"><div class="l">Bénéfice net</div><div class="v ${k.benefice >= 0 ? "green" : "red"}">${fmt(k.benefice)}</div></div>
      <div class="kpi"><div class="l">Dépenses</div><div class="v red">${fmt(k.depenses)}</div></div>
      <div class="kpi"><div class="l">Créances clients (en cours)</div><div class="v blue">${fmt(k.creances)}${k.nbDebiteurs ? ` <span style="font-size:11px;color:#888">· ${k.nbDebiteurs} client(s)</span>` : ""}</div></div>
    </div>
    <h2>🏆 Top 5 produits du mois</h2>
    <table><tr><th>#</th><th>Produit</th><th style="text-align:center">Unités</th><th style="text-align:right">CA</th><th style="text-align:right">Marge</th></tr>
      ${topHTML || '<tr><td colspan="5">Aucune vente ce mois.</td></tr>'}</table>
    <div class="foot">Généré par Gollam le ${new Date().toLocaleDateString("fr-FR")} · ${k.nbVentes} vente(s) sur la période</div>
  </body></html>`);
  w.document.close();
  /* Les boutons sont branches ICI, pas dans un attribut onclick :
     l'en-tete `script-src 'self'` bloque le script en ligne, et la
     fenetre about:blank herite de cette politique. */
  brancherBarre(w);
  setTimeout(() => { w.focus(); w.print(); }, 400);
};

// Résumé texte du rapport, envoyable en un clic sur WhatsApp
export const texteRapportMensuel = (historique, credits, boutique, moisISO) => {
  const k = chiffresDuMois(historique, credits, moisISO);
  return [
    `📊 ${boutique?.nom || "Boutique"} — Rapport ${moisLabel(moisISO)}`,
    `———`,
    `💰 Total des ventes : ${fmt(k.ca)}`,
    `📈 Bénéfice net : ${fmt(k.benefice)}`,
    `💸 Dépenses : ${fmt(k.depenses)}`,
    `📒 Créances en cours : ${fmt(k.creances)} (${k.nbDebiteurs} client(s))`,
    `🛒 ${k.nbVentes} vente(s) sur le mois`,
    k.top.length ? `🏆 Top : ${k.top.map(p => p.nom).slice(0, 3).join(", ")}` : "",
    `———`,
    `Généré par Gollam`,
  ].filter(Boolean).join("\n");
};

export const envoyerRapportWhatsApp = (historique, credits, boutique, moisISO, phone = "") =>
  envoyerWhatsApp(phone, texteRapportMensuel(historique, credits, boutique, moisISO));

/* =======================================================================
   LES DEUX RAPPORTS IMPRIMABLES — 22 déc. 2026

   Relevé chez un concurrent le 21 déc. : il sort un « rapport commercial »
   et un « rapport financier », sur la période qu'on veut.

   Ici il n'y avait que le rapport MENSUEL ci-dessus. Il reste : c'est le
   geste de fin de mois, et le patron le connaît. On ajoute à côté, on ne
   remplace rien.

   POURQUOI DEUX RAPPORTS ET PAS UN.
   Ils ne répondent pas à la même question et ne vont pas aux mêmes mains.
     - Le COMMERCIAL dit ce qui s'est vendu, par qui, comment. Il sert à
       décider des commandes et à parler à l'équipe. Aucun prix d'achat
       dedans, donc il peut circuler.
     - Le FINANCIER dit ce qui reste à la fin : marge, dépenses, créances,
       dettes. Il expose les prix d'achat, donc il ne sort pas de la main
       du patron.
   Les mélanger forcerait à cacher la moitié du papier à l'équipe.
   ======================================================================= */

import {
  PERIODES, filtrerPeriode, topArticles, parModeReglement, totalPeriode,
} from "./graphiques";
import { ouvrirImpression, brancherBarre, BLOQUEE } from "./impression";

/* Styles communs aux deux rapports. Noir sur blanc : un rapport s'imprime
   souvent sur une imprimante d'occasion dont la cartouche couleur est
   vide depuis des mois. */
const STYLES_RAPPORT = `
  body{font-family:Arial,Helvetica,sans-serif;color:#111;margin:0;padding:18px 22px;font-size:13px}
  h1{font-size:19px;margin:0 0 2px}
  .sous{color:#555;font-size:12px;margin-bottom:16px}
  h2{font-size:13px;margin:18px 0 7px;padding-bottom:4px;border-bottom:1.5px solid #111;text-transform:uppercase;letter-spacing:.4px}
  table{width:100%;border-collapse:collapse;margin-bottom:6px}
  th{text-align:left;font-size:11px;color:#555;border-bottom:1px solid #bbb;padding:5px 4px;text-transform:uppercase}
  td{padding:5px 4px;border-bottom:1px solid #eee}
  .n{text-align:right;white-space:nowrap}
  .c{text-align:center}
  .gros{font-size:17px;font-weight:bold}
  .cle{display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid #eee}
  .cle.fort{border-top:1.5px solid #111;border-bottom:none;font-weight:bold;font-size:14px;padding-top:8px}
  .vide{color:#777;font-style:italic;padding:10px 0}
  .note{color:#555;font-size:11px;margin-top:4px;line-height:1.45}
  @media print{body{padding:0}}
`;

const enTete = (boutique, titre, periodeLabel) => `
  <h1>${esc(boutique?.nom || "Ma Boutique")}</h1>
  <div class="sous">${esc(titre)} · ${esc(periodeLabel)} · édité le ${esc(new Date().toLocaleDateString("fr-FR"))}</div>
`;

const ligneCle = (libelle, valeur, fort = false) =>
  `<div class="cle${fort ? " fort" : ""}"><span>${esc(libelle)}</span><span>${esc(valeur)}</span></div>`;

/* ─────────────────────── LES CHIFFRES ───────────────────────

   Séparés de l'impression pour être testables : on ne prouve pas du HTML,
   on prouve des nombres. */

/* Qui a vendu quoi. `vendeur` peut manquer sur les vieilles opérations —
   on le dit (« Non renseigné ») au lieu de les faire disparaître du total,
   ce qui ferait un rapport dont les lignes ne font pas la somme. */
export const ventesParVendeur = (historique = [], cle = "mois", maintenant = Date.now()) => {
  const map = new Map();
  filtrerPeriode(historique, cle, maintenant).forEach(h => {
    const retour = h.type === "retour" || h.type === "avoir";
    const nom = String(h.vendeur || "").trim() || "Non renseigné";
    if (!map.has(nom)) map.set(nom, { nom, ventes: 0, ca: 0 });
    const e = map.get(nom);
    const m = parseInt(h.montant) || 0;
    if (retour) e.ca -= m;
    else { e.ca += m; e.ventes += 1; }
  });
  return [...map.values()].sort((a, b) => b.ca - a.ca);
};

/* Les chiffres du rapport COMMERCIAL. Aucun prix d'achat ici : c'est ce
   qui permet de le donner à un vendeur sans rien masquer. */
export const chiffresCommerciaux = (historique = [], cle = "mois", maintenant = Date.now()) => {
  const t = totalPeriode(historique, cle, maintenant);
  const ventes = filtrerPeriode(historique, cle, maintenant)
    .filter(h => h.type === "vente" || h.type === "credit");
  return {
    ...t,
    panierMoyen: t.ventes > 0 ? Math.round(t.ca / t.ventes) : 0,
    articles: topArticles(historique, cle, "ca", 20, maintenant),
    vendeurs: ventesParVendeur(historique, cle, maintenant),
    modes: parModeReglement(historique, cle, maintenant).parts,
    aCredit: ventes.filter(h => h.type === "credit").length,
  };
};

/* Les chiffres du rapport FINANCIER.

   `benefice_etabli` est la marge figée AU MOMENT DE LA VENTE, déjà
   calculée par operations.js. On la reprend telle quelle : la recalculer
   avec les prix d'achat d'aujourd'hui donnerait une marge fausse pour
   tout ce qui a été vendu avant un changement de prix. */
export const chiffresFinanciers = (historique = [], credits = [], dettesFournisseurs = 0,
  cle = "mois", tauxTVA = 0, maintenant = Date.now()) => {
  const debut = (() => {
    const p = PERIODES[cle] || PERIODES.mois;
    const d = new Date(maintenant); d.setHours(0, 0, 0, 0);
    return cle === "jour" ? d.getTime() : d.getTime() - (p.jours - 1) * 86400000;
  })();

  let ca = 0, marge = 0, depenses = 0, nbVentes = 0;
  historique.forEach(h => {
    const t = new Date(h.created_at || h.date_iso || h.date || 0).getTime();
    if (t < debut) return;
    const m = parseInt(h.montant) || 0;
    if (h.type === "vente" || h.type === "credit") { ca += m; marge += h.benefice_etabli || 0; nbVentes += 1; }
    else if (h.type === "retour" || h.type === "avoir") { ca -= m; marge += h.benefice_etabli || 0; }
    else if (h.type === "depense") depenses += m;
  });

  /* TVA : la convention vit dans taxes.js, pas ici — ce calcul la
     recopiait et ignorait le drapeau. Taux à zéro = pas de TVA, et on
     n'écrit alors aucune ligne plutôt qu'une ligne à 0 F qui ferait
     croire à un oubli. */
  const tva = extraireTVA(ca, tauxTVA).tva;

  const creances = (credits || []).reduce((s, c) => s + (c.reste_a_payer || 0), 0);

  return {
    ca, marge, depenses, nbVentes, tva, tauxTVA,
    resultat: marge - depenses,
    creances, dettes: dettesFournisseurs || 0,
    /* Ce qui dort dehors MOINS ce qu'on doit : le vrai sujet de
       trésorerie. Positif, on attend de l'argent ; négatif, on en doit. */
    position: creances - (dettesFournisseurs || 0),
  };
};

/* ─────────────────────── LE PAPIER ─────────────────────── */

export const imprimerRapportCommercial = (historique, boutique, cle = "mois") => {
  const r = chiffresCommerciaux(historique, cle);
  const p = PERIODES[cle] || PERIODES.mois;

  const lignesArticles = r.articles.length === 0
    ? `<div class="vide">Aucune vente sur cette période.</div>`
    : `<table>
        <tr><th>#</th><th>Article</th><th class="c">Quantité</th><th class="n">Montant</th></tr>
        ${r.articles.map((a, i) => `<tr>
          <td>${i + 1}</td><td>${esc(a.nom)}</td>
          <td class="c">${esc(String(a.unites))}</td>
          <td class="n">${esc(fmt(a.ca))}</td></tr>`).join("")}
      </table>`;

  const lignesVendeurs = r.vendeurs.length === 0
    ? `<div class="vide">Aucune vente sur cette période.</div>`
    : `<table>
        <tr><th>Vendeur</th><th class="c">Ventes</th><th class="n">Montant</th></tr>
        ${r.vendeurs.map(v => `<tr>
          <td>${esc(v.nom)}</td><td class="c">${esc(String(v.ventes))}</td>
          <td class="n">${esc(fmt(v.ca))}</td></tr>`).join("")}
      </table>`;

  const lignesModes = r.modes.length === 0
    ? `<div class="vide">Rien à répartir.</div>`
    : `<table>
        <tr><th>Mode de règlement</th><th class="c">Part</th><th class="n">Montant</th></tr>
        ${r.modes.map(m => `<tr>
          <td>${esc(m.nom)}</td><td class="c">${esc(String(m.pct))} %</td>
          <td class="n">${esc(fmt(m.valeur))}</td></tr>`).join("")}
      </table>`;

  return ouvrirImpression({
    titre: `Rapport commercial — ${p.label}`,
    styles: STYLES_RAPPORT,
    corps: `
      ${enTete(boutique, "Rapport commercial", p.label)}
      <h2>Ce qui s'est vendu</h2>
      <div class="gros">${esc(fmt(r.ca))}</div>
      ${ligneCle("Nombre de ventes", String(r.ventes))}
      ${ligneCle("Panier moyen", fmt(r.panierMoyen))}
      ${r.aCredit > 0 ? ligneCle("Dont ventes à crédit", String(r.aCredit)) : ""}
      ${r.retours > 0 ? ligneCle("Retours déduits", String(r.retours)) : ""}
      <h2>Les articles</h2>
      ${lignesArticles}
      <h2>Par vendeur</h2>
      ${lignesVendeurs}
      <h2>Comment les clients ont payé</h2>
      ${lignesModes}
      <div class="note">
        Ce rapport ne contient aucun prix d'achat ni aucune marge :
        il peut être remis à l'équipe tel quel.
      </div>
    `,
  });
};

export const imprimerRapportFinancier = (historique, credits, dettesFournisseurs, boutique, cle = "mois") => {
  const taux = parseFloat(boutique?.taux_tva) || 0;
  const r = chiffresFinanciers(historique, credits, dettesFournisseurs, cle, taux);
  const p = PERIODES[cle] || PERIODES.mois;

  return ouvrirImpression({
    titre: `Rapport financier — ${p.label}`,
    styles: STYLES_RAPPORT,
    corps: `
      ${enTete(boutique, "Rapport financier", p.label)}
      <h2>Résultat de la période</h2>
      ${ligneCle("Chiffre d'affaires", fmt(r.ca))}
      ${ligneCle("Marge sur les ventes", fmt(r.marge))}
      ${ligneCle("Dépenses", "- " + fmt(r.depenses))}
      ${ligneCle("Résultat", fmt(r.resultat), true)}
      ${taux > 0 ? `
        <h2>TVA</h2>
        ${ligneCle(`TVA collectée (${taux} %)`, fmt(r.tva))}
        <div class="note">
          Les prix enregistrés sont TTC : la TVA est retirée du prix de
          vente, elle ne s'y ajoute pas.
        </div>` : ""}
      <h2>Ce qui est dehors</h2>
      ${ligneCle("Créances clients (crédits non réglés)", fmt(r.creances))}
      ${ligneCle("Dettes fournisseurs", "- " + fmt(r.dettes))}
      ${ligneCle(r.position >= 0 ? "On attend net" : "On doit net", fmt(Math.abs(r.position)), true)}
      <div class="note">
        <strong>Document interne.</strong> Il contient les marges et les
        dettes de la boutique : il n'est ni un bilan ni une déclaration
        fiscale, et ne remplace aucun document comptable officiel.
      </div>
    `,
  });
};
