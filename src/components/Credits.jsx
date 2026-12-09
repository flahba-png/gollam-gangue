import React, { useState, useMemo } from "react";
import { C, fmt, heure, todayISO, isoVersFr, envoyerWhatsApp, ageEnJours, SEUIL_RETARD } from "../theme";
import { dateMetier } from "../operations";
import { EtatVide } from "./Etats";
import { Icone } from "../icones";
import { t } from "../i18n";
import { supabase } from "../supabase";
import { messageRelance as buildRelance, relancerWhatsApp, relancerSMS as relanceSMS } from "../relance";

export default function Credits({ credits, kpi, boutiqueId, onRefresh, onStatut, boutique }) {
  const infosDe = (c) => ({ nom: c.client, phone: c.client_phone, article: c.article, total: c.total, avance: c.avance, reste: c.reste_a_payer });
  const relancer = (c) => relancerWhatsApp(infosDe(c), boutique);
  const relancerSMS = (c) => relanceSMS(infosDe(c), boutique);

  const [montantsRembours, setMontantsRembours] = useState({});
  // Date des versements saisis sur cet écran. Un versement est de l'argent qui
  // entre en caisse : s'il tombe au mauvais jour, la recette du soir est fausse.
  const [dateVers, setDateVers] = useState(todayISO());
  const [dateOuverte, setDateOuverte] = useState(false);
  const versAutreJour = dateVers !== todayISO();

  // Créances en retard (impayées depuis +SEUIL_RETARD jours), triées par ancienneté
  const enRetard = useMemo(
    () => credits
      .filter(c => (c.reste_a_payer || 0) > 0 && ageEnJours(c) >= SEUIL_RETARD)
      .sort((a, b) => ageEnJours(b) - ageEnJours(a)),
    [credits]
  );
  const totalRetard = enRetard.reduce((s, c) => s + (c.reste_a_payer || 0), 0);

  // Relance groupée : ouvre une fenêtre WhatsApp par client en retard (avec numéro)
  const relancerTous = () => {
    const avecTel = enRetard.filter(c => c.client_phone);
    if (avecTel.length === 0) { onStatut("⚠️ Aucun client en retard n'a de numéro enregistré."); return; }
    avecTel.forEach((c, i) => setTimeout(() => envoyerWhatsApp(c.client_phone, buildRelance(infosDe(c), boutique)), i * 600));
    onStatut(`💬 ${avecTel.length} relance(s) WhatsApp ouverte(s).`);
  };

  const encaisserCredit = async (creditId) => {
    const fiche = credits.find(c => c.id === creditId);
    if (!fiche) return;
    const montant = parseInt(montantsRembours[creditId]) || 0;
    if (montant <= 0) { onStatut("⚠️ Entre un montant valide."); return; }
    if (montant > fiche.reste_a_payer) { onStatut(`⚠️ Dépasse la dette (${fmt(fiche.reste_a_payer)})`); return; }

    const nouveau = fiche.reste_a_payer - montant;

    // L'argent entre en caisse AVANT qu'on touche à la dette : si cette
    // écriture rate, rien n'a bougé et le commerçant peut simplement
    // recommencer. Sans cette vérification, l'app annonçait « versement
    // noté » même quand rien n'était enregistré.
    const { error: errHisto } = await supabase.from("historique").insert({
      boutique_id: boutiqueId,
      heure: heure(),
      date_iso: dateMetier(dateVers), // un versement de samedi tapé lundi
      texte: `💰 Versement de ${fiche.client} (${fiche.article})`,
      type: "vente",
      montant,
      benefice_etabli: 0,
      details_facture: { client: fiche.client, article: `Acompte : ${fiche.article}`, total: montant, reste: nouveau, type: nouveau === 0 ? "Solde de Compte" : "Remboursement Partiel" }
    });
    if (errHisto) {
      onStatut(`❌ Le versement n'a pas été enregistré (${errHisto.message}). Rien n'a changé, recommence.`);
      return;
    }

    const { error: errCredit } = nouveau === 0
      ? await supabase.from("credits").delete().eq("id", creditId)
      : await supabase.from("credits").update({ avance: fiche.avance + montant, reste_a_payer: nouveau }).eq("id", creditId);

    if (errCredit) {
      // Cas le plus dangereux de l'écran : le client a payé, l'argent est
      // bien compté, mais sa dette n'a pas bougé. Sans ce message, le
      // commerçant relancerait par WhatsApp un client qui a déjà payé.
      onStatut(`⚠️ Les ${fmt(montant)} sont bien comptés, MAIS la dette de ${fiche.client} `
        + `n'a pas pu être mise à jour (${errCredit.message}). Vérifie sa fiche avant de le relancer.`);
      onRefresh();
      return;
    }

    onStatut(nouveau === 0
      ? `✅ Crédit de ${fiche.client} entièrement soldé !`
      : `✅ Versement noté. Reste : ${fmt(nouveau)}`);

    setMontantsRembours(prev => ({ ...prev, [creditId]: "" }));
    onRefresh();
  };

  return (
    <div style={{ padding: "0 12px 12px" }}>
      {/* DATE DES VERSEMENTS — repliée tant qu'on encaisse aujourd'hui */}
      <div style={{ marginBottom: 10 }}>
        {!versAutreJour && !dateOuverte ? (
          <button type="button" data-puce onClick={() => setDateOuverte(true)}
            style={{ display: "flex", alignItems: "center", gap: 5, marginLeft: "auto", background: "transparent", border: "none", padding: "12px 4px", minHeight: 44, color: C.muted, fontSize: 11, cursor: "pointer" }}>
            <Icone nom="heure" taille={13} />Versements du jour<span style={{ color: C.blue, fontWeight: 600 }}>· changer</span>
          </button>
        ) : (
          <div style={{ padding: versAutreJour ? "10px 12px" : 0, borderRadius: 10, background: versAutreJour ? C.yellow + "1F" : "transparent" }}>
            <label htmlFor="date-versement" style={{ display: "block", fontSize: 11, color: versAutreJour ? C.yellow : C.muted, fontWeight: 500, marginBottom: 4 }}>
              DATE DES VERSEMENTS
            </label>
            <input id="date-versement" type="date" value={dateVers} max={todayISO()} autoFocus
              onChange={e => setDateVers(e.target.value || todayISO())}
              style={{ width: "100%", padding: "9px 12px", background: C.surface2, border: `1px solid ${versAutreJour ? C.yellow : C.border}`, borderRadius: 12, color: versAutreJour ? C.yellow : C.text, fontSize: 13, fontWeight: versAutreJour ? 600 : 400, boxSizing: "border-box", outline: "none" }} />
            {versAutreJour && (
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 6, fontSize: 11, color: C.yellow, fontWeight: 600 }}>
                <Icone nom="alerte" taille={14} />
                <span style={{ flex: 1 }}>Les versements iront au {isoVersFr(dateVers)}, pas dans la recette du jour.</span>
                <button type="button" data-puce onClick={() => { setDateVers(todayISO()); setDateOuverte(false); }}
                  style={{ background: "transparent", border: `1px solid ${C.yellow}66`, borderRadius: 999, color: C.yellow, fontSize: 10, fontWeight: 700, padding: "2px 8px", cursor: "pointer", flexShrink: 0 }}>
                  Aujourd'hui
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* RELANCES AUTOMATIQUES : clients en retard */}
      {enRetard.length > 0 && (
        <div style={{ background: C.red + "14", borderRadius: 8, border: `1px solid ${C.red}55`, padding: 14, marginBottom: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
            <div style={{ color: C.red, fontWeight: "bold", fontSize: 13 }}>
              ⏰ {enRetard.length} client(s) en retard (+{SEUIL_RETARD}j)
            </div>
            <span style={{ color: C.red, fontWeight: "bold", fontSize: 12 }}>{fmt(totalRetard)}</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 10 }}>
            {enRetard.slice(0, 4).map(c => (
              <div key={c.id} style={{ display: "flex", justifyContent: "space-between", fontSize: 12, gap: 8 }}>
                <span style={{ color: C.text, flex: 1, minWidth: 0 }}>{c.client} <span style={{ color: C.muted }}>· {ageEnJours(c)}j</span></span>
                <span style={{ color: C.red, fontWeight: "bold", flexShrink: 0, whiteSpace: "nowrap" }}>{fmt(c.reste_a_payer)}</span>
              </div>
            ))}
            {enRetard.length > 4 && <div style={{ fontSize: 11, color: C.muted, fontStyle: "italic" }}>… +{enRetard.length - 4} autres</div>}
          </div>
          <button onClick={relancerTous}
            style={{ width: "100%", padding: 9, background: "#25D366", color: "#fff", border: "none", borderRadius: 8, fontWeight: "bold", fontSize: 13, cursor: "pointer" }}>
            💬 Relancer tous les retards par WhatsApp
          </button>
        </div>
      )}

      <div style={{ background: C.surface, borderRadius: 8, border: `1px solid ${C.yellow}55`, padding: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <div style={{ color: C.yellow, fontWeight: "bold", fontSize: 13 }}>📒 {t("carnet_credits").toUpperCase()}</div>
          <span style={{ background: C.yellow + "22", color: C.yellow, border: `1px solid ${C.yellow}55`, borderRadius: 12, padding: "2px 8px", fontSize: 11, fontWeight: "bold" }}>
            {credits.length} client(s) · {fmt(kpi.dettes)}
          </span>
        </div>

        {credits.length === 0 ? (
          <EtatVide compact icone="credits" titre={t("aucune_dette")}
            detail="Les crédits apparaissent ici dès qu'une vente est enregistrée en crédit." />
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {credits.map(c => (
              <div key={c.id} style={{ background: C.surface2, padding: 14, borderRadius: 8, border: `1px solid ${C.border}` }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
                  <div>
                    <div style={{ fontWeight: "bold", color: C.text, fontSize: 14 }}>{c.client}</div>
                    <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>{c.article}</div>
                    <div style={{ fontSize: 10, color: C.muted }}>Total : {fmt(c.total)} · Avance : {fmt(c.avance)}</div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <span style={{ background: C.red + "22", color: C.red, border: `1px solid ${C.red}55`, borderRadius: 12, padding: "2px 8px", fontSize: 11, fontWeight: "bold" }}>
                      Reste : {fmt(c.reste_a_payer)}
                    </span>
                    {/* La date était en 9 px : illisible sur un téléphone, donc
                        inutile. C'est pourtant elle qui dit depuis quand on attend. */}
                    {c.date && (
                      <div style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: C.muted, marginTop: 4 }}>
                        <Icone nom="heure" taille={12} />{c.date}
                      </div>
                    )}
                    {(c.reste_a_payer || 0) > 0 && ageEnJours(c) >= SEUIL_RETARD && (
                      <div style={{ marginTop: 4, display: "inline-block", background: C.red + "22", color: C.red, border: `1px solid ${C.red}55`, borderRadius: 10, padding: "1px 7px", fontSize: 9, fontWeight: "bold" }}>
                        ⏰ {ageEnJours(c)}j de retard
                      </div>
                    )}
                  </div>
                </div>

                <div style={{ background: C.border, borderRadius: 4, height: 4, marginBottom: 10 }}>
                  <div style={{ background: C.green, borderRadius: 4, height: 4, width: `${Math.round((c.avance / c.total) * 100)}%`, transition: "width 0.3s" }} />
                </div>
                <div style={{ fontSize: 10, color: C.muted, marginBottom: 8 }}>
                  Remboursé : {Math.round((c.avance / c.total) * 100)}%
                </div>

                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <input type="number" placeholder={t("somme_recue")}
                    value={montantsRembours[c.id] || ""}
                    onChange={e => setMontantsRembours(prev => ({ ...prev, [c.id]: e.target.value }))}
                    style={{ flex: 1, padding: "7px 10px", background: C.surface, border: `1px solid ${C.border}`, borderRadius: 6, color: C.text, fontSize: 12 }} />
                  <button onClick={() => encaisserCredit(c.id)}
                    style={{ background: C.yellow, color: C.bg, border: "none", padding: "7px 14px", borderRadius: 6, fontWeight: "bold", cursor: "pointer", fontSize: 12 }}>
                    {t("encaisser")} 💰
                  </button>
                  <button onClick={() => relancer(c)} title="Relancer par WhatsApp"
                    style={{ background: "#25D366", color: "#fff", border: "none", padding: "7px 10px", borderRadius: 6, fontWeight: "bold", cursor: "pointer", fontSize: 12 }}><Icone nom="whatsapp" taille={16} /></button>
                  <button onClick={() => relancerSMS(c)} title="Relancer par SMS"
                    style={{ background: C.blue + "22", color: C.blue, border: `1px solid ${C.blue}44`, padding: "7px 10px", borderRadius: 6, fontWeight: "bold", cursor: "pointer", fontSize: 12 }}>
                    📩
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
