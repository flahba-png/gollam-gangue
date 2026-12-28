import { fmt, today, envoyerWhatsApp, envoyerSMS, PAYS } from "./theme";
import { esc, escImage } from "./securite";

import { brancherBarre, BLOQUEE } from "./impression";
// Libellés affichés. L'identifiant en base reste "facture" : le renommer
// casserait tous les documents déjà enregistrés.
//
// On n'imprime PAS le mot « FACTURE ». Depuis décembre 2025, seule une Facture
// Normalisée Électronique (FNE), certifiée par la plateforme de la DGI et
// porteuse d'un QR code, a valeur légale en Côte d'Ivoire. Gollam ne s'y
// raccorde pas encore. Un document qui s'annoncerait « FACTURE » laisserait
// croire au commerçant qu'il est en règle : 100 000 F d'amende par facture.
export const LIBELLE_DOC = {
  devis: "DEVIS",
  facture: "BON DE VENTE",
  bon_livraison: "BON DE LIVRAISON",
};

// Le pluriel s'écrit, il ne se fabrique pas en collant un « S » à la fin.
// L'écran affichait « DEVISS », « BON DE VENTES » et « BON DE LIVRAISONS » :
// en français le S va sur « bons », pas sur « vente », et « devis » ne bouge
// pas. C'est le titre que le commerçant a sous les yeux en montrant son
// téléphone à un client.
export const PLURIEL_DOC = {
  devis: "DEVIS",
  facture: "BONS DE VENTE",
  bon_livraison: "BONS DE LIVRAISON",
};

// La mention « Ce document n'est pas une facture normalisée électronique »
// a été retirée le 11 déc. 2026, à la demande du patron. Elle répondait à
// une question que la clientèle ne pose pas : on vend une bougie et un pneu
// à un motocycliste, pas à une entreprise qui déduit la TVA. Elle occupait
// le bas de chaque papier pour avertir d'un risque que le client ne court
// pas.
//
// La protection légale, elle, N'A PAS BOUGÉ : elle tient au titre imprimé,
// « BON DE VENTE », jamais « FACTURE » (voir LIBELLE_DOC ci-dessus). C'est
// le mot « facture » qui expose à l'amende, pas l'absence d'avertissement.
// Ce titre est désormais le SEUL garde-fou : d'où les tests qui le
// verrouillent (documents.libelle.test.js).

// Document imprimable A4 (impression → enregistrer en PDF)
/* `partager` est fourni par l'écran appelant, jamais importé ici :
   imageDocument.js a besoin de LIBELLE_DOC, et l'importer en retour
   créerait un cycle. */
export const imprimerDocument = (doc, boutique, { partager = null } = {}) => {
  const titre = LIBELLE_DOC[doc.type] || "DOCUMENT";
  const avecPrix = doc.type !== "bon_livraison";
  const w = window.open("", "_blank", "width=800,height=900");
  // Fenetre refusee par le telephone : on le dit au lieu de planter
  // sur la ligne suivante. ouvrirImpression le faisait deja, pas les autres.
  if (!w || !w.document) return BLOQUEE;

  const lignesHTML = (doc.lignes || []).map((l, i) => `
    <tr>
      <td>${i + 1}</td>
      <td>${esc(l.nom)}</td>
      <td style="text-align:center">${l.qte}</td>
      ${avecPrix ? `<td style="text-align:right">${fmt(l.pu)}</td><td style="text-align:right">${fmt(l.qte * l.pu)}</td>` : ""}
    </tr>`).join("");

  /* ON N'AFFICHE QUE LES LIGNES QUI APPRENNENT QUELQUE CHOSE.
     Signalé par le patron, photo d'un bon de vente imprimé à l'appui :
     « Sous-total 8 496 F · Total HT 8 496 F · TOTAL 8 496 F » — trois
     fois le même nombre. Sans remise, un sous-total ne dit rien de plus
     que le total ; sans TVA, un « total HT » n'a pas de sens, et il est
     même contradictoire sur un document qui ne peut pas justifier de
     déduction de TVA.
     Même règle que sur l'image envoyée par WhatsApp : les deux doivent
     montrer la même chose au même client. */
  const totaux = avecPrix ? `
    <div class="totaux">
      <table>
        ${doc.remise > 0 ? `
        <tr><td>Sous-total</td><td>${fmt((doc.total_ht || 0) + (doc.remise || 0))}</td></tr>
        <tr><td>Remise</td><td>-${fmt(doc.remise)}</td></tr>` : ""}
        ${doc.taux_tva > 0 ? `
        <tr><td>Total HT</td><td>${fmt(doc.total_ht)}</td></tr>
        <tr><td>TVA (${doc.taux_tva}%)</td><td>${fmt((doc.total_ttc || 0) - (doc.total_ht || 0))}</td></tr>` : ""}
        <tr class="grand"><td>TOTAL ${doc.taux_tva > 0 ? "TTC" : ""}</td><td>${fmt(doc.total_ttc)}</td></tr>
      </table>
    </div>` : "";

  w.document.write(`<html><head><title>${esc(titre)} ${esc(doc.numero || "")}</title><style>
    body{font-family:Arial,sans-serif;color:#222;max-width:720px;margin:auto;padding:30px}
    .top{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #1FD08A;padding-bottom:16px;margin-bottom:6px}
    .logo{width:54px;height:54px;border-radius:50%;border:2px solid #1FD08A;display:flex;align-items:center;justify-content:center;font-size:26px;font-weight:bold;color:#1FD08A;float:left;margin-right:12px}
    .bn{font-size:20px;font-weight:bold} .bv{font-size:12px;color:#666}
    .doc{text-align:right} .doc .t{font-size:26px;font-weight:bold;letter-spacing:2px;color:#1FD08A}
    .doc .n{font-size:13px;color:#444;margin-top:4px}
    .infos{display:flex;justify-content:space-between;margin:18px 0;font-size:13px}
    .infos .b{font-weight:bold;text-transform:uppercase;font-size:10px;color:#888}
    table.items{width:100%;border-collapse:collapse;margin-top:10px;font-size:13px}
    table.items th{background:#f3f3f3;text-align:left;padding:8px;font-size:11px;text-transform:uppercase}
    table.items td{padding:8px;border-bottom:1px solid #eee}
    .totaux{display:flex;justify-content:flex-end;margin-top:14px}
    .totaux table{font-size:13px} .totaux td{padding:4px 10px;text-align:right}
    .totaux td:first-child{color:#666;text-align:left}
    .totaux .grand td{font-size:16px;font-weight:bold;border-top:2px solid #222;color:#1FD08A}
    .notes{margin-top:24px;font-size:12px;color:#555;background:#f8f8f8;padding:12px;border-radius:6px}
    .foot{margin-top:30px;text-align:center;font-size:11px;color:#999;border-top:1px solid #ddd;padding-top:12px}
    .barre{position:sticky;top:0;z-index:10;display:flex;gap:8px;justify-content:space-between;align-items:center;background:#0a8a5e;color:#fff;padding:10px 14px;border-radius:10px;margin:-14px 0 18px}
    .barre button{background:#fff;color:#0a8a5e;border:none;border-radius:6px;padding:9px 14px;font-weight:bold;font-size:14px;cursor:pointer}
    @media print{.noprint{display:none!important}}
  </style></head><body>
    <div class="barre noprint">
      <button id="btn-retour" type="button">← Retour</button>
      <span style="font-weight:bold">${esc(titre)} ${esc(doc.numero || "")}</span>
      ${partager ? '<button id="btn-wa" type="button">📤 WhatsApp</button>' : ""}
      <button id="btn-imprimer" type="button">🖨️ Imprimer</button>
    </div>
    <div class="top">
      <div>${escImage(boutique?.logo) ? `<img src="${escImage(boutique.logo)}" alt="logo" style="max-width:140px;max-height:64px;object-fit:contain;float:left;margin-right:12px" />` : `<div class="logo">${esc((boutique?.nom || "G").charAt(0).toUpperCase())}</div>`}
        <div class="bn">${esc(boutique?.nom || "Ma Boutique")}${boutique?.statut_juridique ? ` <span style="font-size:12px;color:#666;font-weight:normal">(${esc(boutique.statut_juridique)})</span>` : ""}</div>
        <div class="bv">${esc(boutique?.siege || boutique?.ville || PAYS.nom)}</div>
        ${boutique?.rccm || boutique?.ncc ? `<div class="bv">${boutique?.rccm ? `RCCM : ${esc(boutique.rccm)}` : ""}${boutique?.rccm && boutique?.ncc ? " · " : ""}${boutique?.ncc ? `NCC : ${esc(boutique.ncc)}` : ""}</div>` : ""}</div>
      <div class="doc"><div class="t">${esc(titre)}</div><div class="n">N° ${esc(doc.numero || "—")}<br>Date : ${esc(doc.date || today())}
        ${doc.type === "devis" && doc.validite ? `<br>Valable jusqu'au ${esc(doc.validite)}` : ""}</div></div>
    </div>
    <div class="infos">
      <div><div class="b">Émis par</div>${esc(boutique?.nom || "")}<br>${esc(boutique?.ville || "")}</div>
      <div style="text-align:right"><div class="b">Destinataire</div>${esc(doc.client || "Client")}<br>${esc(doc.client_phone || "")}</div>
    </div>
    <table class="items"><tr><th>#</th><th>Désignation</th><th style="text-align:center">Qté</th>
      ${avecPrix ? "<th style='text-align:right'>P.U.</th><th style='text-align:right'>Total</th>" : ""}</tr>
      ${lignesHTML}</table>
    ${totaux}
    ${avecPrix && boutique?.infos_paiement ? `<div class="notes" style="background:#eefaf4;border:1px solid #bfe8d6"><b>💳 Modalités de paiement :</b> ${esc(boutique.infos_paiement)}</div>` : ""}
    ${doc.notes ? `<div class="notes"><b>Notes :</b> ${esc(doc.notes)}</div>` : ""}
    ${doc.type === "devis" ? '<div class="notes">Ce devis est valable sous réserve de disponibilité des articles. Bon pour accord : __________</div>' : ""}
    <div class="foot">Merci pour votre confiance — ${esc(boutique?.nom || "Gollam")}${boutique?.rccm ? ` · RCCM ${esc(boutique.rccm)}` : ""}${boutique?.ncc ? ` · NCC ${esc(boutique.ncc)}` : ""}</div>
  </body></html>`);
  w.document.close();
  /* Les boutons sont branches ICI, pas dans un attribut onclick :
     l'en-tete `script-src 'self'` bloque le script en ligne, et la
     fenetre about:blank herite de cette politique. */
  brancherBarre(w, { partager });

  /* PLUS D'IMPRESSION AUTOMATIQUE. Elle se déclenchait seule après 400 ms.
     C'était déjà discutable — la boîte d'impression s'ouvrait par-dessus
     une fenêtre dont on ne pouvait pas sortir, décision déjà corrigée sur
     les autres écrans — mais avec le bouton WhatsApp, c'est intenable :
     on ouvre le document pour l'envoyer, et la boîte d'impression saute
     devant. Les deux boutons sont dans la barre, le commerçant choisit. */
  if (partager) {
    w.gollamPartager = async () => {
      const bouton = w.document.getElementById("btn-wa");
      if (bouton) { bouton.disabled = true; bouton.textContent = "⏳ Préparation…"; }
      try {
        await partager();
      } finally {
        if (bouton) { bouton.disabled = false; bouton.textContent = "📤 WhatsApp"; }
      }
    };
  }

  w.focus();
};

// Résumé texte du document (partagé WhatsApp / SMS)
export const texteDocument = (doc, boutique) => {
  const titre = LIBELLE_DOC[doc.type] || "DOCUMENT";
  const avecPrix = doc.type !== "bon_livraison";
  const lignes = [
    `${titre} N° ${doc.numero || ""}`,
    `${boutique?.nom || ""} — ${boutique?.ville || ""}`,
    `${doc.date || today()}`,
    `Client : ${doc.client || "Client"}`,
    `---`,
    ...(doc.lignes || []).map(l => avecPrix ? `${l.qte}x ${l.nom} — ${fmt(l.qte * l.pu)}` : `${l.qte}x ${l.nom}`),
    `---`,
  ];
  if (avecPrix) {
    if (doc.remise > 0) lignes.push(`Remise : -${fmt(doc.remise)}`);
    if (doc.taux_tva > 0) lignes.push(`HT : ${fmt(doc.total_ht)} · TVA ${doc.taux_tva}%`);
    lignes.push(`TOTAL : ${fmt(doc.total_ttc)}`);
  }
  if (doc.type === "devis" && doc.validite) lignes.push(`Valable jusqu'au ${doc.validite}`);
  if (avecPrix && boutique?.infos_paiement) lignes.push(`💳 Paiement : ${boutique.infos_paiement}`);
  return lignes.join("\n");
};

export const envoyerDocumentWhatsApp = (doc, boutique) =>
  envoyerWhatsApp(doc.client_phone || "", texteDocument(doc, boutique));

export const envoyerDocumentSMS = (doc, boutique) =>
  envoyerSMS(doc.client_phone || "", texteDocument(doc, boutique));
