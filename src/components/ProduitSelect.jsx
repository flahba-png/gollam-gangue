import { useState, useMemo, useRef, useEffect } from "react";
import { C, fmt } from "../theme";
import { Icone } from "../icones";
import MicroRecherche from "./MicroRecherche";
import { meilleursNoms, syntheseDisponible, direTexte } from "../vocal";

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
  /* Images imposées par une recherche vocale.
     Répondre par une liste de noms à quelqu'un qui vient de PARLER annule
     tout l'intérêt : s'il a parlé, c'est souvent parce qu'il ne lit pas.
     On montre donc les photos, mais sans réécrire sa préférence rangée —
     un geste explicite reste le seul à la changer. */
  const [imagesForcees, setImagesForcees] = useState(false);
  /* RECHERCHE VOCALE — le commerçant dit le nom, la liste se réduit.
     On ne transcrit pas pour transcrire : on rapproche ce qui a été entendu
     des noms DÉJÀ ÉCRITS du catalogue. Le nom écrit ne bouge pas, donc le
     reçu du client continue de sortir comme avant. */
  const [dit, setDit] = useState("");        // ce qu'on a compris, montré au patron
  const [nomsVocaux, setNomsVocaux] = useState([]); // noms retenus, du plus proche au moins
  const [msgVocal, setMsgVocal] = useState("");
  const oublierVocal = () => { setDit(""); setNomsVocaux([]); setMsgVocal(""); setImagesForcees(false); };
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
    /* La dernière action commande, dans les deux sens : taper efface ce qui
       a été dit, parler efface ce qui a été tapé. Les deux filtres ne sont
       donc jamais actifs ensemble, et le patron n'a jamais à deviner lequel
       des deux s'applique. */
    if (nomsVocaux.length) {
      const rang = new Map(nomsVocaux.map((n, i) => [n.toLowerCase(), i]));
      return groupes
        .filter(g => rang.has((g.nom || "").toLowerCase()))
        .sort((x, y) => rang.get((x.nom || "").toLowerCase()) - rang.get((y.nom || "").toLowerCase()))
        .slice(0, 30);
    }
    if (!s) return groupes.slice(0, 30);
    return groupes.filter(g =>
      (g.nom || "").toLowerCase().includes(s) ||
      (g.reference_oem || "").toLowerCase().includes(s) ||
      (g.compatibilite || "").toLowerCase().includes(s)
    ).slice(0, 30);
  }, [groupes, q, nomsVocaux]);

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
  const etiquetteDe = (g) => (g.ids || [g.id]).find(i => avecVoix && avecVoix.has(i));
  /* Le haut-parleur s'affiche dès qu'on PEUT dire le nom, c'est-à-dire
     presque toujours : à défaut d'étiquette enregistrée, le téléphone lit le
     nom écrit. L'enregistrement manuel cesse d'être la règle et devient le
     rattrapage des quelques noms que la voix de synthèse écorche. */
  const aUneVoix = (g) => !!etiquetteDe(g) || syntheseDisponible();
  const ecouter = async (g) => {
    const id = etiquetteDe(g);
    /* Pas d'étiquette, ou pas de quoi aller la chercher : on fait lire le
       nom écrit. C'est ce qui couvre les quatre cents articles que personne
       n'enregistrera jamais — et ça marche hors réseau. */
    if (!id || !chargerVoix) { direTexte(g.nom); return; }
    setJoue(id);
    try {
      if (!sons.current[id]) sons.current[id] = await chargerVoix(id);
      const src = sons.current[id];
      // L'étiquette annoncée est introuvable (réseau tombé, ligne effacée) :
      // on ne reste pas muet, on lit le nom.
      if (!src) { setJoue(null); direTexte(g.nom); return; }
      const a = new Audio(src);
      a.onended = () => setJoue(null);
      a.onerror = () => setJoue(null);
      const p = a.play();
      if (p && p.catch) p.catch(() => setJoue(null));
    } catch { setJoue(null); direTexte(g.nom); }
  };

  /* Le moteur rend plusieurs hypothèses. On garde celle qui colle le mieux à
     un article qui existe vraiment : si la deuxième proposition correspond à
     un nom du catalogue et la première à rien, c'est la deuxième qui a
     raison. La liste des noms est le meilleur correcteur qu'on ait. */
  const entendu = (dites) => {
    const noms = groupes.map(g => g.nom || "");
    let meilleur = { dite: dites[0] || "", trouves: [] };
    for (const d of dites) {
      const trouves = meilleursNoms(d, noms);
      if (trouves.length > meilleur.trouves.length ||
         (trouves.length && !meilleur.trouves.length)) meilleur = { dite: d, trouves };
      if (meilleur.trouves.length) break;
    }
    setDit(meilleur.dite);
    setNomsVocaux(meilleur.trouves);
    setQ(""); // parler est l'action la plus récente : elle remplace la frappe
    setImagesForcees(meilleur.trouves.length > 0);
    setOuvert(true);
    setSurbrillance(0);
    setMsgVocal(meilleur.trouves.length
      ? ""
      : `Je n'ai pas trouvé « ${meilleur.dite} » dans tes articles. Touche les images, ou tape le nom.`);
  };

  // Le bouton « images » n'a de sens que s'il y a des images à montrer.
  const desImages = useMemo(() => filtres.some(g => vignetteDe(g)), [filtres, vignettes]); // eslint-disable-line react-hooks/exhaustive-deps
  // Ce qui est RÉELLEMENT à l'écran : la préférence rangée, ou les images
  // imposées par une recherche vocale.
  const enImages = (modeImages || imagesForcees) && desImages;
  /* La bascule agit sur ce qu'on voit, pas sur la préférence en coulisse :
     après une recherche vocale, « Voir la liste » doit vraiment rendre la
     liste, sinon le bouton ment. */
  const basculerMode = () => {
    const versImages = !enImages;
    setImagesForcees(false);
    setModeImages(versImages);
    try { localStorage.setItem(CLE_MODE, versImages ? "1" : "0"); } catch { /* navigation privée */ }
  };

  // Ferme au clic extérieur
  useEffect(() => {
    const h = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setOuvert(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  const choisir = (g) => {
    onSelect(g);
    setQ("");
    oublierVocal();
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
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <input
          value={q}
          onChange={e => { setQ(e.target.value); setOuvert(true); setSurbrillance(0); oublierVocal(); }}
          onFocus={() => setOuvert(true)}
          onKeyDown={onKey}
          placeholder={placeholder}
          style={{ ...champStyle, flex: 1, minWidth: 0 }}
        />
        {/* Dire le nom : un chemin de plus, jamais le seul. Sans réseau le
            moteur ne répond pas — les images, si. */}
        <MicroRecherche onTexte={entendu} onStatut={setMsgVocal} />
        </div>
      )}

      {/* Ce qui a été compris, en toutes lettres : le patron doit pouvoir
          voir que la machine s'est trompée, et l'annuler d'un geste. */}
      {!value && dit && (
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6,
          background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 8, padding: "6px 10px" }}>
          <span style={{ flex: 1, minWidth: 0, color: C.muted, fontSize: 12, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            <Icone nom="micro" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />tu as dit : « {dit} »
          </span>
          <button type="button" onMouseDown={(e) => { e.preventDefault(); oublierVocal(); }}
            aria-label="Annuler la recherche vocale"
            style={{ background: "transparent", border: "none", color: C.muted, cursor: "pointer", fontSize: 13, padding: 2 }}>✕</button>
        </div>
      )}
      {!value && msgVocal && (
        <div style={{ marginTop: 6, color: C.yellow, fontSize: 12, lineHeight: 1.4 }}>{msgVocal}</div>
      )}

      {ouvert && !value && (
        <div style={{ position: "absolute", top: "calc(100% + 4px)", left: 0, right: 0, zIndex: 50,
          background: C.surface, border: `1px solid ${C.border}`, borderRadius: 8, maxHeight: enImages ? 420 : 240, overflowY: "auto",
          boxShadow: "0 8px 24px rgba(0,0,0,0.35)" }}>
          {desImages && (
            <button type="button" onMouseDown={(e) => { e.preventDefault(); basculerMode(); }}
              aria-pressed={enImages}
              style={{ width: "100%", padding: "7px 12px", background: C.surface2, border: "none",
                borderBottom: `1px solid ${C.border}`, color: C.green, fontSize: 12, fontWeight: "bold",
                cursor: "pointer", textAlign: "left" }}>
              {enImages
                ? <><Icone nom="plus" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />Voir la liste</>
                : <><Icone nom="photo" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />Voir les images</>}
            </button>
          )}
          {filtres.length === 0 && !autoriserNouveau && (
            <div style={{ padding: "10px 12px", color: C.muted, fontSize: 12, fontStyle: "italic" }}>Aucun produit trouvé.</div>
          )}
          {enImages && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6, padding: 6 }}>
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
                        style={{ position: "absolute", top: 8, right: 8, zIndex: 2, width: 26, height: 26,
                          borderRadius: 13, border: "none", background: C.surface, color: C.green,
                          fontSize: 14, cursor: "pointer", boxShadow: "0 1px 4px rgba(0,0,0,0.3)" }}>
                        {joue && (g.ids || [g.id]).includes(joue) ? "…" : <Icone nom="ecouter" taille={14} />}
                      </button>
                    )}
                    {img
                      ? <img src={img} alt="" style={{ width: "100%", aspectRatio: "1 / 1", objectFit: "cover", borderRadius: 8, display: "block" }} />
                      : <div style={{ width: "100%", aspectRatio: "1 / 1", borderRadius: 8, background: C.surface2,
                          display: "flex", alignItems: "center", justifyContent: "center", color: C.muted, fontSize: 20 }}>?</div>}
                    <div style={{ color: C.text, fontSize: 11, marginTop: 5, lineHeight: 1.2,
                      minHeight: 26, overflow: "hidden", display: "-webkit-box",
                      WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>{g.nom}</div>
                    <div style={{ fontSize: 12, fontWeight: "bold", color: C.green, marginTop: 2 }}>
                      {fmt(g.prix_vente || 0)}
                    </div>
                    <div style={{ fontSize: 11, fontWeight: "bold", color: rupture ? C.red : C.muted }}>
                      {rupture ? "rupture" : `stock ${g.stockTotal}`}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {!enImages && filtres.map((g, i) => {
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
                {/* Entendre le nom depuis la LISTE aussi, et pas seulement
                    depuis la grille. C'est le seul recours pour un article
                    sans photo — et c'est exactement la situation après une
                    recherche vocale, où la liste ne contient plus qu'un ou
                    deux noms au lieu de quarante. */}
                {aUneVoix(g) && (
                  <button type="button" aria-label={`Écouter le nom de ${g.nom}`}
                    onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); ecouter(g); }}
                    style={{ flexShrink: 0, marginLeft: 6, width: 30, height: 30, borderRadius: 15,
                      border: "none", background: "transparent", color: C.green, fontSize: 14, cursor: "pointer" }}>
                    {joue && (g.ids || [g.id]).includes(joue) ? "…" : <Icone nom="ecouter" taille={14} />}
                  </button>
                )}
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
              <Icone nom="ajouter" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />Nouveau produit : « {q.trim()} »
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
