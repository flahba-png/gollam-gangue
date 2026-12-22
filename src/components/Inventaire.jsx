import { useState } from "react";
import { C, fmt, heure, todayISO , styleCarte} from "../theme";
import { Icone } from "../icones";
import { t } from "../i18n";
import { supabase } from "../supabase";
import { imprimerBonInventaire } from "../bonInventaire";
import { BLOQUEE } from "../impression";

const MOTIFS = [
  { id: "comptage", label: "Recomptage" },
  { id: "casse", label: "Casse" },
  { id: "vol", label: "Vol / perte" },
  { id: "erreur", label: "Erreur de saisie" },
];

export default function Inventaire({ produits, boutiqueActive, monNom, onRefresh, onStatut }) {
  const [recherche, setRecherche] = useState("");
  const [comptes, setComptes] = useState({}); // id -> borne
  const [motifs, setMotifs] = useState({});   // id -> motif
  const [enCours, setEnCours] = useState(false);
  /* FAUX PAR DÉFAUT, ET C'EST LE POINT. Voir bonInventaire.js : une
     feuille qui porte le chiffre attendu fait confirmer au lieu de
     compter, et l'inventaire ne mesure plus rien. */
  const [avecTheorique, setAvecTheorique] = useState(false);

  const imprimer = () => {
    const r = imprimerBonInventaire({
      produits: filtres, boutique: boutiqueActive, avecTheorique,
    });
    if (r === BLOQUEE) {
      onStatut("⚠️ Le navigateur a bloqué la fenêtre d'impression. Autorise les fenêtres pour ce site.");
    }
  };

  const filtres = produits.filter(p => !recherche || p.nom?.toLowerCase().includes(recherche.toLowerCase()));

  // Lignes effectivement modifiées
  const ajustements = produits
    .map(p => ({ p, compte: comptes[p.id] }))
    .filter(({ p, compte }) => compte !== undefined && compte !== "" && (parseInt(compte) || 0) !== (p.stock || 0))
    .map(({ p, compte }) => {
      const borne = Math.max(0, parseInt(compte) || 0);
      return { p, compte: borne, ecart: borne - (p.stock || 0), motif: motifs[p.id] || "comptage" };
    });

  const valeurEcart = ajustements.reduce((s, a) => s + a.ecart * ((a.p.prix_achat || 0) + (a.p.frais_unitaire || 0)), 0);

  const valider = async () => {
    if (ajustements.length === 0) { onStatut("⚠️ Aucun écart à enregistrer."); return; }
    setEnCours(true);
    const rates = [];
    for (const a of ajustements) {
      const { error: errStock } = await supabase.from("produits").update({ stock: a.compte }).eq("id", a.p.id);
      if (errStock) { rates.push(`${a.p.nom} (stock non modifié)`); continue; }
      const motifLabel = MOTIFS.find(m => m.id === a.motif)?.label || a.motif;
      const { error: errLog } = await supabase.from("historique").insert({
        boutique_id: boutiqueActive.id, heure: heure(), date_iso: todayISO(),
        texte: `📋 Inventaire ${a.p.nom} : ${a.p.stock || 0} → ${a.compte} (${a.ecart > 0 ? "+" : ""}${a.ecart}, ${motifLabel})`,
        type: "inventaire", montant: 0, benefice_etabli: 0, vendeur_nom: monNom,
        details_facture: { article: a.p.nom, ecart: a.ecart, motif: motifLabel, type: "Inventaire" },
      });
      // Le stock est déjà corrigé ici : si la ligne d'historique rate, il faut
      // le dire, sinon l'ajustement devient invisible dans le journal.
      if (errLog) rates.push(`${a.p.nom} (stock corrigé mais non inscrit au journal)`);
    }
    setEnCours(false);
    setComptes({}); setMotifs({});
    if (rates.length > 0) {
      onStatut(`⚠️ Inventaire partiellement enregistré. À vérifier : ${rates.join(", ")}.`);
    } else {
      onStatut(`✅ Inventaire validé : ${ajustements.length} ajustement(s).`);
    }
    onRefresh();
  };

  return (
    <div style={{ padding: "0 12px 12px" }}>
      <div style={{ marginBottom: 12 }}>
        <input type="text" placeholder="Filtrer un produit…" value={recherche} onChange={e => setRecherche(e.target.value)}
          style={{ width: "100%", padding: "10px 14px", background: C.surface, border: `1px solid ${C.border}`, borderRadius: 8, color: C.text, fontSize: 13, boxSizing: "border-box" }} />
      </div>

      {/* LA FEUILLE À EMPORTER DANS LES RAYONS.

          L'écran suppose qu'on tape pendant qu'on compte — debout, le
          téléphone dans une main et les cartons dans l'autre. Sur le
          terrain on compte au stylo, puis on ressaisit au calme. */}
      <div style={{ ...styleCarte(), padding: 14, marginBottom: 12 }}>
        <div style={{ color: C.muted, fontWeight: "bold", fontSize: 11, marginBottom: 8 }}>
          <Icone nom="imprimer" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />
          COMPTER SUR PAPIER
        </div>
        <div style={{ fontSize: 12, color: C.muted, marginBottom: 10 }}>
          Une feuille par rayon, à remplir au stylo. {filtres.length} article(s),
          rangés par catégorie.
        </div>
        <label style={{ display: "flex", gap: 8, alignItems: "flex-start",
          fontSize: 12, color: C.text, marginBottom: 10, cursor: "pointer" }}>
          <input type="checkbox" checked={avecTheorique}
            onChange={e => setAvecTheorique(e.target.checked)}
            aria-label="Imprimer aussi le stock attendu" style={{ marginTop: 2 }} />
          <span>
            Imprimer aussi le stock attendu
            <span style={{ display: "block", color: C.muted, fontSize: 11, marginTop: 2 }}>
              Déconseillé : celui qui compte verra le chiffre avant de compter,
              et aura tendance à le recopier au lieu de compter vraiment.
            </span>
          </span>
        </label>
        <button onClick={imprimer} disabled={filtres.length === 0}
          style={{ width: "100%", padding: "11px 14px", borderRadius: 8, border: "none",
            background: filtres.length === 0 ? C.border : C.green,
            color: filtres.length === 0 ? C.muted : "#fff",
            fontSize: 13, fontWeight: 600,
            cursor: filtres.length === 0 ? "default" : "pointer" }}>
          Imprimer le bon d&apos;inventaire
        </button>
      </div>

      <div style={{ ...styleCarte(), padding: 14, marginBottom: 12 }}>
        <div style={{ color: C.muted, fontWeight: "bold", fontSize: 11, marginBottom: 10 }}><Icone nom="inventaire" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />{t("inventaire_physique").toUpperCase()}</div>
        {filtres.length === 0 && <div style={{ color: C.muted, fontSize: 12, fontStyle: "italic" }}>Aucun produit.</div>}
        {filtres.map(p => {
          const compte = comptes[p.id];
          const ecart = compte !== undefined && compte !== "" ? (parseInt(compte) || 0) - (p.stock || 0) : null;
          return (
            <div key={p.id} style={{ padding: "8px 0", borderBottom: `1px solid ${C.border}` }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <div style={{ color: C.text, fontSize: 13 }}>{p.nom}</div>
                  <div style={{ color: C.muted, fontSize: 11 }}>{t("theorique")} : {p.stock || 0} u</div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  {ecart !== null && ecart !== 0 && (
                    <span style={{ color: ecart > 0 ? C.green : C.red, fontSize: 11, fontWeight: "bold" }}>{ecart > 0 ? "+" : ""}{ecart}</span>
                  )}
                  <input type="number" inputMode="numeric" placeholder="borne" value={compte ?? ""}
                    onChange={e => setComptes(prev => ({ ...prev, [p.id]: e.target.value }))}
                    style={{ width: 64, padding: "6px", background: C.surface2, border: `1px solid ${ecart ? (ecart > 0 ? C.green : C.red) : C.border}`, borderRadius: 6, color: C.text, fontSize: 12, textAlign: "center" }} />
                </div>
              </div>
              {ecart !== null && ecart !== 0 && (
                <select value={motifs[p.id] || "comptage"} onChange={e => setMotifs(prev => ({ ...prev, [p.id]: e.target.value }))}
                  style={{ width: "100%", marginTop: 6, padding: "6px 8px", background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 6, color: C.text, fontSize: 11 }}>
                  {MOTIFS.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
                </select>
              )}
            </div>
          );
        })}
      </div>

      {/* RÉSUMÉ + VALIDATION */}
      <div style={{ background: C.surface, borderRadius: 8, border: `1px solid ${ajustements.length ? C.yellow : C.border}55`, padding: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4 }}>
          <span style={{ color: C.muted }}>Ajustements</span>
          <span style={{ color: C.text, fontWeight: "bold" }}>{ajustements.length}</span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 10 }}>
          <span style={{ color: C.muted }}>Impact valeur stock</span>
          <span style={{ color: valeurEcart < 0 ? C.red : C.green, fontWeight: "bold" }}>{valeurEcart > 0 ? "+" : ""}{fmt(valeurEcart)}</span>
        </div>
        <button onClick={valider} disabled={enCours || ajustements.length === 0}
          style={{ width: "100%", padding: 12, background: (enCours || ajustements.length === 0) ? C.muted : C.green, color: C.bg, border: "none", borderRadius: 8, fontWeight: "bold", fontSize: 14, cursor: "pointer" }}>
          {enCours ? "…" : <><Icone nom="valide" taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />Valider l'inventaire</>}
        </button>
      </div>
    </div>
  );
}
