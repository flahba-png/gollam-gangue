import { useMemo, useState } from "react";
import { C, fmt, todayISO , styleCarte} from "../theme";
import { t } from "../i18n";
import { extraireTVA } from "../taxes";
import { Icone } from "../icones";
import { ventesParProduit, stocksDormants, caMensuel, exporterAnalyseCSV, exporterAnalysePDF, exporterJournalComptable } from "../analytics";
import { exporterSYSCOHADA } from "../compta";
import { imprimerRapportMensuel, envoyerRapportWhatsApp } from "../rapport";
import { imprimerDossierActivite } from "../dossier";
import { BORNES, resultatPeriode } from "../resultat";

const Row = ({ label, value, color, bold }) => (
  <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", fontSize: 13 }}>
    <span style={{ color: C.muted }}>{label}</span>
    <span style={{ color: color || C.text, fontWeight: bold ? "bold" : "normal" }}>{value}</span>
  </div>
);

const BarChart = ({ data, label }) => {
  const max = Math.max(...data.map(d => d.value), 1);
  return (
    <div style={{ padding: "12px 0" }}>
      <div style={{ fontSize: 11, color: C.muted, marginBottom: 8, fontWeight: "bold" }}>{label}</div>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 4, height: 80 }}>
        {data.map((d, i) => (
          <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
            <div style={{ fontSize: 11, color: C.muted }}>{d.value > 0 ? fmt(d.value) : ""}</div>
            <div style={{ width: "100%", height: `${Math.max((d.value / max) * 60, d.value > 0 ? 4 : 0)}px`, background: d.color || C.green, borderRadius: "3px 3px 0 0", transition: "height 0.3s" }} />
            <div style={{ fontSize: 11, color: C.muted, textAlign: "center" }}>{d.label}</div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default function Stats({ kpi, historique, produits, credits = [], dettesFournisseurs = 0, boutique, boutiqueActive, vueGlobale }) {
  const taux = parseFloat(boutiqueActive?.taux_tva) || 0;

  // TVA du mois courant (prix considérés TTC)
  const moisISO = todayISO().slice(0, 7);
  const caTTCmois = historique
    .filter(h => (h.type === "vente" || h.type === "retour") && (h.date_iso || "").startsWith(moisISO))
    .reduce((s, h) => s + (h.type === "retour" ? -(h.montant || 0) : (h.montant || 0)), 0);
  /* La convention vient de taxes.js : cet écran la recopiait sans lire
     le drapeau, et son « rapport fiscal » aurait contredit les documents
     du même mois. */
  const { ht: baseHT, tva: tvaCollectee } = extraireTVA(caTTCmois, taux);

  const exporterFiscal = () => {
    const lignes = [
      `Rapport fiscal ${boutique?.nom || ""} - ${moisISO}`,
      `Taux TVA;${taux}%`,
      `CA TTC;${caTTCmois}`,
      `Base HT;${baseHT}`,
      `TVA collectée;${tvaCollectee}`,
    ];
    const blob = new Blob(["﻿" + lignes.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `fiscal_${moisISO}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  const txMarge = kpi.ca > 0 ? Math.round(((kpi.margeTotal || 0) / kpi.ca) * 100) : 0;
  const nbVentes = historique.filter(h => h.type === "vente").length;

  const palmares = useMemo(
    () => ventesParProduit(historique).sort((a, b) => b.marge - a.marge),
    [historique]
  );
  // Le palmarès affiché peut se lire de deux façons, et elles ne donnent pas
  // le même gagnant : l'article qui part le plus n'est pas celui qui rapporte
  // le plus. On laisse le patron choisir au lieu de trancher à sa place.
  // `palmares` reste trié par marge : c'est lui qui nourrit la règle 80/20,
  // le PDF et le CSV, et cet ordre-là y a un sens comptable.
  const [tri, setTri] = useState("marge");
  const classement = useMemo(
    () => (tri === "unites"
      ? [...palmares].sort((a, b) => b.unites - a.unites)
      : palmares),
    [palmares, tri]
  );
  const dormants = useMemo(
    () => stocksDormants(produits, historique, 30),
    [produits, historique]
  );
  const mois = useMemo(() => caMensuel(historique, 6), [historique]);

  const capitalDormantTotal = dormants.reduce((s, p) => s + p.capitalBloque, 0);

  // Règle 80/20 : combien de produits font 80% des bénéfices
  const margeTotal = palmares.reduce((s, p) => s + p.marge, 0);
  let cumul = 0, nbVitaux = 0;
  for (const p of palmares) {
    if (cumul >= margeTotal * 0.8) break;
    cumul += p.marge;
    nbVitaux++;
  }

  const dataPDF = { kpi, palmares, dormants, mois, txMarge, capitalDormantTotal };

  /* ══════════════════════════════════════════════════════════════
     LA PÉRIODE SE CHOISIT, ET L'ARGENT SE DISTINGUE DU BÉNÉFICE.

     Deux manques signalés le 25 décembre 2026. Le premier est simple :
     tout était figé sur l'historique chargé, impossible de demander « le
     mois dernier » ni de comparer. Le second est plus profond.

     « JE GAGNE, ALORS OÙ EST L'ARGENT ? » Le bénéfice et la caisse ne
     sont pas le même nombre, et rien ne le disait. On peut afficher
     +800 000 de bénéfice avec une caisse vide — parce que la marchandise
     est partie à crédit. C'est normal, ce n'est pas une erreur, et c'est
     précisément ce qu'il faut expliquer plutôt que laisser deviner.

     LES ANCIENS CHIFFRES RESTENT AU-DESSUS, inchangés. Ils portent le
     même sens qu'hier, et les remplacer par des chiffres de période
     ferait bouger un tableau que le patron lit depuis des semaines sans
     qu'il sache pourquoi. */
  const [periode, setPeriode] = useState("mois");
  const res = useMemo(() => resultatPeriode(historique, periode), [historique, periode]);

  const lignesGagne = [
    { l: "Ventes de la période", v: res.ca },
    { l: "Marge sur la marchandise", v: res.marge },
    { l: "Dépenses", v: -res.depenses },
  ];
  const lignesArgent = [
    { l: "Encaissé", v: res.encaisse },
    { l: "Sorti (dépenses)", v: -res.sorti },
  ];

  return (
    <div style={{ padding: "0 12px 12px" }}>
      {/* INDICATEURS CLÉS */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 12 }}>
        {[
          { label: t("benefice_reel").toUpperCase(), value: `${fmt(kpi.benefice)}`, color: kpi.benefice >= 0 ? C.green : C.red, big: true },
          { label: t("taux_marge").toUpperCase(), value: `${txMarge}%`, color: txMarge > 20 ? C.green : C.yellow, big: true },
          { label: t("nb_ventes").toUpperCase(), value: nbVentes, color: C.blue },
          { label: t("panier_moyen").toUpperCase(), value: `${fmt(nbVentes > 0 ? Math.round(kpi.ca / nbVentes) : 0)}`, color: C.text },
        ].map(({ label, value, color, big }) => (
          <div key={label} style={{ background: C.surface, padding: 14, borderRadius: 8, border: `1px solid ${C.border}` }}>
            <div style={{ fontSize: 11, color: C.muted, fontWeight: "bold" }}>{label}</div>
            <div style={{ fontSize: big ? 22 : 18, fontWeight: "bold", color, marginTop: 4 }}>{value}</div>
          </div>
        ))}
      </div>

      {/* ══════════════════════════════════════════════════════════
          LE RAPPORT SUR LA PÉRIODE CHOISIE. */}
      <div style={{ ...styleCarte(), padding: 12, marginBottom: 12 }}>
        <div style={{ fontSize: 11, color: C.muted, fontWeight: "bold", marginBottom: 8 }}>
          <Icone nom="balance" taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />
          RAPPORT SUR UNE PÉRIODE
        </div>

        {/* Les périodes en pastilles, comme les filtres du Stock : le
            même geste doit se retrouver d'un écran à l'autre. */}
        <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 6, marginBottom: 10 }}>
          {Object.entries(BORNES).map(([cle, { label }]) => (
            <button key={cle} type="button" onClick={() => setPeriode(cle)}
              aria-pressed={periode === cle}
              style={{ flexShrink: 0, padding: "5px 10px", borderRadius: 14, fontSize: 11, fontWeight: "bold",
                cursor: "pointer", whiteSpace: "nowrap",
                border: `1px solid ${periode === cle ? C.blue : C.border}`,
                background: periode === cle ? C.blue + "22" : "transparent",
                color: periode === cle ? C.blue : C.muted }}>
              {label}
            </button>
          ))}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          {/* CE QUE J'AI GAGNÉ */}
          <div style={{ background: C.surface2, borderRadius: 8, padding: 10 }}>
            <div style={{ fontSize: 11, fontWeight: "bold", color: C.muted, marginBottom: 6 }}>CE QUE J'AI GAGNÉ</div>
            {lignesGagne.map(({ l, v }) => (
              <div key={l} style={{ display: "flex", justifyContent: "space-between", fontSize: 11, padding: "2px 0" }}>
                <span style={{ color: C.muted }}>{l}</span>
                <span style={{ color: v < 0 ? C.red : C.text, fontVariantNumeric: "tabular-nums" }}>{fmt(v)}</span>
              </div>
            ))}
            <div style={{ display: "flex", justifyContent: "space-between", marginTop: 6, paddingTop: 6,
              borderTop: `1px solid ${C.border}`, fontSize: 13 }}>
              <strong>Bénéfice</strong>
              <strong style={{ color: res.benefice >= 0 ? C.green : C.red }}>{fmt(res.benefice)}</strong>
            </div>
          </div>

          {/* OÙ EST L'ARGENT */}
          <div style={{ background: C.surface2, borderRadius: 8, padding: 10 }}>
            <div style={{ fontSize: 11, fontWeight: "bold", color: C.muted, marginBottom: 6 }}>OÙ EST L'ARGENT</div>
            {lignesArgent.map(({ l, v }) => (
              <div key={l} style={{ display: "flex", justifyContent: "space-between", fontSize: 11, padding: "2px 0" }}>
                <span style={{ color: C.muted }}>{l}</span>
                <span style={{ color: v < 0 ? C.red : C.text, fontVariantNumeric: "tabular-nums" }}>{fmt(v)}</span>
              </div>
            ))}
            <div style={{ display: "flex", justifyContent: "space-between", marginTop: 6, paddingTop: 6,
              borderTop: `1px solid ${C.border}`, fontSize: 13 }}>
              <strong>Resté en caisse</strong>
              <strong style={{ color: res.net >= 0 ? C.green : C.red }}>{fmt(res.net)}</strong>
            </div>
          </div>
        </div>

        {/* L'EXPLICATION DE L'ÉCART — c'est elle, la réponse à la question.

            Un chiffre sans sa cause laisse le patron face à deux nombres
            qui se contredisent. On nomme la cause principale, et on ne la
            nomme que si elle existe vraiment dans la période. */}
        {res.ecart !== 0 && (
          <div style={{ marginTop: 10, padding: 10, borderRadius: 8,
            background: C.orange + "14", border: `1px solid ${C.orange}33` }}>
            <div style={{ fontSize: 12, color: C.text, fontWeight: 700, marginBottom: 4 }}>
              Pourquoi {fmt(Math.abs(res.ecart))} d'écart entre les deux ?
            </div>
            <div style={{ fontSize: 11, color: C.muted, lineHeight: 1.5 }}>
              {res.creditAccorde > 0 && (
                <>Tu as laissé partir <b style={{ color: C.orange }}>{fmt(res.creditAccorde)}</b> de marchandise à crédit : le bénéfice est compté, l'argent est chez le client.<br /></>
              )}
              {res.versementsRecus > 0 && (
                <>Tu as reçu <b style={{ color: C.green }}>{fmt(res.versementsRecus)}</b> de versements sur d'anciennes dettes : l'argent entre, le bénéfice était déjà compté avant.<br /></>
              )}
              La marchandise que tu as achetée n'est pas dans ce tableau : elle vide la caisse sans toucher au bénéfice, parce que le stock reste une valeur.
            </div>
          </div>
        )}

        {/* ON DIT CE QU'ON IGNORE. Un rapport qui cache son trou est pire
            qu'un rapport incomplet. */}
        {res.sansDate > 0 && (
          <div style={{ marginTop: 8, fontSize: 11, color: C.muted }}>
            ⚠️ {res.sansDate} opération(s) sans date ne sont dans aucune période.
          </div>
        )}
        <div style={{ marginTop: 8, fontSize: 11, color: C.muted }}>
          {res.ventes} vente(s){res.bornes.debut ? ` · du ${res.bornes.debut} au ${res.bornes.fin}` : " · tout l'historique"}
        </div>
      </div>

      {/* BOUTONS EXPORT */}
      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        <button onClick={() => exporterAnalysePDF(dataPDF, boutique)}
          style={{ flex: 1, padding: "10px 0", background: C.red + "22", color: C.red, border: `1px solid ${C.red}44`, borderRadius: 8, fontSize: 12, fontWeight: "bold", cursor: "pointer" }}>
          <Icone nom="documents" taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />
          Export PDF
        </button>
        <button onClick={() => exporterAnalyseCSV(palmares, dormants, boutique)}
          style={{ flex: 1, padding: "10px 0", background: C.green + "22", color: C.green, border: `1px solid ${C.green}44`, borderRadius: 8, fontSize: 12, fontWeight: "bold", cursor: "pointer" }}>
          <Icone nom="stats" taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />
          Export Excel
        </button>
      </div>

      {/* EXPORT COMPTABLE : journal de tous les mouvements pour un comptable */}
      <button onClick={() => exporterJournalComptable(historique, boutique, moisISO)}
        style={{ width: "100%", padding: "10px 0", marginBottom: 8, background: C.blue + "18", color: C.blue, border: `1px solid ${C.blue}44`, borderRadius: 8, fontSize: 12, fontWeight: "bold", cursor: "pointer" }}>
        <Icone nom="balance" taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />
        Export comptable du mois (journal détaillé)
      </button>

      {/* EXPORT SYSCOHADA : écritures en partie double + balance, pour le comptable */}
      <button onClick={() => exporterSYSCOHADA(historique, boutique, moisISO)}
        style={{ width: "100%", padding: "10px 0", marginBottom: 8, background: C.purple + "18", color: C.purple, border: `1px solid ${C.purple}44`, borderRadius: 8, fontSize: 12, fontWeight: "bold", cursor: "pointer" }}>
        <Icone nom="credits" taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />
        Export SYSCOHADA du mois (journal + balance)
      </button>

      {/* DOSSIER D'ACTIVITÉ 12 MOIS : à présenter à une banque / microfinance */}
      <button onClick={() => imprimerDossierActivite(historique, credits, produits, boutique, dettesFournisseurs)}
        style={{ width: "100%", padding: "12px 0", marginBottom: 8, background: C.green, color: C.bg, border: "none", borderRadius: 8, fontSize: 13, fontWeight: "bold", cursor: "pointer" }}>
        <Icone nom="devise" taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />
        Dossier d'activité 12 mois (banque / microfinance)
      </button>

      {/* RAPPORT MENSUEL DU PATRON : PDF une page + envoi WhatsApp */}
      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        <button onClick={() => imprimerRapportMensuel(historique, credits, boutique, moisISO)}
          style={{ flex: 1.4, padding: "10px 0", background: C.yellow + "18", color: C.yellow, border: `1px solid ${C.yellow}44`, borderRadius: 8, fontSize: 12, fontWeight: "bold", cursor: "pointer" }}>
          <Icone nom="stats" taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />
          Rapport mensuel (PDF)
        </button>
        <button onClick={() => envoyerRapportWhatsApp(historique, credits, boutique, moisISO)}
          style={{ flex: 1, padding: "10px 0", background: "#25D36618", color: "#25D366", border: "1px solid #25D36644", borderRadius: 8, fontSize: 12, fontWeight: "bold", cursor: "pointer" }}>
          <Icone nom="whatsapp" taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />
          WhatsApp
        </button>
      </div>

      {/* CA MENSUEL */}
      <div style={{ ...styleCarte(), padding: 14, marginBottom: 12 }}>
        <BarChart data={mois} label="CHIFFRE D'AFFAIRES — 6 DERNIERS MOIS" />
      </div>

      {/* RÈGLE 80/20 */}
      {nbVitaux > 0 && (
        <div style={{ background: C.surface, borderRadius: 8, border: `1px solid ${C.purple}55`, padding: 14, marginBottom: 12 }}>
          <div style={{ color: C.purple, fontWeight: "bold", fontSize: 12, marginBottom: 4 }}><Icone nom="cible" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />RÈGLE 80/20</div>
          <div style={{ color: C.text, fontSize: 13 }}>
            <b>{nbVitaux}</b> produit{nbVitaux > 1 ? "s" : ""} génère{nbVitaux > 1 ? "nt" : ""} <b>80%</b> de tes bénéfices.
          </div>
          <div style={{ color: C.muted, fontSize: 11, marginTop: 4 }}>
            Concentre ton stock et ta trésorerie sur ces articles-là.
          </div>
        </div>
      )}

      {/* PALMARÈS — au choix : les plus vendus, ou les plus rentables */}
      <div style={{ ...styleCarte(), padding: 14, marginBottom: 12 }}>
        <div style={{ color: C.muted, fontWeight: "bold", fontSize: 11, marginBottom: 10 }}><Icone nom="trophee" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />{t("palmares").toUpperCase()}</div>
        <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
          {[["unites", t("plus_vendus")], ["marge", t("plus_rentables")]].map(([cle, libelle]) => (
            <button key={cle} type="button" onClick={() => setTri(cle)}
              aria-pressed={tri === cle}
              style={{ flex: 1, padding: "7px 0", borderRadius: 8, fontSize: 11, fontWeight: "bold", cursor: "pointer",
                background: tri === cle ? C.green + "22" : "transparent",
                color: tri === cle ? C.green : C.muted,
                border: `1px solid ${tri === cle ? C.green + "55" : C.border}` }}>
              {libelle}
            </button>
          ))}
        </div>
        {classement.slice(0, 8).map((p, i) => (
          <div key={p.nom} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0", borderBottom: `1px solid ${C.border}` }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 14 }}>{i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : `${i + 1}.`}</span>
              <div>
                <div style={{ color: C.text, fontSize: 13 }}>{p.nom}</div>
                <div style={{ color: C.muted, fontSize: 11 }}>{p.unites} vendu(s) · CA {fmt(p.ca)}</div>
              </div>
            </div>
            <span style={{ background: C.green + "22", color: C.green, border: `1px solid ${C.green}55`, borderRadius: 12, padding: "2px 8px", fontSize: 11, fontWeight: "bold" }}>
              +{fmt(p.marge)}
            </span>
          </div>
        ))}
        {classement.length === 0 && <div style={{ color: C.muted, fontSize: 12, fontStyle: "italic" }}>Aucune vente enregistrée pour le moment.</div>}
      </div>

      {/* STOCKS DORMANTS */}
      <div style={{ background: C.surface, borderRadius: 8, border: `1px solid ${capitalDormantTotal > 0 ? C.yellow : C.border}55`, padding: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <div style={{ color: C.yellow, fontWeight: "bold", fontSize: 11 }}><Icone nom="dormant" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />STOCKS DORMANTS (+30 jours)</div>
          {capitalDormantTotal > 0 && (
            <span style={{ color: C.red, fontSize: 11, fontWeight: "bold" }}>{fmt(capitalDormantTotal)} bloqués</span>
          )}
        </div>
        {dormants.length === 0 ? (
          <div style={{ color: C.green, fontSize: 12, fontStyle: "italic" }}><Icone nom="valide" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />Tout ton stock tourne. Aucun capital dormant.</div>
        ) : (
          dormants.slice(0, 8).map(p => (
            <div key={p.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "7px 0", borderBottom: `1px solid ${C.border}`, fontSize: 12 }}>
              <div>
                <div style={{ color: C.text }}>{p.nom}</div>
                <div style={{ color: C.muted, fontSize: 11 }}>{p.stock} u en stock · jamais vendu récemment</div>
              </div>
              <span style={{ color: C.red, fontWeight: "bold", fontSize: 12 }}>{fmt(p.capitalBloque)}</span>
            </div>
          ))
        )}
      </div>

      {/* TVA / FISCALITÉ */}
      <div style={{ ...styleCarte(), padding: 14, marginTop: 12 }}>
        <div style={{ color: C.muted, fontWeight: "bold", fontSize: 11, marginBottom: 10 }}><Icone nom="devise" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />TVA & FISCALITÉ</div>
        {/* Le RÉGLAGE du taux est parti dans Réglages → Identité sur tes
            documents, à côté du RCCM et du NCC : on ne règle pas sa TVA en
            consultant ses résultats du mois. Cet écran garde les chiffres. */}
        {!vueGlobale && (
          <div style={{ color: C.muted, fontSize: 11, marginBottom: 12, fontStyle: "italic" }}>
            Le taux se règle dans Réglages → Identité sur tes documents.
          </div>
        )}
        {taux > 0 ? (
          <>
            <div style={{ fontSize: 11, color: C.muted, marginBottom: 6 }}>MOIS EN COURS ({moisISO}) — prix TTC</div>
            <Row label="CA TTC" value={`${fmt(caTTCmois)}`} />
            <Row label="Base HT" value={`${fmt(baseHT)}`} />
            <Row label={`TVA collectée (${taux}%)`} value={`${fmt(tvaCollectee)}`} color={C.yellow} bold />
            <button onClick={exporterFiscal}
              style={{ width: "100%", marginTop: 10, padding: "9px 0", background: C.blue + "22", color: C.blue, border: `1px solid ${C.blue}44`, borderRadius: 8, fontSize: 12, fontWeight: "bold", cursor: "pointer" }}>
              <Icone nom="documents" taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />
              Exporter le rapport fiscal
            </button>
          </>
        ) : (
          <div style={{ color: C.muted, fontSize: 12, fontStyle: "italic" }}>TVA désactivée. Mets un taux (ex: 18) si tu te formalises.</div>
        )}
      </div>
    </div>
  );
}
