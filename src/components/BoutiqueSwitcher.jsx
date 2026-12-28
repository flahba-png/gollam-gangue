import { useState } from "react";
import { C } from "../theme";
import { Icone } from "../icones";
import { supabase } from "../supabase";
import { msgErreur } from "../erreurs";
import { nomsEnDoublon, villeEnAvant } from "../boutiquesNoms";

// Sélecteur de boutique + vue globale + création + suppression
/* `peutVoirToutes` est SÉPARÉ de `estPatron` — 24 décembre 2026.

   Les deux se confondaient : tout gérant rassemblait les cinq
   boutiques. Le patron a tranché autrement — « seulement ceux que tu
   désignes » — alors la clé est à part, décochée par défaut, et
   `estPatron` continue de régir le reste de ce panneau (créer,
   renommer, supprimer une boutique).

   PAR DÉFAUT À FAUX, contrairement à `estPatron` : un appelant qui
   oublie de la passer ferme la porte au lieu de l'ouvrir. */
/* `peutCreer` EST SÉPARÉ DE `estPatron` — 28 décembre 2026.

   `estPatron` vaut « propriétaire OU GÉRANT ». Il gouvernait aussi la
   création de boutiques, et `proprietaire_id` y est écrit avec le compte
   connecté : un gérant qui ajoutait une boutique en devenait donc LE
   PROPRIÉTAIRE. Son patron ne la voyait jamais — ni son stock, ni ses
   ventes.

   Ce n'est pas une crainte : c'est arrivé le 27 décembre 2026 par l'autre
   porte (l'écran « aucune boutique »). 487 articles et 24 ventes se sont
   retrouvés sous le compte d'un gérant, et il a fallu une soirée de SQL
   pour rendre son magasin au patron. Celle-ci menait au même endroit, en
   deux touches, depuis l'intérieur de l'application.

   PAR DÉFAUT À FAUX, comme `peutVoirToutes` : un appelant qui l'oublie
   ferme la porte au lieu de l'ouvrir. */
export default function BoutiqueSwitcher({ boutiques, active, vueGlobale, onSelect, onGlobale, proprietaireId, onCreated, onSupprimee, onStatut, estPatron = true, peutVoirToutes = false, peutCreer = false }) {
  const [ouvert, setOuvert] = useState(false);
  const [creation, setCreation] = useState(false);
  const [aSupprimer, setASupprimer] = useState(null); // boutique en cours de suppression
  const [confirmNom, setConfirmNom] = useState("");
  const [infos, setInfos] = useState(null);           // contenu de la boutique visée
  const [suppression, setSuppression] = useState(false);
  const [nom, setNom] = useState("");
  const [ville, setVille] = useState("");
  const [typeLieu, setTypeLieu] = useState("boutique");
  const [parentId, setParentId] = useState("");
  const [enCours, setEnCours] = useState(false);

  // Boutiques (parents possibles pour un entrepôt)
  const boutiquesMeres = boutiques.filter(b => b.type !== "entrepot");

  /* Deux boutiques du même nom : c'est la VILLE qui les distingue.
     Voir src/boutiquesNoms.js pour le défaut que ça répare. */
  const doublons = nomsEnDoublon(boutiques);

  const creer = async () => {
    if (!nom.trim()) return;
    if (typeLieu === "entrepot" && !parentId) return; // un entrepôt doit avoir une boutique parent
    setEnCours(true);
    const { data } = await supabase.from("boutiques")
      .insert({
        proprietaire_id: proprietaireId,
        nom: nom.trim(),
        ville: ville.trim(),
        type: typeLieu,
        parent_id: typeLieu === "entrepot" ? parentId : null,
      })
      .select().single();
    setEnCours(false);
    setNom(""); setVille(""); setTypeLieu("boutique"); setParentId(""); setCreation(false); setOuvert(false);
    if (data) onCreated(data);
  };

  // Suppression d'une boutique : on montre d'abord ce qui sera perdu,
  // puis on exige que le patron retape le nom exact.
  const ouvrirSuppression = async (b) => {
    setASupprimer(b); setConfirmNom(""); setInfos(null); setCreation(false);
    const depots = boutiques.filter(e => e.parent_id === b.id).length;
    try {
      const [{ count: p }, { count: h }] = await Promise.all([
        supabase.from("produits").select("*", { count: "exact", head: true }).eq("boutique_id", b.id),
        supabase.from("historique").select("*", { count: "exact", head: true }).eq("boutique_id", b.id),
      ]);
      setInfos({ produits: p || 0, mouvements: h || 0, depots });
    } catch { setInfos({ produits: null, mouvements: null, depots }); }
  };

  const supprimerBoutique = async () => {
    if (!aSupprimer || confirmNom.trim() !== aSupprimer.nom) return;
    setSuppression(true);
    const { error } = await supabase.from("boutiques").delete().eq("id", aSupprimer.id);
    setSuppression(false);
    if (error) { onStatut && onStatut(msgErreur(error, "La suppression")); return; }
    const supprimee = aSupprimer;
    setASupprimer(null); setConfirmNom(""); setOuvert(false);
    onStatut && onStatut(`🗑️ Boutique « ${supprimee.nom} » supprimée.`);
    onSupprimee && onSupprimee(supprimee);
  };

  /* L'EN-TÊTE AUSSI. Sans ça, le patron choisit la bonne boutique dans la
     liste, puis relit « SUTURA GROUP » en haut de l'écran et ne sait
     toujours pas laquelle des deux il a ouverte. */
  const titre = vueGlobale
    ? "Toutes les boutiques"
    : (villeEnAvant(active, doublons) ? active.ville : (active?.nom || "Ma Boutique"));
  // Quand la ville est passée en titre, le sous-titre redit le nom de
  // l'entreprise — sinon l'en-tête afficherait deux fois « DUEKOUE ».
  const soustitre = vueGlobale
    ? `${boutiques.length} boutique(s)`
    : (villeEnAvant(active, doublons) ? (active?.nom || "") : (active?.ville || ""));

  return (
    <div style={{ position: "relative" }}>
      <button onClick={() => setOuvert(o => !o)}
        style={{ background: "transparent", border: "none", cursor: "pointer", textAlign: "left", padding: 0, display: "flex", alignItems: "center", gap: 6 }}>
        <div>
          <div style={{ fontSize: 15, fontWeight: "bold", color: C.green }}>{titre} <span style={{ fontSize: 11, color: C.muted }}>▼</span></div>
          <div style={{ fontSize: 11, color: C.muted }}>{soustitre}</div>
        </div>
      </button>

      {ouvert && (
        <>
          {/* overlay pour fermer */}
          <div onClick={() => { setOuvert(false); setCreation(false); }}
            style={{ position: "fixed", inset: 0, zIndex: 200 }} />
          <div style={{
            position: "absolute", top: "100%", left: 0, marginTop: 6, zIndex: 201,
            background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 10,
            minWidth: 220, boxShadow: "0 8px 24px rgba(0,0,0,0.4)", overflow: "hidden",
          }}>
            {/* Vue globale (patron seulement) */}
            {peutVoirToutes && boutiques.length > 1 && (
              <button onClick={() => { onGlobale(); setOuvert(false); }}
                style={{ ...itemStyle, color: vueGlobale ? C.green : C.text, fontWeight: vueGlobale ? "bold" : "normal" }}>
                <Icone nom="boutique" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />
                Toutes les boutiques
              </button>
            )}

            {boutiquesMeres.map(b => {
              const depots = boutiques.filter(e => e.type === "entrepot" && e.parent_id === b.id);
              const mienne = b.proprietaire_id === proprietaireId;
              return (
                <div key={b.id}>
                  <div style={{ display: "flex", alignItems: "center" }}>
                    <button onClick={() => { onSelect(b); setOuvert(false); }}
                      style={{ ...itemStyle, flex: 1, color: !vueGlobale && active?.id === b.id ? C.green : C.text, fontWeight: !vueGlobale && active?.id === b.id ? "bold" : "normal" }}>
                      <Icone nom="boutique" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />
                      {villeEnAvant(b, doublons) ? (
                        <>
                          {b.ville}
                          <span style={{ color: C.muted, fontSize: 11, marginLeft: 6 }}>· {b.nom}</span>
                        </>
                      ) : (
                        <>
                          {b.nom}
                          {b.ville && <span style={{ color: C.muted, fontSize: 11, marginLeft: 6 }}>· {b.ville}</span>}
                        </>
                      )}
                    </button>
                    {estPatron && mienne && (
                      <button onClick={() => ouvrirSuppression(b)} title="Supprimer cette boutique" aria-label="Supprimer cette boutique"
                        style={{ flexShrink: 0, background: "transparent", border: "none", color: C.muted, fontSize: 13, cursor: "pointer", padding: "10px 12px" }}><Icone nom="supprimer" taille={16} /></button>
                    )}
                  </div>
                  {depots.map(d => (
                    <div key={d.id} style={{ display: "flex", alignItems: "center" }}>
                      <button onClick={() => { onSelect(d); setOuvert(false); }}
                        style={{ ...itemStyle, flex: 1, paddingLeft: 28, fontSize: 12, color: !vueGlobale && active?.id === d.id ? C.green : C.muted, fontWeight: !vueGlobale && active?.id === d.id ? "bold" : "normal" }}>
                        <Icone nom="stock" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />
                        {d.nom} <span style={{ color: C.blue, fontSize: 11 }}>(dépôt)</span>
                      </button>
                      {estPatron && d.proprietaire_id === proprietaireId && (
                        <button onClick={() => ouvrirSuppression(d)} title="Supprimer ce dépôt" aria-label="Supprimer ce dépôt"
                          style={{ flexShrink: 0, background: "transparent", border: "none", color: C.muted, fontSize: 12, cursor: "pointer", padding: "8px 12px" }}><Icone nom="supprimer" taille={16} /></button>
                      )}
                    </div>
                  ))}
                </div>
              );
            })}

            {/* CONFIRMATION DE SUPPRESSION : on retape le nom exact */}
            {aSupprimer && (
              <div style={{ padding: 12, borderTop: `1px solid ${C.red}44`, background: C.red + "12" }}>
                <div style={{ color: C.red, fontSize: 12, fontWeight: "bold", marginBottom: 6 }}>
                  <Icone nom="alerte" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />
                  Supprimer « {aSupprimer.nom} » ?
                </div>
                <div style={{ color: C.text, fontSize: 11, marginBottom: 8, lineHeight: 1.5 }}>
                  Seront effacés définitivement :
                  <div style={{ color: C.muted, marginTop: 4 }}>
                    {infos
                      ? <>• {infos.produits ?? "?"} produit(s)<br />• {infos.mouvements ?? "?"} mouvement(s) (ventes, dépenses…)<br />• crédits, documents, équipe{infos.depots > 0 ? <><br />• <b style={{ color: C.red }}>{infos.depots} dépôt(s) rattaché(s)</b></> : null}</>
                      : "Calcul en cours…"}
                  </div>
                </div>
                <div style={{ color: C.muted, fontSize: 11, marginBottom: 4 }}>Retape le nom exact pour confirmer :</div>
                <input value={confirmNom} onChange={e => setConfirmNom(e.target.value)} placeholder={aSupprimer.nom}
                  style={{ ...inputStyle, width: "100%", boxSizing: "border-box", marginBottom: 8 }} autoFocus />
                <div style={{ display: "flex", gap: 6 }}>
                  <button onClick={() => { setASupprimer(null); setConfirmNom(""); }}
                    style={{ flex: 1, padding: "8px 0", background: C.surface, color: C.text, border: `1px solid ${C.border}`, borderRadius: 6, cursor: "pointer", fontSize: 12, fontWeight: "bold" }}>
                    Annuler
                  </button>
                  <button onClick={supprimerBoutique} disabled={suppression || confirmNom.trim() !== aSupprimer.nom}
                    style={{ flex: 1, padding: "8px 0", background: confirmNom.trim() === aSupprimer.nom ? C.red : C.muted, color: "#fff", border: "none", borderRadius: 6, cursor: confirmNom.trim() === aSupprimer.nom ? "pointer" : "not-allowed", fontSize: 12, fontWeight: "bold" }}>
                    {suppression ? "..." : "Supprimer"}
                  </button>
                </div>
              </div>
            )}

            {peutCreer && <div style={{ borderTop: `1px solid ${C.border}` }} />}

            {peutCreer && (creation ? (
              <div style={{ padding: 10, display: "flex", flexDirection: "column", gap: 6 }}>
                <div style={{ display: "flex", gap: 6 }}>
                  {[{ id: "boutique", label: "Boutique" }, ...(boutiquesMeres.length > 0 ? [{ id: "entrepot", label: "Entrepôt" }] : [])].map(t => (
                    <button key={t.id} type="button" onClick={() => setTypeLieu(t.id)}
                      style={{ flex: 1, padding: "6px 0", borderRadius: 6, fontSize: 11, fontWeight: "bold", cursor: "pointer",
                        border: `1px solid ${typeLieu === t.id ? C.green : C.border}`,
                        background: typeLieu === t.id ? C.green + "22" : "transparent",
                        color: typeLieu === t.id ? C.green : C.muted }}>
                      {t.label}
                    </button>
                  ))}
                </div>
                {typeLieu === "entrepot" && (
                  <select value={parentId} onChange={e => setParentId(e.target.value)} style={inputStyle}>
                    <option value="">— Rattacher à quelle boutique ? —</option>
                    {boutiquesMeres.map(b => <option key={b.id} value={b.id}>{b.nom}</option>)}
                  </select>
                )}
                <input value={nom} onChange={e => setNom(e.target.value)} placeholder={typeLieu === "entrepot" ? "Nom de l'entrepôt" : "Nom de la boutique"} style={inputStyle} autoFocus />
                <input value={ville} onChange={e => setVille(e.target.value)} placeholder="Ville" style={inputStyle} />
                <div style={{ display: "flex", gap: 6 }}>
                  <button onClick={creer} disabled={enCours || (typeLieu === "entrepot" && !parentId)}
                    style={{ flex: 1, padding: "6px 0", background: (typeLieu === "entrepot" && !parentId) ? C.muted : C.green, color: C.bg, border: "none", borderRadius: 6, fontWeight: "bold", cursor: "pointer", fontSize: 12 }}>
                    {enCours ? "..." : "Créer"}
                  </button>
                  <button onClick={() => setCreation(false)}
                    style={{ padding: "6px 10px", background: "transparent", color: C.muted, border: `1px solid ${C.border}`, borderRadius: 6, cursor: "pointer", fontSize: 12 }}>
                    Annuler
                  </button>
                </div>
              </div>
            ) : (
              <button onClick={() => setCreation(true)} style={{ ...itemStyle, color: C.blue }}>
                <Icone nom="ajouter" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />
                Nouvelle boutique
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

const itemStyle = {
  display: "block", width: "100%", textAlign: "left", padding: "10px 12px",
  background: "transparent", border: "none", cursor: "pointer", fontSize: 13,
};

const inputStyle = {
  width: "100%", minHeight: 44, boxSizing: "border-box",
  padding: "10px 12px", background: C.surface, border: `1px solid ${C.border}`,
  borderRadius: 12, color: C.text, fontSize: 13, outline: "none",
};
