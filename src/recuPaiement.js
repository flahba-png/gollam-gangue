// ════════════════════════════════════════════════════════════════════
// LE REÇU D'UN RÈGLEMENT — 23 décembre 2026
// ════════════════════════════════════════════════════════════════════
//
// Le patron : « On doit pouvoir faire un reçu de paiement après un
// règlement, que ce soit côté client ou côté fournisseur. »
//
// CE N'EST PAS UN REÇU DE VENTE, et c'est tout l'intérêt. receipt.js
// imprime ce qui a été VENDU : des articles, des quantités, une TVA.
// Ici on ne prouve qu'une chose — de l'argent a changé de main — et
// surtout COMBIEN IL RESTE APRÈS. C'est le papier que le client agite
// trois mois plus tard en disant « j'ai payé ».
//
// LE SENS N'EST PAS UN DÉTAIL D'AFFICHAGE. Côté client, la boutique
// REÇOIT. Côté fournisseur, elle PAIE. Un reçu qui se trompe de sens
// prouve exactement le contraire de ce qui s'est passé — et c'est une
// pièce qu'on sort dans une dispute. D'où `sens`, obligatoire et sans
// valeur par défaut : oublier de le passer doit casser tout de suite,
// pas imprimer un papier faux.
//
// PAS DE TVA, PAS DE PRIX D'ACHAT, PAS DE MARGE. Un règlement n'est pas
// une opération commerciale : la vente a déjà eu lieu, et sa facture
// existe. Ajouter une TVA ici la compterait deux fois.
//
// JAMAIS « FACTURE ». Gollam n'imprime pas de facture homologuée DGI.
// Un reçu de versement n'en est pas une, et le mot ne doit pas y figurer.
//
// TOUT CE QUE LE COMMERÇANT A SAISI PASSE PAR esc(). La fenêtre
// d'impression tourne sur le même domaine que l'application, donc avec la
// session du patron : un nom de client contenant du HTML s'exécuterait
// avec ses droits à lui. Voir securite.js.

import { fmt, modePaiement, envoyerWhatsApp, PAYS, today, heure as maintenant } from "./theme";
import { esc, escImage } from "./securite";
import { ouvrirImpression, BLOQUEE } from "./impression";

/* Le repli du nom. SURTOUT PAS « GOLLAM » : le reçu part chez le client
   du commerçant, et Gollam n'a rien à faire sur le papier d'une autre
   entreprise. Même formulation que receipt.js et affiche.js. */
const nomDeBoutique = (boutique) => (boutique?.nom || "Ma Boutique").toUpperCase();

export const SENS_CLIENT = "client";
export const SENS_FOURNISSEUR = "fournisseur";

/* LES MOTS CHANGENT AVEC LE SENS, et ils sont réunis ici pour qu'on ne
   puisse pas en corriger un en oubliant l'autre. */
const MOTS = {
  [SENS_CLIENT]: {
    titre: "REÇU DE PAIEMENT",
    qui: "REÇU DE",
    verbe: "Reçu de",
    resteLabel: "RESTE DÛ",
    soldeMot: "SOLDÉ — plus rien à payer",
  },
  [SENS_FOURNISSEUR]: {
    titre: "REÇU DE RÈGLEMENT",
    qui: "PAYÉ À",
    verbe: "Payé à",
    resteLabel: "RESTE À PAYER",
    soldeMot: "SOLDÉ — plus rien à régler",
  },
};

/* Le numéro du reçu. On prend la fin de l'identifiant, pas un compteur :
   deux vendeurs qui encaissent en même temps, hors ligne, fabriqueraient
   deux fois le même numéro avec un compteur. */
const numeroDe = (p) => (p?.id ?? p?.numero ?? "").toString().slice(-6).toUpperCase() || "——————";

const verifier = (p) => {
  if (!p || !MOTS[p.sens]) {
    throw new Error("recuPaiement : `sens` doit valoir \"client\" ou \"fournisseur\".");
  }
};

// ── LE REÇU EN TEXTE, pour WhatsApp ─────────────────────────────────
export const genererTexteRecuPaiement = (p, boutique) => {
  verifier(p);
  const m = MOTS[p.sens];
  const reste = Math.max(0, p.reste || 0);

  return [
    `*${nomDeBoutique(boutique)}*`,
    boutique?.siege || boutique?.ville ? `${boutique.siege || boutique.ville} — ${PAYS.nom}` : PAYS.nom,
    "",
    `*${m.titre}*`,
    `N° ${numeroDe(p)}`,
    `${p.date || today()} à ${p.heure || maintenant()}`,
    "",
    `${m.verbe} : *${p.nom || "—"}*`,
    `Montant : *${fmt(p.montant)}*`,
    `Mode : ${modePaiement(p.mode).label}`,
    p.motif ? `Motif : ${p.motif}` : "",
    "",
    reste > 0 ? `${m.resteLabel} : *${fmt(reste)}*` : `✅ ${m.soldeMot}`,
    "",
    p.vendeur ? `Reçu établi par ${p.vendeur}` : "",
    "Merci.",
  ].filter(l => l !== "").join("\n");
};

export const envoyerRecuPaiementWhatsApp = (p, boutique, telephone) =>
  envoyerWhatsApp(telephone, genererTexteRecuPaiement(p, boutique));

// ── LE REÇU IMPRIMÉ, format ticket 58 mm ────────────────────────────
export const imprimerRecuPaiement = (p, boutique) => {
  verifier(p);
  const m = MOTS[p.sens];
  const mode = modePaiement(p.mode);
  const reste = Math.max(0, p.reste || 0);
  const nom = nomDeBoutique(boutique);
  const logo = escImage(boutique?.logo);

  /* DEUX EXEMPLAIRES SUR LE MÊME TICKET : un pour le client, un pour la
     boutique. Un reçu dont le commerçant ne garde pas de trace ne lui
     sert à rien le jour où on le conteste — et il n'allait pas imprimer
     deux fois. */
  const exemplaire = (pour) => `
    <div class="ex">
      <div class="h">
        ${logo
          ? `<img src="${logo}" alt="" style="max-width:110px;max-height:52px;object-fit:contain;margin:0 auto 5px;display:block" />`
          : `<div class="logo">${esc(nom.charAt(0))}</div>`}
        <div class="t">${esc(nom)}</div>
        <div class="i">${esc(boutique?.siege || boutique?.ville || "")}${(boutique?.siege || boutique?.ville) ? " — " : ""}${esc(PAYS.nom)}</div>
        ${boutique?.telephone ? `<div class="i">Tél : ${esc(boutique.telephone)}</div>` : ""}
      </div>
      <div class="tt">${esc(m.titre)}</div>
      <div class="i">N° ${esc(numeroDe(p))} &nbsp;·&nbsp; ${esc(p.date || today())} à ${esc(p.heure || maintenant())}</div>
      <div class="pour">EXEMPLAIRE ${esc(pour)}</div>
      <table>
        <tr><td>${esc(m.qui)}</td><td class="r"><b>${esc(p.nom || "—")}</b></td></tr>
        <tr><td>Mode</td><td class="r">${mode.emoji} ${esc(mode.label)}</td></tr>
        ${p.motif ? `<tr><td>Motif</td><td class="r">${esc(p.motif)}</td></tr>` : ""}
        ${p.vendeur ? `<tr><td>Établi par</td><td class="r">${esc(p.vendeur)}</td></tr>` : ""}
      </table>
      <div class="mt">${fmt(p.montant)}</div>
      <div class="reste">${reste > 0 ? `${esc(m.resteLabel)} : ${fmt(reste)}` : `✅ ${esc(m.soldeMot)}`}</div>
      <div class="sig">
        <div>Signature ${p.sens === SENS_CLIENT ? "client" : "fournisseur"}</div>
        <div>Pour ${esc(nom)}</div>
      </div>
      <div class="f">Conservez ce reçu.</div>
    </div>`;

  const w = ouvrirImpression({
    titre: `${esc(m.titre)} — ${esc(p.nom || "")}`,
    taille: "width=380,height=640",
    styles: `
    @page { size: 58mm auto; margin: 0; }
    body{font-family:'Courier New',monospace;padding:8px;width:54mm;margin:0 auto;color:#000;font-size:12px}
    .barre{margin:0 0 10px}
    .ex{padding-bottom:10px;margin-bottom:10px;border-bottom:2px dashed #000}
    .ex:last-of-type{border-bottom:none}
    .h{text-align:center;border-bottom:1px dashed #000;padding-bottom:6px;margin-bottom:6px}
    .logo{width:40px;height:40px;border-radius:50%;border:2px solid #000;line-height:36px;text-align:center;font-size:21px;font-weight:bold;margin:0 auto 5px}
    .t{font-size:15px;font-weight:bold;letter-spacing:1px}
    .i{font-size:11px;margin:2px 0;text-align:center}
    .tt{text-align:center;font-size:13px;font-weight:bold;margin:6px 0 2px;letter-spacing:1px}
    .pour{text-align:center;font-size:11px;font-weight:bold;border:1px solid #000;padding:2px;margin:6px 0}
    table{width:100%;border-collapse:collapse;margin-top:6px}
    td{padding:3px 0;border-bottom:1px dashed #ccc;font-size:11px;vertical-align:top}
    .r{text-align:right}
    .mt{font-size:19px;font-weight:bold;text-align:center;margin:8px 0 2px;letter-spacing:1px}
    .reste{text-align:center;font-size:12px;font-weight:bold;margin-bottom:6px}
    .sig{display:flex;justify-content:space-between;gap:8px;margin-top:16px;font-size:10px}
    .sig div{flex:1;border-top:1px solid #000;padding-top:3px;text-align:center}
    .f{text-align:center;margin-top:8px;font-size:10px}`,
    corps: exemplaire("CLIENT") + exemplaire("BOUTIQUE"),
  });

  /* On rend BLOQUEE à l'appelant au lieu de planter : sur un téléphone
     d'entrée de gamme, la fenêtre est parfois refusée, et le commerçant
     doit l'apprendre par un message, pas par un écran blanc. */
  return w === BLOQUEE ? BLOQUEE : w;
};
