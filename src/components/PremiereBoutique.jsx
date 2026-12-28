import { useState } from "react";
import { C , styleCarte, PAYS_DISPO, PAYS, appliquerPays } from "../theme";
import { Icone } from "../icones";
import { supabase } from "../supabase";
import { msgErreur } from "../erreurs";

// Écran affiché quand le compte n'a aucune boutique :
// après une suppression de données, ou pour un employé pas encore rattaché.
export default function PremiereBoutique({ email, proprietaireId, onCreated, onLogout, onRafraichir }) {
  const [nom, setNom] = useState("");
  const [ville, setVille] = useState("");
  // Pays demandé dès le départ : il décide l'indicatif des numéros (WhatsApp, SMS).
  // Avant, l'app supposait la Côte d'Ivoire pour tout le monde.
  const [pays, setPays] = useState(PAYS.code);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState("");

  /* QUI EST DEVANT L'ÉCRAN — ajouté le 28 décembre 2026.

     Cet écran s'affiche dans deux situations opposées : un patron dont
     le compte est neuf, et un EMPLOYÉ dont l'invitation n'a pas encore
     été reconnue (mauvaise adresse, invitation posée sur une autre
     boutique). Il proposait d'abord « Crée ta boutique », curseur déjà
     dans le champ, et reléguait « Tu es employé ? » en bas en petit.

     Le 27 décembre, un gérant a donc créé sa propre boutique et y a
     chargé 487 articles et 24 ventes. Elles appartenaient à SON compte :
     son patron ouvrait une boutique vide et croyait ses ventes perdues.
     Il a fallu une soirée de SQL pour lui rendre son magasin.

     Désormais on demande AVANT. Tant que la question n'a pas de réponse,
     aucun champ de création n'est affiché, donc aucune boutique ne peut
     naître d'un malentendu. */
  const [qui, setQui] = useState(null); // null | "patron" | "employe"

  const creer = async () => {
    if (!nom.trim()) { setErreur("Donne un nom à ta boutique."); return; }
    setEnCours(true); setErreur("");
    appliquerPays(pays);
    const base = { proprietaire_id: proprietaireId, nom: nom.trim(), ville: ville.trim(), type: "boutique" };
    // On pose le pays sur la boutique pour que les vendeurs en héritent.
    let { data, error } = await supabase.from("boutiques")
      .insert({ ...base, pays: pays })
      .select().single();
    // Migration 48 pas encore passée : la colonne `pays` n'existe pas. On
    // recrée la boutique sans elle — le pays reste enregistré sur l'appareil.
    if (error) {
      const r = await supabase.from("boutiques").insert(base).select().single();
      if (!r.error) { data = r.data; error = null; }
    }
    setEnCours(false);
    if (error) { setErreur(msgErreur(error, "La création")); return; }
    onCreated(data);
  };

  return (
    <div style={{ background: C.bg, color: C.text, minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", padding: 20, fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" }}>
      <div style={{ width: "100%", maxWidth: 420 }}>
        <div style={{ textAlign: "center", marginBottom: 24 }}>
          <div style={{ marginBottom: 8, color: C.green }}><Icone nom="boutique" taille={44} /></div>
          <div style={{ fontSize: 19, fontWeight: "bold" }}>
            {qui === null ? "Bienvenue sur Gollam" : qui === "patron" ? "Crée ta boutique" : "Tu es employé"}
          </div>
          <div style={{ fontSize: 13, color: C.muted, marginTop: 6 }}>
            {qui === null
              ? "Ce compte n'a encore aucune boutique. Dis-nous qui tu es."
              : qui === "patron"
                ? "Donne un nom à ta boutique pour commencer."
                : "Ne crée pas de boutique : ton patron doit t'ajouter à la sienne."}
          </div>
        </div>

        {/* LA QUESTION, AVANT TOUT CHAMP DE CRÉATION */}
        {qui === null && (
          <div style={{ ...styleCarte(), padding: 20 }}>
            <button onClick={() => setQui("patron")}
              style={{ width: "100%", padding: 14, background: C.green, color: C.bg, border: "none",
                borderRadius: 10, fontWeight: "bold", fontSize: 15, cursor: "pointer", textAlign: "left" }}>
              <Icone nom="boutique" taille={16} style={{ verticalAlign: -3, marginRight: 8 }} />
              Je suis le patron
            </button>
            <div style={{ fontSize: 11, color: C.muted, margin: "6px 2px 16px", lineHeight: 1.45 }}>
              C'est ma boutique. Je la crée et j'ajoute mon équipe ensuite.
            </div>

            <button onClick={() => setQui("employe")}
              style={{ width: "100%", padding: 14, background: "transparent", color: C.text,
                border: `1px solid ${C.border}`, borderRadius: 10, fontWeight: "bold", fontSize: 15,
                cursor: "pointer", textAlign: "left" }}>
              <Icone nom="equipe" taille={16} style={{ verticalAlign: -3, marginRight: 8 }} />
              Je travaille dans une boutique
            </button>
            <div style={{ fontSize: 11, color: C.muted, margin: "6px 2px 0", lineHeight: 1.45 }}>
              Gérant ou vendeur. Mon patron m'ajoute, je ne crée rien moi-même.
            </div>
          </div>
        )}

        {qui === "patron" && (
        <div style={{ ...styleCarte(), padding: 20 }}>
          <label style={{ display: "block", fontSize: 11, color: C.muted, fontWeight: "bold", letterSpacing: 0.5, marginBottom: 4 }}>NOM DE LA BOUTIQUE *</label>
          <input value={nom} onChange={e => setNom(e.target.value)} placeholder="Ex : GANGUE.SERVICES" autoFocus
            style={champ} />
          <label style={{ display: "block", fontSize: 11, color: C.muted, fontWeight: "bold", letterSpacing: 0.5, margin: "12px 0 4px" }}>VILLE</label>
          <input value={ville} onChange={e => setVille(e.target.value)} placeholder="Ex : Daloa" style={champ} />
          <label style={{ display: "block", fontSize: 11, color: C.muted, fontWeight: "bold", letterSpacing: 0.5, margin: "12px 0 4px" }}>PAYS *</label>
          <select value={pays} onChange={e => setPays(e.target.value)} style={champ}>
            {PAYS_DISPO.map(p => <option key={p.code} value={p.code}>{p.drapeau} {p.nom} (+{p.indicatif})</option>)}
          </select>
          <div style={{ fontSize: 11, color: C.muted, marginTop: 6, lineHeight: 1.45 }}>
            Sert à joindre tes clients : l'indicatif ajouté devant les numéros locaux. Modifiable ensuite dans Mon compte.
          </div>

          {erreur && <div style={{ color: C.red, fontSize: 12, marginTop: 10 }}>{erreur}</div>}

          <button onClick={creer} disabled={enCours}
            style={{ width: "100%", padding: 13, marginTop: 16, background: enCours ? C.muted : C.green, color: C.bg, border: "none", borderRadius: 10, fontWeight: "bold", fontSize: 15, cursor: "pointer" }}>
            {enCours ? "Création..." : "Créer ma boutique"}
          </button>
        </div>
        )}

        {/* L'EMPLOYÉ PAS ENCORE RATTACHÉ. Aucun champ de création ici :
            l'adresse exacte, et un bouton pour revérifier. */}
        {qui === "employe" && (
        <div style={{ ...styleCarte(), padding: 18 }}>
          <div style={{ fontSize: 13, color: C.text, lineHeight: 1.5 }}>
            Ton patron doit t'ajouter dans <b>Équipe</b> avec <b>exactement</b> cette adresse :
          </div>
          <div style={{ background: C.surface2, borderRadius: 8, padding: "10px 12px", marginTop: 10,
            color: C.text, fontSize: 14, fontWeight: "bold", wordBreak: "break-all", textAlign: "center" }}>{email}</div>
          <div style={{ fontSize: 12, color: C.muted, marginTop: 10, lineHeight: 1.5 }}>
            Dicte-la-lui lettre par lettre. Une lettre qui change, un espace en trop,
            et l'invitation ne te trouvera pas — tu arriverais sur cet écran-ci.
          </div>

          <button onClick={onRafraichir}
            style={{ width: "100%", minHeight: 46, marginTop: 14, background: C.green, color: C.bg,
              border: "none", borderRadius: 10, fontSize: 15, fontWeight: "bold", cursor: "pointer" }}>
            <Icone nom="rafraichir" taille={15} style={{ verticalAlign: -2, marginRight: 6 }} />
            C'est fait, vérifier
          </button>

          <div style={{ fontSize: 12, color: C.yellow, marginTop: 14, lineHeight: 1.5,
            borderTop: `1px solid ${C.border}`, paddingTop: 12 }}>
            <b>Ne crée pas de boutique en attendant.</b> Elle t'appartiendrait, à toi
            et non à ton patron : il ne verrait ni ton stock ni tes ventes.
          </div>
        </div>
        )}

        {qui !== null && (
          <button onClick={() => { setQui(null); setErreur(""); }}
            style={{ width: "100%", padding: 10, marginTop: 12, background: "transparent", color: C.muted,
              border: `1px solid ${C.border}`, borderRadius: 10, fontSize: 13, cursor: "pointer" }}>
            ← Ce n'est pas mon cas
          </button>
        )}

        <button onClick={onLogout}
          style={{ width: "100%", padding: 10, marginTop: 12, background: "transparent", color: C.muted, border: `1px solid ${C.border}`, borderRadius: 10, fontSize: 13, cursor: "pointer" }}>
          Se déconnecter
        </button>
      </div>
    </div>
  );
}

const champ = { width: "100%", boxSizing: "border-box", padding: "11px 14px", background: "var(--surface2)", border: "1px solid var(--border)", borderRadius: 12, color: "var(--text)", fontSize: 14, outline: "none" };
