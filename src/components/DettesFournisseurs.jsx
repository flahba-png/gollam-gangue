import { useState, useEffect, useCallback, useMemo } from "react";
import { C, fmt, today, todayISO, heure, envoyerWhatsApp, appeler , styleCarte} from "../theme";
import { Icone } from "../icones";
import ChoixMode from "./ChoixMode";
import { imprimerRecuPaiement, envoyerRecuPaiementWhatsApp, SENS_FOURNISSEUR } from "../recuPaiement";
import { BLOQUEE } from "../impression";
import { TYPE_PAIEMENT_FOURNISSEUR } from "../caisse";
import { BandeCompteurs } from "./Compteurs";
import { supabase } from "../supabase";
import { msgErreur } from "../erreurs";
import { estIndisponible } from "../fallback";

/* Ce que la boutique DOIT à ses fournisseurs (miroir des crédits clients).
   Sert à connaître sa trésorerie réelle : encaissements attendus − dettes à payer.

   TOUTES LES BOUTIQUES D'UN COUP.

   Jusqu'au 21 déc. 2026, cet écran répondait « Choisis une boutique précise »
   dès qu'on se mettait en vue globale. Un patron à trois boutiques ne pouvait
   donc pas savoir combien il devait EN TOUT : il entrait dans chaque boutique
   et additionnait de tête. Le patron l'a vu chez un concurrent, où chaque
   liste porte un filtre « toutes les boutiques » qui marche.

   LA RÈGLE ICI : EN GLOBAL ON LIT, ON N'ÉCRIT PAS. Enregistrer une dette,
   payer ou supprimer demande de savoir DANS QUELLE boutique on agit ;
   proposer ces gestes sans boutique choisie, c'est fabriquer l'erreur. On
   voit l'ensemble, on entre dans la boutique pour agir. */
export default function DettesFournisseurs({ boutiqueId, boutique, boutiqueIds = null, nomsBoutiques = {}, fournisseurs = [], monNom, onStatut }) {
  const estGlobal = Array.isArray(boutiqueIds) && boutiqueIds.length > 0;
  const idsLus = estGlobal ? boutiqueIds : (boutiqueId ? [boutiqueId] : []);
  const cleIds = idsLus.join(",");
  const [dettes, setDettes] = useState([]);
  const [creation, setCreation] = useState(false);
  const [fournisseurId, setFournisseurId] = useState("");
  const [nomLibre, setNomLibre] = useState("");
  const [description, setDescription] = useState("");
  const [montant, setMontant] = useState("");
  const [avance, setAvance] = useState("");
  const [echeance, setEcheance] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [paiements, setPaiements] = useState({}); // id -> montant saisi

  /* `cleIds` et non `idsLus` dans les dépendances : un tableau neuf à chaque
     rendu relancerait la lecture en boucle. La chaîne, elle, ne change que
     quand les boutiques changent vraiment. */
  const charger = useCallback(async () => {
    const ids = cleIds ? cleIds.split(",") : [];
    if (ids.length === 0) { setDettes([]); return; }
    const { data, error } = await supabase.from("dettes_fournisseurs").select("*")
      .in("boutique_id", ids).gt("reste_a_payer", 0).order("echeance", { nullsFirst: false });
    if (error) { setDettes([]); return; }
    setDettes(data || []);
  }, [cleIds]);
  useEffect(() => { charger(); }, [charger]);

  const totalDu = useMemo(() => dettes.reduce((s, d) => s + (d.reste_a_payer || 0), 0), [dettes]);
  const enRetard = useMemo(() => dettes.filter(d => d.echeance && d.echeance < todayISO()), [dettes]);

  /* LE TOTAL NE SUFFIT PAS. « Je dois 4 millions » ne dit pas quoi faire ;
     « 3 millions sur la boutique du marché » dit où aller. */
  const parBoutique = useMemo(() => {
    if (!estGlobal) return [];
    const m = new Map();
    dettes.forEach(d => {
      const cle = String(d.boutique_id);
      m.set(cle, (m.get(cle) || 0) + (d.reste_a_payer || 0));
    });
    return [...m.entries()]
      .map(([id, montant]) => ({ id, montant, nom: nomsBoutiques[id] || "Boutique" }))
      .sort((a, b) => b.montant - a.montant);
  }, [dettes, estGlobal, nomsBoutiques]);

  const enregistrer = async () => {
    const f = fournisseurs.find(x => String(x.id) === fournisseurId);
    const nomF = f?.nom || nomLibre.trim();
    const tot = parseInt(montant) || 0;
    const av = Math.min(Math.max(0, parseInt(avance) || 0), tot);
    if (!nomF) { onStatut("⚠️ Indique le fournisseur."); return; }
    if (tot <= 0) { onStatut("⚠️ Montant invalide."); return; }
    setEnCours(true);
    const { error } = await supabase.from("dettes_fournisseurs").insert({
      boutique_id: boutiqueId, fournisseur_id: f?.id || null, fournisseur_nom: nomF,
      description: description.trim() || null, total: tot, paye: av, reste_a_payer: tot - av,
      echeance: echeance || null, date: today(), cree_par: monNom,
    });
    setEnCours(false);
    if (error) {
      onStatut(estIndisponible(error)
        ? "⚠️ Mise à jour de la base requise (migration 39) pour enregistrer les dettes fournisseurs."
        : msgErreur(error));
      return;
    }
    setCreation(false); setFournisseurId(""); setNomLibre(""); setDescription(""); setMontant(""); setAvance(""); setEcheance("");
    onStatut(`✅ Dette enregistrée : ${fmt(tot - av)} dû à ${nomF}.`);
    charger();
  };

  /* LE MODE DU RÈGLEMENT — 23 déc. 2026, demandé par le patron :
     « dans tous les côtés de paiement ». Un mode par dette, pas un pour
     l'écran : on règle rarement deux fournisseurs par le même canal. */
  const [modesPaie, setModesPaie] = useState({});

  /* LE REÇU DU RÈGLEMENT. Côté fournisseur, c'est la boutique qui PAIE :
     le papier sert à prouver au fournisseur qu'il a été réglé, et à
     garder la preuve que le commerçant a payé. Le sens est porté par
     SENS_FOURNISSEUR — voir recuPaiement.js, où se trompe de sens
     signifie prouver le contraire de ce qui s'est passé. */
  const [recu, setRecu] = useState(null);
  const modeDe = (id) => modesPaie[id] || "especes";

  const payer = async (d) => {
    const m = parseInt(paiements[d.id]) || 0;
    if (m <= 0) { onStatut("⚠️ Entre un montant."); return; }
    if (m > d.reste_a_payer) { onStatut(`⚠️ Dépasse la dette (${fmt(d.reste_a_payer)}).`); return; }
    const reste = d.reste_a_payer - m;
    const { error } = await supabase.from("dettes_fournisseurs")
      .update({ paye: (d.paye || 0) + m, reste_a_payer: reste }).eq("id", d.id);
    if (error) { onStatut(msgErreur(error)); return; }

    /* L'ARGENT QUI SORT DOIT LAISSER UNE TRACE — ajouté le 23 déc. 2026.

       Vérifié sur les données réelles du patron : 4 020 000 F versés à
       ses fournisseurs d'après cette table, ZÉRO trace dans
       l'historique. L'argent sortait du commerce sans exister nulle
       part, et sa clôture lui annonçait d'autant plus de manque.

       POURQUOI PAS UN TYPE « DÉPENSE ». Le bénéfice se calcule
       `marge - depenses`, et la marge a DÉJÀ déduit le prix d'achat des
       articles vendus. Enregistrer ce versement en dépense soustrairait
       deux fois le coût de la même marchandise — 4 millions de bénéfice
       en moins, pour une correction censée aider.

       Un paiement fournisseur est un MOUVEMENT DE CAISSE, pas une
       charge : la charge a été comptée à la vente. Voir caisse.js.

       L'ÉCRITURE VIENT APRÈS la mise à jour de la dette, et son échec
       ne l'annule pas : mieux vaut une dette juste avec une trace
       manquante — qu'on signale — qu'un paiement perdu des deux côtés. */
    const { error: errTrace } = await supabase.from("historique").insert({
      boutique_id: boutiqueId,
      heure: heure(),
      /* ISO, PAS LE FORMAT FRANÇAIS. La clôture filtre sur
         `h.date_iso !== dateF` où dateF est en aaaa-mm-jj : un
         « 23/12/2026 » ne correspondrait à aucun jour, et la sortie de
         caisse n'apparaîtrait jamais — le bug qu'on corrige, revenu par
         la petite porte. */
      date_iso: todayISO(),
      texte: `🏭 Paiement fournisseur : ${d.fournisseur_nom}`,
      type: TYPE_PAIEMENT_FOURNISSEUR,
      montant: m,
      mode_paiement: modeDe(d.id),
      benefice_etabli: 0,
      vendeur_nom: monNom,
      details_facture: {
        fournisseur: d.fournisseur_nom,
        description: d.description || null,
        reste_apres: reste,
      },
    });
    if (errTrace) {
      onStatut(`⚠️ ${fmt(m)} enregistré sur la dette de ${d.fournisseur_nom}, MAIS la sortie de caisse n'a PAS été notée (${errTrace.message}). Ta clôture de ce soir attendra ${fmt(m)} de trop : note-le comme dépense sur l'écran Vente.`);
      setPaiements(p => ({ ...p, [d.id]: "" }));
      charger();
      return;
    }

    setRecu({
      sens: SENS_FOURNISSEUR,
      nom: d.fournisseur_nom,
      telephone: telDe(d),
      montant: m,
      mode: modeDe(d.id),
      reste,
      motif: d.description || null,
      id: d.id,
      heure: heure(),
      vendeur: monNom,
    });

    setPaiements(p => ({ ...p, [d.id]: "" }));
    onStatut(reste === 0 ? `✅ Dette envers ${d.fournisseur_nom} soldée.` : `✅ ${fmt(m)} payé à ${d.fournisseur_nom}, reste ${fmt(reste)}.`);
    charger();
  };

  const supprimer = async (d) => {
    if (!confirm(`Supprimer la dette envers ${d.fournisseur_nom} ?`)) return;
    const { error } = await supabase.from("dettes_fournisseurs").delete().eq("id", d.id);
    if (error) { onStatut(`❌ La dette envers ${d.fournisseur_nom} n'a pas pu être supprimée (${error.message}). Elle est toujours là.`); return; }
    charger();
  };

  const telDe = (d) => fournisseurs.find(f => f.id === d.fournisseur_id)?.telephone || "";

  const fournisseursDus = useMemo(
    () => new Set(dettes.map(d => (d.fournisseur_nom || "").toLowerCase())).size, [dettes]);

  return (
    <div style={{ padding: "0 12px 12px" }}>
      <BandeCompteurs
        tuiles={[
          { libelle: "FOURNISSEURS", valeur: fournisseursDus, couleur: C.text },
          { libelle: "DETTES", valeur: dettes.length, couleur: C.text },
          { libelle: "EN RETARD", valeur: enRetard.length, couleur: enRetard.length > 0 ? C.red : C.green },
        ]} />

      {/* TOTAL DÛ */}
      <div style={{ background: C.surface, borderRadius: 10, border: `1px solid ${totalDu > 0 ? C.red + "55" : C.border}`, padding: 14, marginBottom: 10 }}>
        <div style={{ fontSize: 11, color: C.muted, fontWeight: "bold", letterSpacing: 0.5 }}><Icone nom="dettes_fourn" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />CE QUE JE DOIS À MES FOURNISSEURS</div>
        <div style={{ fontSize: 24, fontWeight: "bold", color: totalDu > 0 ? C.red : C.green, marginTop: 4 }}>{fmt(totalDu)}</div>
        <div style={{ fontSize: 11, color: C.muted }}>
          {dettes.length} dette(s) en cours{enRetard.length > 0 ? ` · ${enRetard.length} en retard` : ""}
          {estGlobal && ` · ${parBoutique.length} boutique(s)`}
        </div>

        {estGlobal && parBoutique.length > 0 && (
          <div style={{ marginTop: 10, borderTop: `1px solid ${C.border}`, paddingTop: 8 }}>
            {parBoutique.map(b2 => (
              <div key={b2.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "3px 0", fontSize: 12 }}>
                <span style={{ color: C.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", marginRight: 8 }}>
                  <Icone nom="boutique" taille={12} style={{ verticalAlign: -2, marginRight: 5 }} />{b2.nom}
                </span>
                <strong style={{ color: C.red, flexShrink: 0 }}>{fmt(b2.montant)}</strong>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* LE REÇU DU DERNIER RÈGLEMENT. On ne l'imprime pas tout seul :
          beaucoup de règlements se font sans que le fournisseur attende
          un papier, et une fenêtre d'impression à chaque paiement serait
          insupportable. On propose, le commerçant décide. */}
      {recu && (
        <div style={{ background: C.surface, border: `1px solid ${C.green}`, borderRadius: 8, padding: 12, marginBottom: 10 }}>
          <div style={{ fontSize: 13, color: C.text, fontWeight: 600, marginBottom: 8 }}>
            🧾 Reçu — {fmt(recu.montant)} payé à {recu.nom}
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button onClick={() => {
              /* Une fenêtre refusée doit s'expliquer : sinon le
                 commerçant tape sur le bouton, rien ne se passe, et il
                 croit l'application cassée. */
              if (imprimerRecuPaiement(recu, boutique) === BLOQUEE) {
                onStatut("⚠️ Ton navigateur a bloqué la fenêtre du reçu. Autorise les fenêtres pour ce site, puis réessaie.");
              }
            }}
              style={{ flex: "1 1 120px", minHeight: 44, background: C.yellow, color: C.bg, border: "none", borderRadius: 8, fontWeight: 700, cursor: "pointer", fontSize: 13 }}>
              🖨️ Imprimer
            </button>
            <button onClick={() => {
              if (!recu.telephone) {
                onStatut(`ℹ️ ${recu.nom} n'a pas de numéro enregistré : WhatsApp va te demander de le choisir dans tes contacts.`);
              }
              envoyerRecuPaiementWhatsApp(recu, boutique, recu.telephone);
            }}
              style={{ flex: "1 1 120px", minHeight: 44, background: C.green, color: C.bg, border: "none", borderRadius: 8, fontWeight: 700, cursor: "pointer", fontSize: 13 }}>
              📲 WhatsApp
            </button>
            <button onClick={() => setRecu(null)} aria-label="Fermer le reçu"
              style={{ minHeight: 44, padding: "0 14px", background: "transparent", color: C.muted, border: `1px solid ${C.border}`, borderRadius: 8, cursor: "pointer", fontSize: 13 }}>
              ✕
            </button>
          </div>
        </div>
      )}

      {enRetard.length > 0 && (
        <div style={{ background: C.red + "18", borderRadius: 8, border: `1px solid ${C.red}44`, padding: 10, marginBottom: 10 }}>
          <div style={{ color: C.red, fontSize: 12, fontWeight: "bold" }}><Icone nom="alerte" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />{enRetard.length} échéance(s) dépassée(s) : {fmt(enRetard.reduce((s, d) => s + d.reste_a_payer, 0))}</div>
        </div>
      )}

      {estGlobal && (
        <div style={{ background: C.surface, borderRadius: 8, border: `1px solid ${C.border}`, padding: 10, marginBottom: 10, fontSize: 12, color: C.muted }}>
          <Icone nom="boutique" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />
          Vue d'ensemble. Pour enregistrer ou payer une dette, choisis la boutique en haut.
        </div>
      )}

      {estGlobal ? null : !creation ? (
        <button onClick={() => setCreation(true)}
          style={{ width: "100%", padding: 11, marginBottom: 12, background: C.green, color: C.bg, border: "none", borderRadius: 8, fontWeight: "bold", fontSize: 13, cursor: "pointer" }}>
          + Enregistrer une dette fournisseur
        </button>
      ) : (
        <div style={{ background: C.surface, borderRadius: 8, border: `1px solid ${C.green}55`, padding: 14, marginBottom: 12 }}>
          <div style={{ fontWeight: "bold", color: C.text, fontSize: 13, marginBottom: 10 }}><Icone nom="dettes_fourn" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />Nouvelle dette</div>
          <label style={lbl}>FOURNISSEUR</label>
          <select value={fournisseurId} onChange={e => setFournisseurId(e.target.value)} style={{ ...inp, width: "100%", marginBottom: 6 }}>
            <option value="">— Choisir (ou saisir ci-dessous) —</option>
            {fournisseurs.map(f => <option key={f.id} value={f.id}>{f.nom}</option>)}
          </select>
          {!fournisseurId && (
            <input value={nomLibre} onChange={e => setNomLibre(e.target.value)} placeholder="Nom du fournisseur"
              style={{ ...inp, width: "100%", marginBottom: 6 }} />
          )}
          <input value={description} onChange={e => setDescription(e.target.value)} placeholder="Objet (ex: 20 cartons de filtres)"
            style={{ ...inp, width: "100%", marginBottom: 6 }} />
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginBottom: 6 }}>
            <div><label style={lbl}>MONTANT TOTAL</label><input type="number" inputMode="numeric" value={montant} onChange={e => setMontant(e.target.value)} placeholder="0" style={inp} /></div>
            <div><label style={lbl}>DÉJÀ PAYÉ</label><input type="number" inputMode="numeric" value={avance} onChange={e => setAvance(e.target.value)} placeholder="0" style={inp} /></div>
          </div>
          <label style={lbl}>À PAYER AVANT LE (facultatif)</label>
          <input type="date" value={echeance} onChange={e => setEcheance(e.target.value)} style={{ ...inp, width: "100%", marginBottom: 10 }} />
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={() => setCreation(false)} style={{ padding: "10px 14px", background: C.surface2, color: C.muted, border: `1px solid ${C.border}`, borderRadius: 8, cursor: "pointer", fontSize: 13 }}>Annuler</button>
            <button onClick={enregistrer} disabled={enCours} style={{ flex: 1, padding: 10, background: enCours ? C.muted : C.green, color: C.bg, border: "none", borderRadius: 8, fontWeight: "bold", fontSize: 14, cursor: "pointer" }}>{enCours ? "..." : "Enregistrer"}</button>
          </div>
        </div>
      )}

      {/* LISTE DES DETTES */}
      <div style={{ ...styleCarte(), padding: 14 }}>
        <div style={{ color: C.muted, fontWeight: "bold", fontSize: 11, marginBottom: 10 }}><Icone nom="dettes_fourn" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />DETTES EN COURS ({dettes.length})</div>
        {dettes.length === 0 && <div style={{ color: C.muted, fontSize: 12, fontStyle: "italic" }}>Aucune dette fournisseur.</div>}
        {dettes.map(d => {
          const retard = d.echeance && d.echeance < todayISO();
          const tel = telDe(d);
          return (
            <div key={d.id} style={{ padding: "10px 0", borderBottom: `1px solid ${C.border}` }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ color: C.text, fontSize: 13, fontWeight: "bold" }}>{d.fournisseur_nom}</div>
                  {/* SANS LE NOM DE LA BOUTIQUE, une liste mélangée ne sert à
                      rien : on voit une dette sans savoir où aller la payer. */}
                  {estGlobal && (
                    <div style={{ color: C.muted, fontSize: 11, marginTop: 2 }}>
                      <Icone nom="boutique" taille={11} style={{ verticalAlign: -2, marginRight: 4 }} />
                      {nomsBoutiques[String(d.boutique_id)] || "Boutique"}
                    </div>
                  )}
                  <div style={{ color: C.muted, fontSize: 11 }}>{d.description || "—"}</div>
                  <div style={{ color: C.muted, fontSize: 11 }}>
                    Total {fmt(d.total)} · payé {fmt(d.paye)}
                    {d.echeance && <span style={{ color: retard ? C.red : C.muted, fontWeight: retard ? "bold" : "normal" }}> · échéance {d.echeance.split("-").reverse().join("/")}{retard ? " ⚠️" : ""}</span>}
                  </div>
                </div>
                <div style={{ textAlign: "right", flexShrink: 0, marginLeft: 8 }}>
                  <div style={{ color: C.red, fontWeight: "bold", fontSize: 14 }}>{fmt(d.reste_a_payer)}</div>
                  <div style={{ display: "flex", gap: 4, marginTop: 4, justifyContent: "flex-end" }}>
                    {tel && <button onClick={() => appeler(tel)} aria-label="Appeler" style={{ background: C.green + "18", color: C.green, border: `1px solid ${C.green}44`, borderRadius: 8, padding: "6px 10px", fontSize: 13, cursor: "pointer" }}><Icone nom="appeler" taille={16} /></button>}
                    {tel && <button onClick={() => envoyerWhatsApp(tel, `Bonjour, concernant notre dette de ${fmt(d.reste_a_payer)} (${d.description || ""}) — ${boutique?.nom || ""}.`)} aria-label="WhatsApp" style={{ background: "#25D36618", color: "#25D366", border: "1px solid #25D36644", borderRadius: 8, padding: "6px 10px", fontSize: 13, cursor: "pointer" }}><Icone nom="whatsapp" taille={16} /></button>}
                    {!estGlobal && <button onClick={() => supprimer(d)} aria-label="Supprimer" style={{ background: C.red + "18", color: C.red, border: `1px solid ${C.red}33`, borderRadius: 8, padding: "6px 10px", fontSize: 13, cursor: "pointer" }}><Icone nom="supprimer" taille={16} /></button>}
                  </div>
                </div>
              </div>
              {!estGlobal && <>
                {/* LE MODE SE CHOISIT AVANT DE PAYER. C'est lui qui dira
                    si la somme sort du tiroir ou du compte Wave — donc
                    si la clôture du soir doit la déduire des espèces. */}
                <div style={{ marginTop: 10 }}>
                  <ChoixMode valeur={modeDe(d.id)} compact titre="Payé par"
                    onChange={(m) => setModesPaie(prev => ({ ...prev, [d.id]: m }))} />
                </div>
                <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
                  <input type="number" inputMode="numeric" value={paiements[d.id] || ""} onChange={e => setPaiements(p => ({ ...p, [d.id]: e.target.value }))}
                    placeholder="Montant payé..." style={{ ...inp, flex: 1 }} />
                  <button onClick={() => payer(d)} style={{ padding: "9px 16px", minHeight: 44, background: C.green, color: C.bg, border: "none", borderRadius: 8, fontWeight: "bold", fontSize: 13, cursor: "pointer" }}>Payer</button>
                </div>
              </>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const inp = { width: "100%", minHeight: 44, padding: "10px 12px", background: "var(--surface2)", border: "1px solid var(--border)", borderRadius: 12, color: "var(--text)", fontSize: 13, boxSizing: "border-box" };
const lbl = { display: "block", fontSize: 11, color: "var(--muted)", fontWeight: 500, marginBottom: 4 };
