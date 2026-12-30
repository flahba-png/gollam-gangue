import { useState, useMemo } from "react";
import { C, R, TAILLES, ESP, OMBRE, fmt, MODES_PAIEMENT, todayISO } from "../theme";
import { Icone } from "../icones";
import { cleLigne, deltaStock, recalculer, verifierModif, resumeModif } from "../modifVente";
import { lignesDuGroupe } from "../catalogue";
import ProduitSelect from "./ProduitSelect";
import ChoixLigne from "./ChoixLigne";

/* ══════════════════════════════════════════════════════════════════
   CORRIGER UNE VENTE DÉJÀ ENREGISTRÉE.

   Avant cet écran, corriger une vente n'offrait que la suppression ou
   le retour. Pour ajouter une pièce oubliée : rien. C'est ce vide qui
   a poussé un vendeur à passer par un retour — et à effacer la dette
   d'un client sans le vouloir.

   DEUX RÈGLES TIENNENT TOUT L'ÉCRAN :

   1. Rien n'est enregistré sans être montré. Le bandeau du bas écrit
      ce qui va changer — pièces, total, dette — avant qu'on touche au
      bouton. On ne demande pas à quelqu'un de confirmer ce qu'il ne
      voit pas.

   2. Ce qui est impossible est dit, pas grisé en silence. Un stock
      insuffisant, un client qui a déjà versé plus que le nouveau
      total : la raison s'affiche en toutes lettres.
   ══════════════════════════════════════════════════════════════════ */

const champ = {
  width: "100%", padding: "9px 10px", background: C.surface, border: `1px solid ${C.border}`,
  borderRadius: R.champ, color: C.text, fontSize: TAILLES.texte, boxSizing: "border-box",
};

export default function ModifierVente({ vente, produits = [], jourCloture = false, onAnnuler, onEnregistrer }) {
  // Enveloppé : sans ça, `d` est un objet neuf à chaque rendu et les
  // `useMemo` qui en dépendent recalculent sans arrêt.
  const d = useMemo(() => vente?.details_facture || {}, [vente]);
  const etaitCredit = (d.type || "").includes("Crédit");

  const [lignes, setLignes] = useState(() =>
    (d.lignes || []).map(l => ({ produitId: l.produitId || null, nom: l.nom, qte: l.qte, pu: l.pu })));
  const [client, setClient] = useState(d.client || "");
  const [phone, setPhone] = useState(d.clientPhone || d.client_phone || "");
  const [remise, setRemise] = useState(d.remise || 0);
  const [credit, setCredit] = useState(etaitCredit);
  const [avance, setAvance] = useState(etaitCredit ? Math.max(0, (d.total || 0) - (d.reste || 0)) : 0);
  const [mode, setMode] = useState(vente?.mode_paiement || "especes");
  const [dateIso, setDateIso] = useState(vente?.date_iso || todayISO());
  /* 30 décembre 2026 — `ajout` gardait un NOM d'article, et l'ajout
     retrouvait la ligne par `find(x => x.nom === ajout)` : avec deux
     articles de même nom sous des marques différentes, c'était toujours
     la première qui entrait dans la vente, donc la première dont le
     stock était décompté. Il garde maintenant la LIGNE elle-même. */
  const [ajout, setAjout] = useState(null);
  // Les lignes en concurrence, le temps que le patron tranche.
  const [candidats, setCandidats] = useState([]);
  const [enCours, setEnCours] = useState(false);

  // Coût réel de chaque article, pour que la marge recalculée soit juste.
  const couts = useMemo(() => {
    const m = {};
    (produits || []).forEach(p => {
      m[cleLigne({ produitId: p.id, nom: p.nom })] = (p.prix_achat || 0) + (p.frais_unitaire || 0);
      m[cleLigne({ nom: p.nom })] = (p.prix_achat || 0) + (p.frais_unitaire || 0);
    });
    return m;
  }, [produits]);

  // Ce qu'il y a sur l'étagère aujourd'hui. `deltaStock` ne réclame que
  // le SUPPLÉMENT : ce que la vente avait déjà sorti n'est pas à redemander.
  const stockDispo = useMemo(() => {
    const m = {};
    (produits || []).forEach(p => {
      m[cleLigne({ produitId: p.id, nom: p.nom })] = p.stock || 0;
      m[cleLigne({ nom: p.nom })] = p.stock || 0;
    });
    return m;
  }, [produits]);

  const calc = useMemo(
    () => recalculer({ lignes, remise, avance: credit ? avance : 0, couts }),
    [lignes, remise, avance, credit, couts]);

  const ecarts = useMemo(() => deltaStock(d.lignes || [], lignes), [d.lignes, lignes]);

  // Ce que le client a déjà payé sur cette vente : l'avance d'origine.
  const dejaVerse = etaitCredit ? Math.max(0, (d.total || 0) - (d.reste || 0)) : (d.total || 0);

  const refus = useMemo(
    () => verifierModif({ ecarts, stockDispo, total: calc.total, dejaVerse: credit ? avance : dejaVerse }),
    [ecarts, stockDispo, calc.total, credit, avance, dejaVerse]);

  const change = useMemo(() => resumeModif(
    { lignes: d.lignes || [], total: d.total || 0, remise: d.remise || 0, client: d.client, credit: etaitCredit,
      mode_paiement: vente?.mode_paiement, date_iso: vente?.date_iso },
    { lignes, total: calc.total, remise: calc.remise, client, credit, mode_paiement: mode, date_iso: dateIso }),
    [d, vente, lignes, calc, client, credit, mode, dateIso, etaitCredit]);

  const majLigne = (i, champName, valeur) =>
    setLignes(prev => prev.map((l, k) => (k === i ? { ...l, [champName]: valeur } : l)));

  /* Le sélecteur regroupe par nom ; une vente corrigée décompte une
     LIGNE. Tant que le nom couvre plusieurs lignes, rien n'est choisi —
     sinon « Ajouter » partirait sur la première sans que la question
     ait été vue. */
  const choisirGroupe = (g) => {
    setCandidats([]);
    if (!g) { setAjout(null); return; }
    const lignes = lignesDuGroupe(g, produits || []);
    if (lignes.length <= 1) { setAjout(lignes[0] || g); return; }
    setAjout(null);
    setCandidats(lignes);
  };

  const ajouterArticle = () => {
    const p = ajout;
    if (!p) return;
    setLignes(prev => {
      const cle = cleLigne({ produitId: p.id, nom: p.nom });
      const i = prev.findIndex(l => cleLigne(l) === cle);
      if (i >= 0) return prev.map((l, k) => (k === i ? { ...l, qte: (parseInt(l.qte, 10) || 0) + 1 } : l));
      return [...prev, { produitId: p.id, nom: p.nom, qte: 1, pu: p.prix_vente || 0 }];
    });
    setAjout(null);
    setCandidats([]);
  };

  const valider = async () => {
    if (refus.length || !change.length || enCours) return;
    setEnCours(true);
    await onEnregistrer({
      lignes: calc.lignes, total: calc.total, remise: calc.remise, gain: calc.gain,
      resume: calc.resume, client: client.trim(), clientPhone: phone.trim() || null,
      credit, avance: credit ? calc.avance : 0, reste: credit ? calc.reste : 0,
      mode_paiement: mode, date_iso: dateIso, ecarts, resumeChangements: change,
    });
    setEnCours(false);
  };

  return (
    <>
      <div onClick={onAnnuler} style={{ position: "fixed", inset: 0, zIndex: 400, background: "rgba(0,0,0,0.6)" }} />
      <div style={{ position: "fixed", inset: 0, zIndex: 401, display: "flex", alignItems: "flex-end", justifyContent: "center", pointerEvents: "none" }}>
        <div style={{ pointerEvents: "auto", width: "100%", maxWidth: 480, maxHeight: "92dvh", background: C.bg,
          borderRadius: "16px 16px 0 0", boxShadow: OMBRE.haut, display: "flex", flexDirection: "column" }}>

          <div style={{ padding: `${ESP.md}px ${ESP.lg}px`, borderBottom: `1px solid ${C.border}`, display: "flex", alignItems: "center", gap: ESP.sm }}>
            <Icone nom="modifier" taille={18} />
            <div style={{ flex: 1, fontSize: TAILLES.moyen, fontWeight: "bold" }}>Modifier la vente</div>
            <button onClick={onAnnuler} style={{ background: "transparent", border: "none", color: C.muted, cursor: "pointer", fontSize: TAILLES.moyen }}>✕</button>
          </div>

          <div style={{ flex: 1, overflowY: "auto", padding: ESP.lg, WebkitOverflowScrolling: "touch" }}>

            {jourCloture && (
              /* On ne bloque pas — supprimer une vente d'un jour clôturé est
                 déjà possible — mais la recette de ce soir-là a été comptée
                 et signée. Le patron doit le savoir avant, pas après. */
              <div style={{ background: C.yellow + "18", border: `1px solid ${C.yellow}55`, borderRadius: R.petit,
                padding: ESP.sm, marginBottom: ESP.md, fontSize: TAILLES.petit, color: C.text, lineHeight: 1.45 }}>
                <Icone nom="alerte" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />
                La caisse de ce jour a déjà été clôturée. Si tu modifies cette vente,
                la recette de ce soir-là ne correspondra plus à ce qui a été signé.
              </div>
            )}

            <div style={{ fontSize: TAILLES.petit, color: C.muted, fontWeight: "bold", marginBottom: ESP.xs }}>ARTICLES</div>
            {lignes.map((l, i) => (
              <div key={i} style={{ background: C.surface, borderRadius: R.petit, padding: ESP.sm, marginBottom: ESP.xs }}>
                <div style={{ display: "flex", alignItems: "center", gap: ESP.sm, marginBottom: ESP.xs }}>
                  <span style={{ flex: 1, fontSize: TAILLES.texte, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.nom}</span>
                  <button onClick={() => setLignes(prev => prev.filter((_, k) => k !== i))}
                    title="Retirer cet article de la vente"
                    style={{ background: C.red + "18", color: C.red, border: "none", borderRadius: R.petit, padding: "3px 7px", fontSize: TAILLES.petit, cursor: "pointer" }}>Retirer</button>
                </div>
                <div style={{ display: "flex", gap: ESP.sm }}>
                  <label style={{ flex: 1, fontSize: TAILLES.petit, color: C.muted }}>Quantité
                    <input type="number" min="0" value={l.qte}
                      onChange={e => majLigne(i, "qte", e.target.value)} style={champ} />
                  </label>
                  <label style={{ flex: 1, fontSize: TAILLES.petit, color: C.muted }}>Prix unitaire
                    <input type="number" min="0" value={l.pu}
                      onChange={e => majLigne(i, "pu", e.target.value)} style={champ} />
                  </label>
                </div>
              </div>
            ))}

            <div style={{ display: "flex", gap: ESP.sm, margin: `${ESP.sm}px 0 ${ESP.md}px` }}>
              <div style={{ flex: 1 }}>
                <ProduitSelect produits={produits || []} value={ajout?.id || ""}
                  placeholder="+ Ajouter un article…"
                  onSelect={choisirGroupe} />
              </div>
              <button onClick={ajouterArticle} disabled={!ajout}
                style={{ padding: "0 14px", background: ajout ? C.green : C.surface, color: ajout ? "#fff" : C.muted,
                  border: ajout ? "none" : `1px solid ${C.border}`, borderRadius: R.bouton, fontWeight: "bold",
                  fontSize: TAILLES.texte, cursor: ajout ? "pointer" : "not-allowed" }}>Ajouter</button>
            </div>
            <ChoixLigne lignes={candidats}
              question="PLUSIEURS ARTICLES PORTENT CE NOM — lequel ajoutes-tu ?"
              onChoisir={(p) => { setAjout(p); setCandidats([]); }} />

            <label style={{ display: "block", fontSize: TAILLES.petit, color: C.muted, marginBottom: ESP.md }}>Remise sur la vente
              <input type="number" min="0" value={remise} onChange={e => setRemise(e.target.value)} style={champ} />
            </label>

            <div style={{ fontSize: TAILLES.petit, color: C.muted, fontWeight: "bold", marginBottom: ESP.xs }}>CLIENT</div>
            <input value={client} onChange={e => setClient(e.target.value)} placeholder="Nom du client" style={{ ...champ, marginBottom: ESP.xs }} />
            <input value={phone} onChange={e => setPhone(e.target.value)} placeholder="Numéro (facultatif)" style={{ ...champ, marginBottom: ESP.md }} />

            <div style={{ display: "flex", gap: ESP.sm, marginBottom: ESP.md }}>
              {[{ v: false, t: "Comptant" }, { v: true, t: "À crédit" }].map(o => (
                <button key={o.t} onClick={() => setCredit(o.v)}
                  style={{ flex: 1, minHeight: 42, background: credit === o.v ? C.green : C.surface,
                    color: credit === o.v ? "#fff" : C.text, border: credit === o.v ? "none" : `1px solid ${C.border}`,
                    borderRadius: R.bouton, fontSize: TAILLES.texte, fontWeight: credit === o.v ? "bold" : 500, cursor: "pointer" }}>
                  {o.t}
                </button>
              ))}
            </div>

            {credit && (
              <label style={{ display: "block", fontSize: TAILLES.petit, color: C.muted, marginBottom: ESP.md }}>Avance déjà versée
                <input type="number" min="0" value={avance} onChange={e => setAvance(e.target.value)} style={champ} />
              </label>
            )}

            <label style={{ display: "block", fontSize: TAILLES.petit, color: C.muted, marginBottom: ESP.md }}>Mode de paiement
              <select value={mode} onChange={e => setMode(e.target.value)} style={champ}>
                {MODES_PAIEMENT.map(m => <option key={m.id} value={m.id}>{m.emoji} {m.label}</option>)}
              </select>
            </label>

            <label style={{ display: "block", fontSize: TAILLES.petit, color: C.muted, marginBottom: ESP.md }}>Date de la vente
              <input type="date" value={dateIso} onChange={e => setDateIso(e.target.value)} style={champ} />
            </label>
          </div>

          {/* CE QUI VA CHANGER — toujours visible, jamais caché par le défilement. */}
          <div style={{ borderTop: `1px solid ${C.border}`, padding: ESP.lg, background: C.surface }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: TAILLES.moyen, fontWeight: "bold", marginBottom: ESP.xs }}>
              <span>Total</span>
              <span>{fmt(calc.total)}</span>
            </div>
            {credit && (
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: TAILLES.texte, color: C.red, marginBottom: ESP.xs }}>
                <span>Restera dû</span><span>{fmt(calc.reste)}</span>
              </div>
            )}

            {refus.length > 0 ? (
              <div style={{ background: C.red + "18", border: `1px solid ${C.red}55`, borderRadius: R.petit,
                padding: ESP.sm, marginTop: ESP.sm, fontSize: TAILLES.petit, color: C.text, lineHeight: 1.5 }}>
                {refus.map((r, i) => <div key={i}>• {r}</div>)}
              </div>
            ) : change.length > 0 ? (
              <div style={{ fontSize: TAILLES.petit, color: C.muted, marginTop: ESP.sm, lineHeight: 1.5 }}>
                <strong style={{ color: C.text }}>Ce qui va changer :</strong> {change.join(" · ")}
              </div>
            ) : (
              <div style={{ fontSize: TAILLES.petit, color: C.muted, marginTop: ESP.sm }}>Rien n'a encore changé.</div>
            )}

            <div style={{ display: "flex", gap: ESP.sm, marginTop: ESP.md }}>
              <button onClick={valider} disabled={refus.length > 0 || change.length === 0 || enCours}
                style={{ flex: 1, minHeight: 48, background: (refus.length || !change.length || enCours) ? C.surface2 : C.green,
                  color: (refus.length || !change.length || enCours) ? C.muted : "#fff",
                  border: (refus.length || !change.length || enCours) ? `1px solid ${C.border}` : "none",
                  borderRadius: R.bouton, fontSize: TAILLES.texte, fontWeight: "bold",
                  cursor: (refus.length || !change.length || enCours) ? "not-allowed" : "pointer" }}>
                {enCours ? "Enregistrement…" : "Enregistrer la correction"}
              </button>
              <button onClick={onAnnuler} disabled={enCours}
                style={{ padding: "0 18px", minHeight: 48, background: "transparent", color: C.muted,
                  border: `1px solid ${C.border}`, borderRadius: R.bouton, fontSize: TAILLES.texte, cursor: "pointer" }}>
                Annuler
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
