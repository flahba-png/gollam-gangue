import { useState, useEffect, useCallback } from "react";
import { C, fmt , styleCarte} from "../theme";
import { Icone } from "../icones";
import { supabase } from "../supabase";

// Journal des actions sensibles (lecture réservée au propriétaire via RLS).
// Fusionne journal_audit (retours) + logs_modifications (modif/suppression).
export default function Journal({ boutiqueId }) {
  const [items, setItems] = useState([]);
  const [chargement, setChargement] = useState(true);
  const [filtre, setFiltre] = useState("tous"); // tous | suppression | modification | retour

  /* UNE PANNE DE LECTURE NE DOIT PAS SE LIRE COMME UN JOURNAL VIDE.

     Trouvé le 23 déc. 2026 en répondant à « qui a accès au journal ».
     Le chargement ne prenait que `data` et jetait `error`. Résultat :
     un refus de la base, une coupure réseau ou une migration manquante
     affichaient « Aucune action enregistrée ».

     C'est le pire endroit où faire ça. Le journal sert à voir ce qui
     s'est passé : un journal vide par panne dit exactement le contraire
     de la vérité, et rassure au moment où il faudrait alerter. */
  const [erreur, setErreur] = useState("");

  const charger = useCallback(async () => {
    if (!boutiqueId) { setItems([]); setChargement(false); return; }
    setChargement(true);
    setErreur("");
    const [{ data: audit, error: eAudit }, { data: mods, error: eMods }] = await Promise.all([
      supabase.from("journal_audit").select("*").eq("boutique_id", boutiqueId).order("created_at", { ascending: false }).limit(200),
      supabase.from("logs_modifications").select("*").eq("boutique_id", boutiqueId).order("created_at", { ascending: false }).limit(200),
    ]);
    /* UNE SEULE DES DEUX TABLES QUI TOMBE SUFFIT À MENTIR : le journal
       paraîtrait complet en ayant perdu la moitié des lignes. */
    if (eAudit || eMods) {
      setErreur((eAudit || eMods).message || "lecture impossible");
      setChargement(false);
      return;
    }
    const a = (audit || []).map(r => ({ ts: r.created_at, user: r.user_nom, action: r.action, detail: resumeAudit(r) }));
    const m = (mods || []).map(r => ({ ts: r.created_at, user: r.user_nom, action: r.action, detail: resumeMod(r) }));
    setItems([...a, ...m].sort((x, y) => new Date(y.ts) - new Date(x.ts)));
    setChargement(false);
  }, [boutiqueId]);
  useEffect(() => { charger(); }, [charger]);

  const filtres = items.filter(i => filtre === "tous" || i.action === filtre);
  const fmtDate = (iso) => { try { return new Date(iso).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }); } catch { return ""; } };
  const couleur = (a) => a === "suppression" ? C.red : a === "modification" ? C.yellow : C.blue;
  const labelAction = (a) => ({ suppression: "Suppression", modification: "Modification", retour: "Retour/Avoir" }[a] || a);

  const FILTRES = [{ id: "tous", l: "Tout" }, { id: "suppression", l: "Suppressions" }, { id: "modification", l: "Modifs" }, { id: "retour", l: "Retours" }];

  return (
    <div style={{ padding: "0 12px 12px" }}>
      <div style={{ ...styleCarte(), padding: 12, marginBottom: 12 }}>
        <div style={{ color: C.text, fontSize: 13, fontWeight: "bold", marginBottom: 4 }}><Icone nom="journal" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />Journal des actions sensibles</div>
        <div style={{ color: C.muted, fontSize: 11 }}>Trace des suppressions, modifications et retours. Visible seulement par le patron, et par qui il autorise.</div>
      </div>

      {erreur && (
        /* ON DIT « ILLISIBLE », JAMAIS « VIDE ». La différence est tout :
           l'une appelle à chercher pourquoi, l'autre rassure à tort. */
        <div style={{ ...styleCarte(), padding: 12, marginBottom: 12, borderColor: C.red, background: C.red + "12" }}>
          <div style={{ color: C.red, fontSize: 13, fontWeight: "bold", marginBottom: 4 }}>
            ⚠️ Journal ILLISIBLE — ce n'est pas un journal vide
          </div>
          <div style={{ color: C.text, fontSize: 12, lineHeight: 1.45 }}>
            Des actions ont pu être enregistrées sans s'afficher ici. Ne conclus rien
            de cet écran tant qu'il est dans cet état.
          </div>
          <div style={{ color: C.muted, fontSize: 11, marginTop: 6 }}>Détail : {erreur}</div>
          <button onClick={charger}
            style={{ marginTop: 9, minHeight: 40, width: "100%", background: C.surface2, color: C.text, border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 12, cursor: "pointer" }}>
            Réessayer
          </button>
        </div>
      )}

      <div style={{ display: "flex", gap: 6, marginBottom: 12 }}>
        {FILTRES.map(f => (
          <button key={f.id} onClick={() => setFiltre(f.id)}
            style={{ flex: 1, padding: "6px 0", borderRadius: 8, fontSize: 11, fontWeight: "bold", cursor: "pointer",
              border: `1px solid ${filtre === f.id ? C.green : C.border}`, background: filtre === f.id ? C.green + "22" : "transparent", color: filtre === f.id ? C.green : C.muted }}>
            {f.l}
          </button>
        ))}
      </div>

      <div style={{ ...styleCarte(), padding: 14 }}>
        {chargement && <div style={{ color: C.muted, fontSize: 12, fontStyle: "italic" }}>Chargement…</div>}
        {!chargement && filtres.length === 0 && <div style={{ color: C.muted, fontSize: 12, fontStyle: "italic" }}>Aucune action enregistrée. (Lance bien les migrations SQL si la liste reste vide.)</div>}
        {filtres.map((it, i) => (
          <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", padding: "9px 0", borderBottom: i < filtres.length - 1 ? `1px solid ${C.border}` : "none" }}>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span style={{ fontSize: 11, fontWeight: "bold", color: couleur(it.action), background: couleur(it.action) + "18", border: `1px solid ${couleur(it.action)}44`, borderRadius: 8, padding: "1px 7px" }}>{labelAction(it.action)}</span>
                <span style={{ color: C.muted, fontSize: 11 }}>{it.user || "?"}</span>
              </div>
              <div style={{ color: C.text, fontSize: 12, marginTop: 3 }}>{it.detail}</div>
            </div>
            <span style={{ color: C.muted, fontSize: 11, flexShrink: 0, marginLeft: 8 }}>{fmtDate(it.ts)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const resumeAudit = (r) => {
  const d = r.details || {};
  if (r.action === "retour") return `Retour : ${d.resume || ""} (${fmt(d.refund || 0)} remboursé)`;
  return r.action;
};
const resumeMod = (r) => {
  const t = r.table_cible === "produits" ? "Produit" : r.table_cible === "historique" ? "Mouvement" : r.table_cible;
  const nom = r.ancienne_valeur?.nom || r.ancienne_valeur?.texte || r.cible_id;
  if (r.action === "suppression") return `${t} supprimé : ${nom}`;
  return `${t} modifié : ${nom}`;
};
