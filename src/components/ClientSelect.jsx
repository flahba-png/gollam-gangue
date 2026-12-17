import { useState, useMemo, useRef, useEffect } from "react";
import { C } from "../theme";

// CHAMP CLIENT AVEC SUGGESTIONS VISIBLES.
//
// Avant, Crédit et Documents utilisaient un `<datalist>`. Sur le papier
// c'est la solution propre ; sur le téléphone du commerçant, non :
//   1. Dans une PWA installée (Chrome Android en mode `standalone`), la
//      liste déroulante du datalist ne s'affiche pas de façon fiable. Le
//      commerçant tape un nom, rien ne descend, et il conclut que ses
//      anciens clients ne sont pas enregistrés.
//   2. Même là où elle s'affiche, elle ne cherche qu'au DÉBUT du mot.
//      Taper « ndiaye » ne trouve jamais « ETS N'DIAYE & FILS ». Or
//      personne ne retient le préfixe exact qu'il a tapé il y a trois mois.
//   3. Le `<option>` avec un texte à l'intérieur (le numéro) n'est pas
//      montré pareil d'un navigateur à l'autre : il remplace parfois le
//      nom lui-même dans le champ.
//
// Ici la liste est du vrai HTML qu'on dessine nous-mêmes : elle s'affiche
// partout de la même manière, elle cherche N'IMPORTE OÙ dans le nom et
// aussi dans le numéro, et elle remplit le téléphone au moment du choix.
// Le champ reste libre : un nouveau client se tape sans rien choisir.
const nu = (t) => (t || "")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/[^a-z0-9]/g, "");

export default function ClientSelect({
  value, onChange, clients = [], onPhone,
  placeholder = "Nom du client", style, ariaLabel = "Client",
}) {
  const [ouvert, setOuvert] = useState(false);
  const boxRef = useRef(null);

  // On compare des noms DÉPOUILLÉS : accents, apostrophes, points et
  // espaces retirés. Sans ça, « ndiaye » ne trouve pas « ETS N'DIAYE &
  // FILS » (l'apostrophe coupe le mot), « traore » ne trouve pas
  // « Traoré », et « ets ndiaye » ne trouve pas « ETS  N'DIAYE ». Ce sont
  // exactement les trois façons dont un nom est écrit différemment d'une
  // fois sur l'autre dans un carnet de crédit.
  const filtres = useMemo(() => {
    const s = nu(value);
    if (!s) return clients.slice(0, 20);
    // On cherche aussi dans les AUTRES orthographes de la personne. Les
    // entrées sont maintenant regroupées par numéro : taper « Ahmad » doit
    // retrouver le contact même s'il s'affiche « Flaba », sinon regrouper
    // reviendrait à cacher un client qu'on sait pourtant retrouver.
    const trouves = clients.filter(c =>
      nu(c.nom).includes(s) || (c.phone || "").replace(/\D/g, "").includes(s) ||
      (c.noms || []).some(n => nu(n).includes(s))
    );
    // Le nom tapé est déjà écrit EXACTEMENT comme celui d'un client, et
    // c'est le seul qui corresponde : la liste resterait ouverte sur une
    // ligne inutile. On compare ici le texte brut, pas le texte dépouillé :
    // « awa traore » ressemble à « Awa Traoré » sans être écrit pareil, et
    // dans ce cas il FAUT encore proposer la ligne, sinon le commerçant
    // garde son orthographe approximative et le téléphone ne se remplit pas.
    if (trouves.length === 1 && (trouves[0].nom || "").trim() === (value || "").trim()) return [];
    return trouves.slice(0, 20);
  }, [clients, value]);

  useEffect(() => {
    const h = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setOuvert(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  const choisir = (c) => {
    onChange(c.nom);
    if (c.phone && onPhone) onPhone(c.phone);
    setOuvert(false);
  };

  return (
    <div ref={boxRef} style={{ position: "relative" }}>
      <input
        value={value}
        aria-label={ariaLabel}
        autoComplete="off"
        onChange={e => { onChange(e.target.value); setOuvert(true); }}
        onFocus={() => setOuvert(true)}
        onKeyDown={e => { if (e.key === "Escape") setOuvert(false); }}
        placeholder={placeholder}
        style={style}
      />
      {ouvert && filtres.length > 0 && (
        <div style={{
          position: "absolute", top: "calc(100% + 4px)", left: 0, right: 0, zIndex: 60,
          background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10,
          maxHeight: 240, overflowY: "auto", boxShadow: "0 8px 24px rgba(0,0,0,0.35)",
        }}>
          {filtres.map((c) => (
            <button key={c.nom} type="button" onClick={() => choisir(c)}
              style={{
                display: "block", width: "100%", textAlign: "left", padding: "10px 12px",
                background: "transparent", border: "none", borderBottom: `1px solid ${C.border}`,
                color: C.text, fontSize: 13, cursor: "pointer",
              }}>
              {c.nom}
              {c.phone && <span style={{ color: C.muted, fontSize: 11, marginLeft: 6 }}>· {c.phone}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
