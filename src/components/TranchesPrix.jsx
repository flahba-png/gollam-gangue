import { useState, useEffect, useCallback, useMemo } from "react";
import { C, fmt, styleCarte } from "../theme";
import { Icone } from "../icones";
import { supabase } from "../supabase";
import { msgErreur } from "../erreurs";
import { estIndisponible } from "../fallback";
import { tarifsEffectifs } from "../tarifs";

/* LES TRANCHES DE PRIX, RÉGLÉES UNE FOIS POUR TOUTES.

   Avant cet écran, les paliers se réglaient ARTICLE PAR ARTICLE : sur une
   boutique de 2 700 articles, 2 700 fois le même geste. Personne ne le
   faisait, donc les paliers restaient vides et le gros se négociait de tête
   au comptoir. Relevé le 21 déc. 2026 chez un logiciel concurrent.

   UNE TRANCHE PORTE DES POURCENTAGES, PAS DES FRANCS : le prix du gros
   n'est pas le même pour un pneu et pour un bidon.

   L'EXEMPLE EN FRANCS EST LE CŒUR DE CET ÉCRAN. Un pourcentage ne se
   visualise pas — « moins 7 % » ne dit rien à personne devant un comptoir.
   On montre donc, sous le réglage, ce que ça donne sur un VRAI article du
   stock. Le patron décide sur un prix, pas sur un taux. */
export default function TranchesPrix({ boutiqueId, produits = [], monNom, onStatut, onRefresh }) {
  const [tranches, setTranches] = useState([]);
  const [creation, setCreation] = useState(false);
  const [nom, setNom] = useState("");
  const [seuilDemi, setSeuilDemi] = useState("5");
  const [pctDemi, setPctDemi] = useState("5");
  const [seuilGros, setSeuilGros] = useState("20");
  const [pctGros, setPctGros] = useState("10");
  const [parDefaut, setParDefaut] = useState(false);
  const [enCours, setEnCours] = useState(false);

  const charger = useCallback(async () => {
    if (!boutiqueId) { setTranches([]); return; }
    const { data, error } = await supabase.from("tranches_prix").select("*")
      .eq("boutique_id", boutiqueId).order("created_at");
    if (error) {
      setTranches([]);
      if (estIndisponible(error)) onStatut?.("⚠️ Mise à jour de la base requise (migration 64) pour les tranches de prix.");
      return;
    }
    setTranches(data || []);
  }, [boutiqueId]);
  useEffect(() => { charger(); }, [charger]);

  /* L'ARTICLE TÉMOIN. On prend le plus cher des articles qui ont un prix :
     c'est celui où la remise se voit le mieux, donc celui qui permet de
     juger le réglage. Un article à 200 F ne montrerait presque rien. */
  const temoin = useMemo(() => {
    const avecPrix = (produits || []).filter(p => (parseInt(p.prix_vente) || 0) > 0);
    if (avecPrix.length === 0) return null;
    return avecPrix.reduce((a, b) => ((parseInt(b.prix_vente) || 0) > (parseInt(a.prix_vente) || 0) ? b : a));
  }, [produits]);

  // L'aperçu du formulaire en cours de saisie, recalculé à chaque frappe.
  const apercu = useMemo(() => {
    if (!temoin) return null;
    const brouillon = {
      id: "apercu", actif: true, par_defaut: true,
      seuil_demi_gros: parseInt(seuilDemi) || 0, pct_demi_gros: Number(pctDemi) || 0,
      seuil_gros: parseInt(seuilGros) || 0, pct_gros: Number(pctGros) || 0,
    };
    const nu = { prix_vente: temoin.prix_vente, nom: temoin.nom };
    return { nu, calc: tarifsEffectifs(nu, [brouillon]) };
  }, [temoin, seuilDemi, pctDemi, seuilGros, pctGros]);

  const seuilsIncoherents = (parseInt(seuilGros) || 0) > 0
    && (parseInt(seuilDemi) || 0) > 0
    && (parseInt(seuilGros) || 0) <= (parseInt(seuilDemi) || 0);

  const enregistrer = async () => {
    if (!nom.trim()) { onStatut?.("⚠️ Donne un nom à la tranche."); return; }
    if (seuilsIncoherents) { onStatut?.("⚠️ Le seuil du gros doit être au-dessus de celui du demi-gros."); return; }
    setEnCours(true);
    /* UNE SEULE TRANCHE PAR DÉFAUT. Deux rendraient le prix appliqué
       dépendant de l'ordre de lecture, donc imprévisible d'une vente à
       l'autre. On éteint l'ancienne AVANT d'écrire la nouvelle. */
    if (parDefaut) {
      await supabase.from("tranches_prix").update({ par_defaut: false })
        .eq("boutique_id", boutiqueId).eq("par_defaut", true);
    }
    const { error } = await supabase.from("tranches_prix").insert({
      boutique_id: boutiqueId, nom: nom.trim(),
      seuil_demi_gros: parseInt(seuilDemi) || 0, pct_demi_gros: Number(pctDemi) || 0,
      seuil_gros: parseInt(seuilGros) || 0, pct_gros: Number(pctGros) || 0,
      par_defaut: parDefaut, cree_par: monNom,
    });
    setEnCours(false);
    if (error) {
      onStatut?.(estIndisponible(error)
        ? "⚠️ Mise à jour de la base requise (migration 64) pour les tranches de prix."
        : msgErreur(error));
      return;
    }
    setCreation(false); setNom(""); setParDefaut(false);
    onStatut?.(`✅ Tranche « ${nom.trim()} » enregistrée.`);
    charger(); onRefresh?.();
  };

  const basculerDefaut = async (t) => {
    if (!t.par_defaut) {
      await supabase.from("tranches_prix").update({ par_defaut: false })
        .eq("boutique_id", boutiqueId).eq("par_defaut", true);
    }
    const { error } = await supabase.from("tranches_prix")
      .update({ par_defaut: !t.par_defaut }).eq("id", t.id);
    if (error) { onStatut?.(msgErreur(error)); return; }
    charger(); onRefresh?.();
  };

  const supprimer = async (t) => {
    /* On dit ce qui se passe AVANT de demander. Supprimer une tranche ne
       supprime aucun article : ceux qui la désignaient retombent sur la
       tranche par défaut, ou n'ont plus de palier. */
    const combien = (produits || []).filter(p => String(p.tranche_id) === String(t.id)).length;
    const suite = combien > 0
      ? `${combien} article(s) y sont rattachés : ils retomberont sur la tranche par défaut. Aucun article n'est supprimé.`
      : "Aucun article n'y est rattaché.";
    if (!confirm(`Supprimer la tranche « ${t.nom} » ?\n\n${suite}`)) return;
    const { error } = await supabase.from("tranches_prix").delete().eq("id", t.id);
    if (error) { onStatut?.(`❌ La tranche « ${t.nom} » n'a pas été supprimée (${error.message}).`); return; }
    onStatut?.(`✅ Tranche « ${t.nom} » supprimée.`);
    charger(); onRefresh?.();
  };

  const nbArticles = (t) => (produits || []).filter(p => String(p.tranche_id) === String(t.id)).length;

  return (
    <div style={{ padding: "0 12px 12px" }}>
      <div style={{ ...styleCarte(), padding: 14, marginBottom: 10 }}>
        <div style={{ fontSize: 11, color: C.muted, fontWeight: "bold", letterSpacing: 0.5 }}>
          <Icone nom="argent" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />
          LES PRIX DE GROS, RÉGLÉS UNE FOIS
        </div>
        <div style={{ fontSize: 12, color: C.muted, marginTop: 6, lineHeight: 1.5 }}>
          Une tranche dit « à partir de tant de pièces, moins tant pour cent ».
          Elle s'applique à tous tes articles d'un coup.
          Un article dont tu as écrit le prix de gros à la main garde son prix.
        </div>
      </div>

      {!creation ? (
        <button onClick={() => setCreation(true)}
          style={{ width: "100%", padding: 11, marginBottom: 12, background: C.green, color: C.bg, border: "none", borderRadius: 8, fontWeight: "bold", fontSize: 13, cursor: "pointer" }}>
          <Icone nom="ajouter" taille={15} style={{ verticalAlign: -3, marginRight: 6 }} />
          Créer une tranche de prix
        </button>
      ) : (
        <div style={{ background: C.surface, borderRadius: 8, border: `1px solid ${C.green}55`, padding: 14, marginBottom: 12 }}>
          <label style={lbl}>NOM DE LA TRANCHE</label>
          <input value={nom} onChange={e => setNom(e.target.value)} aria-label="Nom de la tranche"
            placeholder="ex : Gros standard" style={{ ...inp, marginBottom: 10 }} />

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
            <div>
              <label style={lbl}>DEMI-GROS À PARTIR DE</label>
              <input type="number" inputMode="numeric" min="0" value={seuilDemi}
                aria-label="Seuil du demi-gros"
                onChange={e => setSeuilDemi(e.target.value)} style={inp} />
            </div>
            <div>
              <label style={lbl}>REMISE %</label>
              <input type="number" inputMode="decimal" min="0" max="90" value={pctDemi}
                aria-label="Remise du demi-gros en pourcent"
                onChange={e => setPctDemi(e.target.value)} style={inp} />
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
            <div>
              <label style={lbl}>GROS À PARTIR DE</label>
              <input type="number" inputMode="numeric" min="0" value={seuilGros}
                aria-label="Seuil du gros"
                onChange={e => setSeuilGros(e.target.value)} style={inp} />
            </div>
            <div>
              <label style={lbl}>REMISE %</label>
              <input type="number" inputMode="decimal" min="0" max="90" value={pctGros}
                aria-label="Remise du gros en pourcent"
                onChange={e => setPctGros(e.target.value)} style={inp} />
            </div>
          </div>

          {seuilsIncoherents && (
            <div style={{ background: C.red + "18", border: `1px solid ${C.red}44`, borderRadius: 8, padding: 10, marginBottom: 8, fontSize: 12, color: C.red }}>
              <Icone nom="alerte" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />
              Le seuil du gros doit être au-dessus de celui du demi-gros, sinon le demi-gros ne s'applique jamais.
            </div>
          )}

          {/* L'EXEMPLE EN FRANCS. Sans lui, on règle un taux à l'aveugle. */}
          {apercu && (
            <div style={{ background: C.vertClair || C.green + "14", border: `1px solid ${C.green}33`, borderRadius: 8, padding: 11, marginBottom: 10 }}>
              <div style={{ fontSize: 11, color: C.muted, fontWeight: "bold", marginBottom: 6 }}>
                SUR « {String(apercu.nu.nom || "").toUpperCase()} », À {fmt(apercu.nu.prix_vente)}
              </div>
              <Exemple libelle={`À partir de ${parseInt(seuilDemi) || 0}`}
                valeur={apercu.calc.prix_demi_gros} base={apercu.nu.prix_vente} />
              <Exemple libelle={`À partir de ${parseInt(seuilGros) || 0}`}
                valeur={apercu.calc.prix_gros} base={apercu.nu.prix_vente} />
            </div>
          )}

          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: C.text, marginBottom: 10, cursor: "pointer" }}>
            <input type="checkbox" checked={parDefaut} onChange={e => setParDefaut(e.target.checked)}
              style={{ width: 18, height: 18 }} />
            L'appliquer à tous les articles qui n'ont rien
          </label>

          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={() => setCreation(false)}
              style={{ padding: "10px 14px", background: C.surface2, color: C.muted, border: `1px solid ${C.border}`, borderRadius: 8, cursor: "pointer", fontSize: 13 }}>Annuler</button>
            <button onClick={enregistrer} disabled={enCours}
              style={{ flex: 1, padding: 10, background: enCours ? C.muted : C.green, color: C.bg, border: "none", borderRadius: 8, fontWeight: "bold", fontSize: 14, cursor: "pointer" }}>
              {enCours ? "..." : "Enregistrer la tranche"}
            </button>
          </div>
        </div>
      )}

      <div style={{ ...styleCarte(), padding: 14 }}>
        <div style={{ color: C.muted, fontWeight: "bold", fontSize: 11, marginBottom: 10 }}>
          MES TRANCHES ({tranches.length})
        </div>
        {tranches.length === 0 && (
          <div style={{ color: C.muted, fontSize: 12, fontStyle: "italic" }}>
            Aucune tranche. Tes articles gardent les prix écrits sur leur fiche.
          </div>
        )}
        {tranches.map(t => (
          <div key={t.id} style={{ padding: "10px 0", borderBottom: `1px solid ${C.border}` }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ color: C.text, fontSize: 13, fontWeight: "bold" }}>
                  {t.nom}
                  {t.par_defaut && (
                    <span style={{ background: C.green + "22", color: C.green, border: `1px solid ${C.green}55`, borderRadius: 12, padding: "1px 8px", fontSize: 11, fontWeight: "bold", marginLeft: 6 }}>
                      par défaut
                    </span>
                  )}
                </div>
                <div style={{ color: C.muted, fontSize: 11, marginTop: 2 }}>
                  {t.seuil_demi_gros > 0 && `Dès ${t.seuil_demi_gros} : −${t.pct_demi_gros}%`}
                  {t.seuil_demi_gros > 0 && t.seuil_gros > 0 && " · "}
                  {t.seuil_gros > 0 && `Dès ${t.seuil_gros} : −${t.pct_gros}%`}
                </div>
                <div style={{ color: C.muted, fontSize: 11, marginTop: 2 }}>
                  {nbArticles(t)} article(s) rattaché(s)
                </div>
              </div>
              <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                <button onClick={() => basculerDefaut(t)}
                  aria-label={t.par_defaut ? `Retirer ${t.nom} des tranches par défaut` : `Mettre ${t.nom} par défaut`}
                  style={{ background: (t.par_defaut ? C.muted : C.green) + "18", color: t.par_defaut ? C.muted : C.green, border: `1px solid ${(t.par_defaut ? C.muted : C.green)}44`, borderRadius: 8, padding: "6px 10px", cursor: "pointer" }}>
                  <Icone nom="valide" taille={16} />
                </button>
                <button onClick={() => supprimer(t)} aria-label={`Supprimer la tranche ${t.nom}`}
                  style={{ background: C.red + "18", color: C.red, border: `1px solid ${C.red}33`, borderRadius: 8, padding: "6px 10px", cursor: "pointer" }}>
                  <Icone nom="supprimer" taille={16} />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* Une ligne d'exemple : le prix obtenu, et ce qu'on lâche dessus. Montrer
   l'économie en francs évite de régler un taux sans en mesurer l'effet. */
function Exemple({ libelle, valeur, base }) {
  if (!valeur || valeur >= base) {
    return (
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, padding: "2px 0" }}>
        <span style={{ color: C.muted }}>{libelle}</span>
        <span style={{ color: C.muted }}>pas de remise</span>
      </div>
    );
  }
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", fontSize: 12, padding: "2px 0" }}>
      <span style={{ color: C.muted }}>{libelle}</span>
      <span>
        <strong style={{ color: C.green, fontSize: 13 }}>{fmt(valeur)}</strong>
        <span style={{ color: C.muted, fontSize: 11 }}> (−{fmt(base - valeur)})</span>
      </span>
    </div>
  );
}

const inp = { width: "100%", minHeight: 44, padding: "10px 12px", background: "var(--surface2)", border: "1px solid var(--border)", borderRadius: 12, color: "var(--text)", fontSize: 13, boxSizing: "border-box" };
const lbl = { display: "block", fontSize: 11, color: "var(--muted)", fontWeight: 500, marginBottom: 4 };
