import { useState, useMemo, useRef, useEffect } from "react";
import { C } from "../theme";
import { Icone } from "../icones";

// Sélecteur de produit dynamique (autocomplete / combobox).
// Regroupe les produits par nom unique et affiche le stock TOTAL agrégé.
// Alimente Vente / Stock / Crédit via la même interface :
//   - value      : id du produit sélectionné ("" si aucun)
//   - onSelect(p): appelé avec l'objet produit choisi (ou null si effacé)
//   - autoriserNouveau : si true, propose "Nouveau produit" quand rien ne correspond
//   - onNouveau(nom)   : appelé quand l'utilisateur valide un nouveau nom
const CLE_MODE = "gangue_vente_images";

export default function ProduitSelect({
  produits, value, onSelect, placeholder = "Rechercher un produit...",
  autoriserNouveau = false, onNouveau, vignettes = {}, avecVoix, chargerVoix,
}) {
  const [q, setQ] = useState("");
  /* Mode images : une grille de photos au lieu d'une liste de noms. Pensé
     pour les commerçants qui lisent mal — mais reconnaître une image va
     aussi plus vite que lire quarante noms quand on lit très bien. Le choix
     est gardé : on ne le redemande pas à chaque vente. */
  const [modeImages, setModeImages] = useState(() => {
    try { return localStorage.getItem(CLE_MODE) === "1"; } catch { return false; }
  });
  const basculerMode = () => setModeImages(v => {
    try { localStorage.setItem(CLE_MODE, v ? "0" : "1"); } catch { /* navigation privée */ }
    return !v;
  });
  const [ouvert, setOuvert] = useState(false);
  const [surbrillance, setSurbrillance] = useState(0);
  const boxRef = useRef(null);

  // Regroupe par nom unique (insensible à la casse) avec stock total.
  // On garde le 1er produit comme représentant (mêmes prix dans une boutique).
  const groupes = useMemo(() => {
    const map = new Map();
    produits.forEach(p => {
      const cle = (p.nom || "").trim().toLowerCase();
      if (!cle) return;
      if (map.has(cle)) {
        const g = map.get(cle);
        g.stockTotal += p.stock || 0;
        g.ids.push(p.id);
      } else {
        map.set(cle, { ...p, stockTotal: p.stock || 0, ids: [p.id] });
      }
    });
    return [...map.values()].sort((a, b) => (a.nom || "").localeCompare(b.nom || ""));
  }, [produits]);

  // Libellé du produit actuellement sélectionné
  const selne = useMemo(() => groupes.find(g => g.ids.includes(value)) || produits.find(p => p.id === value), [groupes, produits, value]);

  const filtres = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return groupes.slice(0, 30);
    return groupes.filter(g =>
      (g.nom || "").toLowerCase().includes(s) ||
      (g.reference_oem || "").toLowerCase().includes(s) ||
      (g.compatibilite || "").toLowerCase().includes(s)
    ).slice(0, 30);
  }, [groupes, q]);

  /* Un groupe rassemble plusieurs lignes de stock du même nom : la vignette
     est celle du premier de ses articles qui en a une. */
  const vignetteDe = (g) => {
    for (const id of (g.ids || [g.id])) if (vignettes[id]) return vignettes[id];
    return "";
  };
  /* Réécoute de l'étiquette vocale. Le son n'est pas chargé d'avance : on va
     le chercher au moment du toucher, puis on le garde pour la session. Une
     étiquette qu'on vient d'écouter se réécoute donc instantanément, même si
     le réseau retombe entre-temps. */
  const sons = useRef({});
  const [joue, setJoue] = useState(null);
  const aUneVoix = (g) => !!(avecVoix && (g.ids || [g.id]).some(id => avecVoix.has(id)));
  const ecouter = async (g) => {
    if (!chargerVoix) return;
    const id = (g.ids || [g.id]).find(i => avecVoix && avecVoix.has(i));
    if (!id) return;
    setJoue(id);
    try {
      if (!sons.current[id]) sons.current[id] = await chargerVoix(id);
      const src = sons.current[id];
      if (!src) { setJoue(null); return; }
      const a = new Audio(src);
      a.onended = () => setJoue(null);
      a.onerror = () => setJoue(null);
      const p = a.play();
      if (p && p.catch) p.catch(() => setJoue(null));
    } catch { setJoue(null); }
  };

  // Le bouton « images » n'a de sens que s'il y a des images à montrer.
  const desImages = useMemo(() => filtres.some(g => vignetteDe(g)), [filtres, vignettes]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ferme au clic extérieur
  useEffect(() => {
    const h = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setOuvert(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  const choisir = (g) => {
    onSelect(g);
    setQ("");
    setOuvert(false);
  };

  const effacer = () => { onSelect(null); setQ(""); setOuvert(true); };

  const onKey = (e) => {
    if (!ouvert) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setSurbrillance(i => Math.min(i + 1, filtres.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setSurbrillance(i => Math.max(i - 1, 0)); }
    else if (e.key === "Enter") {
      e.preventDefault();
      if (filtres[surbrillance]) choisir(filtres[surbrillance]);
      else if (autoriserNouveau && q.trim() && onNouveau) { onNouveau(q.trim()); setOuvert(false); }
    } else if (e.key === "Escape") setOuvert(false);
  };

  return (
    <div ref={boxRef} style={{ position: "relative" }}>
      {/* Champ : si un produit est sélectionné, on l'affiche en "pilule" */}
      {value && selne ? (
        <div style={{ display: "flex", alignItems: "center", gap: 8, ...champStyle }}>
          {/* `flex: 1` seul ne suffit pas : sans `minWidth: 0`, cette pilule
              refuse de descendre sous la largeur du nom du produit. Un nom
              long comme « CHAINE DE TRANSMISSION COMPLETE AVEC PIGNON »
              élargissait toute la rangée et poussait le bouton d'à côté
              hors de l'écran. */}
          <span style={{ flex: 1, minWidth: 0, color: C.text, fontSize: 13, display: "flex", alignItems: "baseline", gap: 6 }}>
            <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{selne.nom}</span>
            <span style={{ color: C.muted, fontSize: 11, flexShrink: 0, whiteSpace: "nowrap" }}>· stock {selne.stockTotal ?? selne.stock ?? 0}</span>
          </span>
          <button type="button" onClick={effacer} title="Changer" aria-label="Changer de produit"
            style={{ background: "transparent", border: "none", color: C.muted, cursor: "pointer", fontSize: 15, padding: "8px 10px", margin: "-8px -6px -8px 0" }}><Icone nom="fermer" taille={16} /></button>
        </div>
      ) : (
        <input
          value={q}
          onChange={e => { setQ(e.target.value); setOuvert(true); setSurbrillance(0); }}
          onFocus={() => setOuvert(true)}
          onKeyDown={onKey}
          placeholder={placeholder}
          style={champStyle}
        />
      )}

      {ouvert && !value && (
        <div style={{ position: "absolute", top: "calc(100% + 4px)", left: 0, right: 0, zIndex: 50,
          background: C.surface, border: `1px solid ${C.border}`, borderRadius: 8, maxHeight: 240, overflowY: "auto",
          boxShadow: "0 8px 24px rgba(0,0,0,0.35)" }}>
          {desImages && (
            <button type="button" onMouseDown={(e) => { e.preventDefault(); basculerMode(); }}
              aria-pressed={modeImages}
              style={{ width: "100%", padding: "7px 12px", background: C.surface2, border: "none",
                borderBottom: `1px solid ${C.border}`, color: C.green, fontSize: 12, fontWeight: "bold",
                cursor: "pointer", textAlign: "left" }}>
              {modeImages ? "☰  Voir la liste" : "▦  Voir les images"}
            </button>
          )}
          {filtres.length === 0 && !autoriserNouveau && (
            <div style={{ padding: "10px 12px", color: C.muted, fontSize: 12, fontStyle: "italic" }}>Aucun produit trouvé.</div>
          )}
          {modeImages && desImages && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, padding: 6 }}>
              {filtres.map((g, i) => {
                const rupture = (g.stockTotal || 0) <= 0;
                const img = vignetteDe(g);
                return (
                  <div key={g.nom} onMouseEnter={() => setSurbrillance(i)}
                    onMouseDown={(e) => { e.preventDefault(); choisir(g); }}
                    style={{ position: "relative", cursor: "pointer", borderRadius: 10, textAlign: "center",
                      border: `1px solid ${i === surbrillance ? C.green : C.border}`,
                      background: i === surbrillance ? C.surface2 : "transparent", padding: 6,
                      opacity: rupture ? 0.55 : 1 }}>
                    {aUneVoix(g) && (
                      <button type="button" aria-label={`Écouter le nom de ${g.nom}`}
                        onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); ecouter(g); }}
                        style={{ position: "absolute", top: 10, right: 10, zIndex: 2, width: 30, height: 30,
                          borderRadius: 15, border: "none", background: C.surface, color: C.green,
                          fontSize: 14, cursor: "pointer", boxShadow: "0 1px 4px rgba(0,0,0,0.3)" }}>
                        {joue && (g.ids || [g.id]).includes(joue) ? "…" : "🔊"}
                      </button>
                    )}
                    {img
                      ? <img src={img} alt="" style={{ width: "100%", aspectRatio: "1 / 1", objectFit: "cover", borderRadius: 8, display: "block" }} />
                      : <div style={{ width: "100%", aspectRatio: "1 / 1", borderRadius: 8, background: C.surface2,
                          display: "flex", alignItems: "center", justifyContent: "center", color: C.muted, fontSize: 20 }}>?</div>}
                    <div style={{ color: C.text, fontSize: 12, marginTop: 5, overflow: "hidden",
                      textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{g.nom}</div>
                    <div style={{ fontSize: 11, fontWeight: "bold", color: rupture ? C.red : C.green }}>
                      {rupture ? "rupture" : `stock ${g.stockTotal}`}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {!(modeImages && desImages) && filtres.map((g, i) => {
            const rupture = (g.stockTotal || 0) <= 0;
            return (
              <div key={g.nom} onMouseEnter={() => setSurbrillance(i)} onMouseDown={(e) => { e.preventDefault(); choisir(g); }}
                style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "9px 12px", cursor: "pointer",
                  background: i === surbrillance ? C.surface2 : "transparent", borderBottom: `1px solid ${C.border}` }}>
                {desImages && (
                  vignetteDe(g)
                    ? <img src={vignetteDe(g)} alt="" style={{ width: 34, height: 34, borderRadius: 6, objectFit: "cover", marginRight: 9, flexShrink: 0 }} />
                    : <div style={{ width: 34, height: 34, borderRadius: 6, background: C.surface2, marginRight: 9, flexShrink: 0 }} />
                )}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ color: C.text, fontSize: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{g.nom}</div>
                  {g.reference_oem && <div style={{ color: C.blue, fontSize: 11 }}>réf. {g.reference_oem}</div>}
                </div>
                <span style={{ flexShrink: 0, marginLeft: 8, fontSize: 11, fontWeight: "bold",
                  color: rupture ? C.red : C.green }}>
                  {rupture ? "rupture" : `stock ${g.stockTotal}`}
                </span>
              </div>
            );
          })}
          {autoriserNouveau && q.trim() && !filtres.some(g => (g.nom || "").toLowerCase() === q.trim().toLowerCase()) && (
            <div onMouseDown={(e) => { e.preventDefault(); onNouveau && onNouveau(q.trim()); setOuvert(false); }}
              style={{ padding: "10px 12px", cursor: "pointer", color: C.green, fontSize: 13, fontWeight: "bold" }}>
              ➕ Nouveau produit : « {q.trim()} »
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const champStyle = {
  width: "100%", padding: "9px 12px", background: "var(--surface2)", border: "1px solid var(--border)",
  borderRadius: 8, color: "var(--text)", fontSize: 13, boxSizing: "border-box", outline: "none",
};
