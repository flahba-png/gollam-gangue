import { fmt, nb } from "./theme";
import { esc } from "./securite";

import { brancherBarre, BLOQUEE } from "./impression";
// Dossier d'activité sur 12 mois — document à présenter à une microfinance,
// une banque ou un partenaire.
//
// IMPORTANT : ce document dit lui-même ce qu'il est (des données saisies par le
// commerçant). Un document honnête sur sa nature inspire plus confiance qu'un
// document qui se présente comme une preuve comptable qu'il n'est pas.

const moisLabel = (iso) => {
  const [a, m] = iso.split("-");
  return new Date(parseInt(a), parseInt(m) - 1, 1).toLocaleDateString("fr-FR", { month: "short", year: "2-digit" });
};

// Agrège l'activité des n derniers mois (le mois courant inclus)
export const activiteParMois = (historique, n = 12) => {
  const mois = [];
  const now = new Date();
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const prefixe = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    let ca = 0, depenses = 0, marge = 0, ventes = 0;
    const jours = new Set();
    historique.forEach(h => {
      if (!(h.date_iso || "").startsWith(prefixe)) return;
      if (h.type === "vente") { ca += h.montant || 0; marge += h.benefice_etabli || 0; ventes++; jours.add(h.date_iso); }
      else if (h.type === "retour") { ca -= h.montant || 0; marge += h.benefice_etabli || 0; }
      else if (h.type === "depense") depenses += h.montant || 0;
    });
    mois.push({ iso: prefixe, label: moisLabel(prefixe), ca, depenses, marge, ventes, jours: jours.size });
  }
  return mois;
};

// Indicateurs de solidité calculés sur la période
export const indicateursActivite = (historique, credits = [], produits = [], dettesFournisseurs = 0, n = 12) => {
  const mois = activiteParMois(historique, n);
  const caTotal = mois.reduce((s, m) => s + m.ca, 0);
  const depensesTotal = mois.reduce((s, m) => s + m.depenses, 0);
  const margeTotal = mois.reduce((s, m) => s + m.marge, 0);
  const ventesTotal = mois.reduce((s, m) => s + m.ventes, 0);
  const joursActifs = mois.reduce((s, m) => s + m.jours, 0);
  const moisActifs = mois.filter(m => m.ventes > 0).length;

  // Crédits clients : accordés vs encaissés (les fiches soldées sont supprimées,
  // on reconstitue donc depuis l'historique des mouvements)
  let creditAccorde = 0, creditRembourse = 0;
  historique.forEach(h => {
    const t = h.details_facture?.type;
    if (t === "Vente à Crédit") creditAccorde += h.details_facture?.total || 0;
    else if (t === "Remboursement Partiel" || t === "Solde de Compte") creditRembourse += h.montant || 0;
  });
  const encoursClients = credits.reduce((s, c) => s + (c.reste_a_payer || 0), 0);
  const tauxRecouvrement = creditAccorde > 0 ? Math.round((creditRembourse / creditAccorde) * 100) : null;

  const valeurStock = produits.reduce((s, p) => s + ((p.prix_achat || 0) + (p.frais_unitaire || 0)) * (p.stock || 0), 0);
  const rotation = valeurStock > 0 ? (caTotal - margeTotal) / valeurStock : null; // coût des ventes / stock

  return {
    mois, caTotal, depensesTotal, margeTotal, ventesTotal, joursActifs, moisActifs,
    resultat: margeTotal - depensesTotal,
    caMoyenMensuel: moisActifs > 0 ? Math.round(caTotal / moisActifs) : 0,
    ticketMoyen: ventesTotal > 0 ? Math.round(caTotal / ventesTotal) : 0,
    creditAccorde, creditRembourse, tauxRecouvrement, encoursClients,
    valeurStock, rotation, dettesFournisseurs,
    positionNette: encoursClients - dettesFournisseurs,
  };
};

export const imprimerDossierActivite = (historique, credits, produits, boutique, dettesFournisseurs = 0) => {
  const k = indicateursActivite(historique, credits, produits, dettesFournisseurs, 12);
  const maxCa = Math.max(...k.mois.map(m => m.ca), 1);
  const debut = k.mois[0]?.label || "";
  const fin = k.mois[k.mois.length - 1]?.label || "";

  const barres = k.mois.map(m => `
    <div class="col">
      <div class="val">${m.ca > 0 ? nb(Math.round(m.ca / 1000)) + "k" : ""}</div>
      <div class="bar" style="height:${Math.max(Math.round((m.ca / maxCa) * 90), m.ca > 0 ? 3 : 0)}px"></div>
      <div class="lab">${m.label}</div>
    </div>`).join("");

  const lignes = k.mois.map(m => `
    <tr>
      <td>${m.label}</td>
      <td class="r">${fmt(m.ca)}</td>
      <td class="r">${fmt(m.depenses)}</td>
      <td class="r">${fmt(m.marge - m.depenses)}</td>
      <td class="r">${m.ventes}</td>
      <td class="r">${m.jours}</td>
    </tr>`).join("");

  /* CES TROIS CHAMPS PARTAIENT DANS LE HTML SANS ÊTRE ÉCHAPPÉS.
     Trouvé le 23 déc. 2026 en revue de sécurité.

     `ident` est inséré tel quel plus bas, parce que le séparateur
     `&nbsp;·&nbsp;` est du HTML voulu. Mais les VALEURS, elles, sont
     saisies à la main par le commerçant : il faut les échapper une par
     une, pas renoncer à échapper l'ensemble.

     La fenêtre d'impression tourne sur le même domaine que
     l'application, donc avec la session ouverte. Tout ce qui s'y
     exécute a les droits de qui l'a ouverte. */
  const ident = [
    boutique?.statut_juridique ? `Forme : ${esc(boutique.statut_juridique)}` : "",
    boutique?.rccm ? `RCCM : ${esc(boutique.rccm)}` : "",
    boutique?.ncc ? `NCC : ${esc(boutique.ncc)}` : "",
  ].filter(Boolean).join(" &nbsp;·&nbsp; ");

  const w = window.open("", "_blank", "width=860,height=960");
  // Fenetre refusee par le telephone : on le dit au lieu de planter
  // sur la ligne suivante. ouvrirImpression le faisait deja, pas les autres.
  if (!w || !w.document) return BLOQUEE;
  w.document.write(`<html><head><title>Dossier d'activité — ${esc(boutique?.nom || "Boutique")}</title><style>
    *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
    body{font-family:Arial,sans-serif;color:#222;max-width:780px;margin:auto;padding:30px}
    h1{font-size:21px;margin:0}
    .sub{color:#666;font-size:13px;margin-bottom:4px}
    .ident{color:#444;font-size:12px;margin-bottom:20px;padding-bottom:12px;border-bottom:3px solid #1FD08A}
    h2{font-size:12px;text-transform:uppercase;letter-spacing:.5px;color:#888;border-bottom:2px solid #eee;padding-bottom:6px;margin:26px 0 10px}
    .kpis{display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px}
    .kpi{border:1px solid #e5e5e5;border-radius:10px;padding:12px}
    .kpi .l{font-size:10px;color:#888;text-transform:uppercase}
    .kpi .v{font-size:19px;font-weight:bold;margin-top:3px}
    .green{color:#0a8a5e}.red{color:#c02626}.blue{color:#1d6fd1}
    .chart{display:flex;align-items:flex-end;gap:6px;height:130px;margin:14px 0 4px;border-bottom:1px solid #ddd;padding-bottom:4px}
    .col{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end}
    .bar{width:70%;background:#1FD08A;border-radius:3px 3px 0 0}
    .val{font-size:8px;color:#666;margin-bottom:3px}
    .lab{font-size:8px;color:#888;margin-top:4px}
    table{width:100%;border-collapse:collapse;font-size:12px}
    th{background:#f5f5f5;text-align:left;padding:7px;font-size:10px;text-transform:uppercase}
    td{padding:6px 7px;border-bottom:1px solid #f0f0f0}
    .r{text-align:right}
    .tot td{font-weight:bold;border-top:2px solid #222;background:#fafafa}
    .note{margin-top:26px;font-size:11px;color:#555;background:#f8f8f8;border-left:4px solid #1FD08A;padding:12px;border-radius:4px;line-height:1.6}
    .foot{margin-top:24px;text-align:center;font-size:10px;color:#999;border-top:1px solid #ddd;padding-top:10px}
    .barre{display:flex;gap:8px;justify-content:space-between;align-items:center;background:#0a8a5e;color:#fff;padding:10px 14px;border-radius:10px;margin-bottom:18px}
    .barre button{background:#fff;color:#0a8a5e;border:none;border-radius:6px;padding:9px 14px;font-weight:bold;font-size:14px;cursor:pointer}
    @media print{.noprint{display:none!important}}
  </style></head><body>
    <div class="barre noprint">
      <button id="btn-retour" type="button">← Retour</button>
      <span style="font-weight:bold">Dossier d'activité — 12 mois</span>
      <button id="btn-imprimer" type="button">🖨️ Imprimer / PDF</button>
    </div>

    <h1>${esc(boutique?.nom || "Boutique")}</h1>
    <div class="sub">Dossier d'activité · ${esc(debut)} à ${esc(fin)} · ${esc(boutique?.siege || boutique?.ville || "")}</div>
    <div class="ident">${ident || "Établi le " + new Date().toLocaleDateString("fr-FR")}</div>

    <h2>Synthèse sur 12 mois</h2>
    <div class="kpis">
      <div class="kpi"><div class="l">Chiffre d'affaires</div><div class="v green">${fmt(k.caTotal)}</div></div>
      <div class="kpi"><div class="l">Résultat</div><div class="v ${k.resultat >= 0 ? "green" : "red"}">${fmt(k.resultat)}</div></div>
      <div class="kpi"><div class="l">CA moyen / mois actif</div><div class="v">${fmt(k.caMoyenMensuel)}</div></div>
      <div class="kpi"><div class="l">Mois d'activité</div><div class="v">${k.moisActifs} / 12</div></div>
      <div class="kpi"><div class="l">Jours travaillés</div><div class="v">${k.joursActifs}</div></div>
      <div class="kpi"><div class="l">Panier moyen</div><div class="v">${fmt(k.ticketMoyen)}</div></div>
    </div>

    <h2>Évolution du chiffre d'affaires</h2>
    <div class="chart">${barres}</div>

    <h2>Détail mensuel</h2>
    <table>
      <tr><th>Mois</th><th class="r">CA</th><th class="r">Dépenses</th><th class="r">Résultat</th><th class="r">Ventes</th><th class="r">Jours</th></tr>
      ${lignes}
      <tr class="tot"><td>TOTAL</td><td class="r">${fmt(k.caTotal)}</td><td class="r">${fmt(k.depensesTotal)}</td><td class="r">${fmt(k.resultat)}</td><td class="r">${k.ventesTotal}</td><td class="r">${k.joursActifs}</td></tr>
    </table>

    <h2>Crédits clients et engagements</h2>
    <div class="kpis">
      <div class="kpi"><div class="l">Crédit accordé (12 mois)</div><div class="v">${fmt(k.creditAccorde)}</div></div>
      <div class="kpi"><div class="l">Encaissé sur crédits</div><div class="v green">${fmt(k.creditRembourse)}</div></div>
      <div class="kpi"><div class="l">Taux de recouvrement</div><div class="v ${(k.tauxRecouvrement ?? 0) >= 70 ? "green" : "blue"}">${k.tauxRecouvrement != null ? k.tauxRecouvrement + " %" : "—"}</div></div>
      <div class="kpi"><div class="l">Encours clients</div><div class="v blue">${fmt(k.encoursClients)}</div></div>
      <div class="kpi"><div class="l">Dettes fournisseurs</div><div class="v red">${fmt(k.dettesFournisseurs)}</div></div>
      <div class="kpi"><div class="l">Position nette</div><div class="v ${k.positionNette >= 0 ? "green" : "red"}">${fmt(k.positionNette)}</div></div>
    </div>

    <h2>Stock</h2>
    <div class="kpis">
      <div class="kpi"><div class="l">Valeur du stock (au coût)</div><div class="v">${fmt(k.valeurStock)}</div></div>
      <div class="kpi"><div class="l">Références</div><div class="v">${produits.length}</div></div>
      <div class="kpi"><div class="l">Rotation annuelle</div><div class="v">${k.rotation != null ? k.rotation.toFixed(1) + "×" : "—"}</div></div>
    </div>

    <div class="note">
      <b>Nature de ce document.</b> Ce dossier est édité automatiquement à partir des opérations enregistrées
      par le commerçant dans l'application de gestion Gollam, au fil de son activité quotidienne.
      Il reflète une tenue de comptes continue et horodatée, mais <b>ne constitue pas des états financiers
      certifiés</b> par un expert-comptable ni un document fiscal. Il est fourni pour donner une vue claire
      et régulière de l'activité. Le détail des écritures (journal SYSCOHADA) peut être fourni sur demande.
    </div>

    <div class="foot">Édité le ${new Date().toLocaleDateString("fr-FR")} · Gollam Platform</div>
  </body></html>`);
  w.document.close();
  /* Les boutons sont branches ICI, pas dans un attribut onclick :
     l'en-tete `script-src 'self'` bloque le script en ligne, et la
     fenetre about:blank herite de cette politique. */
  brancherBarre(w);
  setTimeout(() => { w.focus(); }, 300);
};
