import React, { useState, useEffect, useCallback } from "react";
import { C, fmt, envoyerWhatsApp, styleCarte, R } from "../theme";
import { Icone } from "../icones";
import { supabase } from "../supabase";
import { genererLot, nettoyer } from "../codes";
import { prixMensuel } from "../plans";

/* ===== Les codes d'activation, côté patron =====

   Il génère un lot, le vend (lui-même ou par un revendeur), et le
   commerçant active son abonnement tout seul en tapant le code.

   Ce que cet écran NE fait pas : activer un abonnement. Tout se passe
   dans la base, par la fonction utiliser_code. Ici on ne fait que créer
   des codes et regarder ce qu'ils sont devenus. */

const DUREES = [
  { jours: 30, nom: "1 mois", mois: 1 },
  { jours: 90, nom: "3 mois", mois: 3 },
  { jours: 365, nom: "1 an", mois: 10 }, // 12 mois payés 10
];

export default function CodesActivation({ onStatut }) {
  const [codes, setCodes] = useState([]);
  const [combien, setCombien] = useState(5);
  const [duree, setDuree] = useState(DUREES[0]);
  const [lot, setLot] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [voirUtilises, setVoirUtilises] = useState(false);

  const charger = useCallback(async () => {
    const { data, error } = await supabase
      .from("codes_activation").select("*").order("cree_le", { ascending: false }).limit(200);
    if (error) { onStatut(`❌ Codes illisibles (${error.message}). La migration 52 est-elle appliquée ?`); return; }
    setCodes(data || []);
  }, [onStatut]);

  useEffect(() => { charger(); }, [charger]);

  const generer = async () => {
    const n = Math.max(1, Math.min(100, parseInt(combien) || 1));
    const montant = prixMensuel(1, "XOF") * duree.mois;
    const lignes = genererLot(n).map(code => ({
      code: nettoyer(code), plan: "pro", jours: duree.jours,
      montant, lot: lot.trim() || null,
    }));

    setEnCours(true);
    const { error } = await supabase.from("codes_activation").insert(lignes);
    setEnCours(false);
    if (error) { onStatut(`❌ Aucun code créé (${error.message}). Rien n'a changé.`); return; }

    onStatut(`✅ ${n} code(s) de ${duree.nom} créés.`);
    charger();
  };

  // Un code se transmet par WhatsApp : on prépare le message entier.
  const envoyer = (c) => envoyerWhatsApp("",
    `Bonjour 👋\nVoici ton code Gollam : ${lisible(c.code)}\n` +
    `Il ouvre ${c.jours} jours.\n\n` +
    `Ouvre Gollam, va sur l'écran d'abonnement, et tape-le dans « J'ai un code d'activation ».`);

  const copier = async (c) => {
    try { await navigator.clipboard.writeText(lisible(c.code)); onStatut(`${lisible(c.code)} copié.`); }
    catch { onStatut("Copie impossible sur cet appareil."); }
  };

  const supprimer = async (c) => {
    if (!confirm(`Supprimer le code ${lisible(c.code)} ? Il ne pourra plus servir.`)) return;
    const { error } = await supabase.from("codes_activation").delete().eq("code", c.code);
    if (error) { onStatut(`❌ ${lisible(c.code)} n'a PAS été supprimé (${error.message}).`); return; }
    onStatut(`${lisible(c.code)} supprimé.`);
    charger();
  };

  const libres = codes.filter(c => !c.utilise_le);
  const utilises = codes.filter(c => c.utilise_le);
  const affiches = voirUtilises ? utilises : libres;

  return (
    <div>
      {/* ————— FABRIQUER ————— */}
      <div style={{ ...styleCarte(), padding: 14, marginBottom: 12 }}>
        <div style={{ color: C.muted, fontWeight: "bold", fontSize: 11, marginBottom: 10 }}>
          <Icone nom="cle" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />
          FABRIQUER DES CODES
        </div>

        <div style={{ display: "flex", gap: 6, marginBottom: 8, flexWrap: "wrap" }}>
          {DUREES.map(d => (
            <button key={d.jours} onClick={() => setDuree(d)}
              style={{ flex: "1 1 30%", minHeight: 44, borderRadius: R.petit, fontSize: 13, cursor: "pointer",
                background: duree.jours === d.jours ? C.green : "transparent",
                color: duree.jours === d.jours ? "#fff" : C.text,
                border: `1px solid ${duree.jours === d.jours ? C.green : C.border}`,
                fontWeight: duree.jours === d.jours ? "bold" : "normal" }}>
              {d.nom}
            </button>
          ))}
        </div>

        <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
          <input type="number" min="1" max="100" value={combien}
            onChange={e => setCombien(e.target.value)} aria-label="Combien de codes"
            style={{ ...champ, width: 90, flexShrink: 0 }} />
          <input value={lot} onChange={e => setLot(e.target.value)}
            placeholder="Pour qui ? (ex : revendeur Bouaké)" aria-label="Nom du lot"
            style={champ} />
        </div>

        <button onClick={generer} disabled={enCours}
          style={{ width: "100%", minHeight: 44, background: C.green, color: "#fff", border: "none",
            borderRadius: R.petit, fontSize: 13, fontWeight: "bold", cursor: "pointer" }}>
          {enCours ? "Création…" : `Créer ${combien} code(s) de ${duree.nom}`}
        </button>

        <div style={{ fontSize: 11, color: C.muted, marginTop: 8, lineHeight: 1.6 }}>
          Chaque code vaut {fmt(prixMensuel(1, "XOF") * duree.mois)} et ouvre {duree.jours} jours.
          Un code déjà utilisé ne peut pas resservir.
        </div>
      </div>

      {/* ————— LA LISTE ————— */}
      <div style={{ ...styleCarte(), padding: 14 }}>
        <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
          {[[false, `Libres (${libres.length})`], [true, `Utilisés (${utilises.length})`]].map(([v, nom]) => (
            <button key={String(v)} onClick={() => setVoirUtilises(v)}
              style={{ flex: 1, minHeight: 38, borderRadius: R.petit, fontSize: 12, cursor: "pointer",
                background: voirUtilises === v ? C.surface2 : "transparent",
                color: voirUtilises === v ? C.text : C.muted,
                border: `1px solid ${C.border}`, fontWeight: voirUtilises === v ? "bold" : "normal" }}>
              {nom}
            </button>
          ))}
        </div>

        {affiches.length === 0 && (
          <div style={{ color: C.muted, fontSize: 12, fontStyle: "italic" }}>
            {voirUtilises ? "Aucun code utilisé pour l'instant." : "Aucun code libre. Fabriques-en au-dessus."}
          </div>
        )}

        {affiches.map(c => (
          <div key={c.code} style={{ padding: "9px 0", borderBottom: `1px solid ${C.border}` }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ color: C.text, fontSize: 14, fontWeight: "bold", letterSpacing: 1,
                  fontFamily: "monospace", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {lisible(c.code)}
                </div>
                <div style={{ color: C.muted, fontSize: 11, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {c.jours} jours{c.montant ? ` · ${fmt(c.montant)}` : ""}{c.lot ? ` · ${c.lot}` : ""}
                  {c.utilise_le ? ` · utilisé le ${new Date(c.utilise_le).toLocaleDateString("fr-FR")}` : ""}
                </div>
              </div>
            </div>
            {!c.utilise_le && (
              <div style={{ display: "flex", gap: 6, justifyContent: "flex-end", marginTop: 8 }}>
                <button onClick={() => copier(c)} aria-label={`Copier le code ${lisible(c.code)}`} title="Copier"
                  style={bouton(C.blue)}>Copier</button>
                <button onClick={() => envoyer(c)} aria-label={`Envoyer le code ${lisible(c.code)} par WhatsApp`} title="WhatsApp"
                  style={bouton("#25D366")}>WhatsApp</button>
                <button onClick={() => supprimer(c)} aria-label={`Supprimer le code ${lisible(c.code)}`} title="Supprimer"
                  style={bouton(C.red)}><Icone nom="supprimer" taille={14} /></button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// Le code est stocké sans tirets ; il se LIT avec, pour se dicter au téléphone.
const lisible = (brut) => `${brut.slice(0, 3)}-${brut.slice(3, 7)}-${brut.slice(7)}`;

const champ = {
  width: "100%", padding: "9px 12px", background: C.surface2,
  border: `1px solid ${C.border}`, borderRadius: 10, color: C.text,
  fontSize: 13, boxSizing: "border-box", outline: "none",
};

const bouton = (couleur) => ({
  background: couleur + "22", color: couleur, border: `1px solid ${couleur}44`,
  padding: "6px 10px", borderRadius: 6, fontSize: 12, cursor: "pointer",
});
