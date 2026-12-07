import React, { useState, useEffect, useRef } from "react";
import { C, ESP, R, TAILLES, DEGRADE } from "../theme";
import { Icone } from "../icones";
import { LONGUEUR_CODE, ESSAIS_AVANT_BLOCAGE } from "../verrou";

// ============================================================
// ÉCRAN DE DÉVERROUILLAGE / CRÉATION DU CODE
// ============================================================
// Un seul composant pour les deux moments, parce que c'est le même geste :
//   - mode "ouvrir" : taper son code pour entrer
//   - mode "creer"  : choisir un code, puis le confirmer

const CHIFFRES = ["1", "2", "3", "4", "5", "6", "7", "8", "9", null, "0", "effacer"];

export default function Verrou({
  mode = "ouvrir",        // "ouvrir" | "creer"
  nom = "",
  comptes = [],           // les gens inscrits sur cet appareil : [{nom, email}]
  onValider,              // (code, email) => Promise<{ ok, err }>
  onOublie,               // mode "ouvrir" : repasser par email + mot de passe
  onAjouter,              // mode "ouvrir" : inscrire quelqu'un de plus ici
  onAnnuler,              // mode "creer" : renoncer au code
  message = "",
  essais = 0,
}) {
  // Sur l'appareil du comptoir, plusieurs personnes ont chacune leur code.
  // On demande donc QUI avant de demander le code — sinon on ne saurait pas
  // quel paquet chiffré essayer d'ouvrir.
  // Une seule personne : on garde l'ancien parcours, direct au clavier.
  const [choisi, setChoisi] = useState(() => (comptes.length === 1 ? comptes[0] : null));
  const [code, setCode] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [etape, setEtape] = useState("saisie");   // saisie | confirmer
  const [erreur, setErreur] = useState("");
  const [occupe, setOccupe] = useState(false);
  const champRef = useRef(null);

  const enCours = etape === "confirmer" ? confirmation : code;
  const poser = etape === "confirmer" ? setConfirmation : setCode;

  // Validation dès que le code est complet : aucun bouton "OK" à chercher.
  useEffect(() => {
    if (enCours.length !== LONGUEUR_CODE || occupe) return;

    if (mode === "creer" && etape === "saisie") {
      setEtape("confirmer");
      setErreur("");
      return;
    }
    if (mode === "creer" && etape === "confirmer") {
      if (confirmation !== code) {
        setErreur("Les deux codes ne sont pas les mêmes. Recommence.");
        setCode(""); setConfirmation(""); setEtape("saisie");
        return;
      }
    }

    (async () => {
      setOccupe(true);
      setErreur("");
      const r = await onValider(code, choisi?.email);
      setOccupe(false);
      if (!r || r.ok === false) {
        setErreur((r && r.err) || "Code incorrect.");
        setCode(""); setConfirmation(""); setEtape("saisie");
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enCours]);

  const taper = (c) => {
    if (occupe) return;
    if (c === "effacer") { poser(enCours.slice(0, -1)); return; }
    if (enCours.length >= LONGUEUR_CODE) return;
    poser(enCours + c);
  };

  // Clavier physique (ordinateur) : on accepte la frappe directe
  useEffect(() => {
    const h = (e) => {
      if (/^\d$/.test(e.key)) taper(e.key);
      else if (e.key === "Backspace") taper("effacer");
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });

  const titre = mode === "creer"
    ? (etape === "confirmer" ? "Retape ton code" : "Choisis un code")
    : ((choisi?.nom || nom) ? `Bonjour ${choisi?.nom || nom}` : "Code de déverrouillage");

  const sousTitre = mode === "creer"
    ? (etape === "confirmer"
        ? "Une seconde fois, pour être sûr de ne pas l'oublier."
        : `${LONGUEUR_CODE} chiffres. Il remplacera ton mot de passe à chaque ouverture.`)
    : `Tape tes ${LONGUEUR_CODE} chiffres pour ouvrir Gollam.`;

  // ---------- QUI TRAVAILLE ? ----------
  if (mode === "ouvrir" && comptes.length > 1 && !choisi) {
    return (
      <div style={{
        position: "fixed", inset: 0, zIndex: 900, background: C.bg,
        display: "flex", flexDirection: "column", alignItems: "center",
        padding: `calc(${ESP.xl}px + env(safe-area-inset-top)) ${ESP.lg}px ${ESP.lg}px`,
        overflowY: "auto",
      }}>
        <div style={{ width: "100%", maxWidth: 340 }}>
          <div style={{
            width: 56, height: 56, borderRadius: R.pastille, background: DEGRADE,
            display: "flex", alignItems: "center", justifyContent: "center", color: "#FFFFFF",
            marginBottom: ESP.lg, marginLeft: "auto", marginRight: "auto",
          }}>
            <Icone nom="equipe" taille={26} />
          </div>
          <h1 style={{ fontSize: TAILLES.gros, fontWeight: 700, color: C.text, textAlign: "center" }}>Qui travaille ?</h1>
          <p style={{ fontSize: TAILLES.petit, color: C.muted, textAlign: "center", marginTop: ESP.xs, lineHeight: 1.45 }}>
            Touche ton nom, puis tape tes {LONGUEUR_CODE} chiffres.
          </p>
          {message && (
            <p style={{ fontSize: TAILLES.petit, color: C.yellow, textAlign: "center", marginTop: ESP.sm, lineHeight: 1.45 }}>{message}</p>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: ESP.sm, marginTop: ESP.xl }}>
            {comptes.map((c) => (
              <button key={c.email} onClick={() => { setChoisi(c); setCode(""); setErreur(""); }}
                style={{
                  display: "flex", alignItems: "center", gap: ESP.md, width: "100%",
                  padding: `${ESP.md}px`, background: C.surface, color: C.text,
                  border: `1px solid ${C.border}`, borderRadius: R.carte,
                  fontSize: TAILLES.texte, cursor: "pointer", textAlign: "left",
                }}>
                <span style={{
                  width: 40, height: 40, borderRadius: R.pastille, flexShrink: 0,
                  background: C.green + "22", color: C.green,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: 16, fontWeight: 700,
                }}>{(c.nom || c.email || "?").charAt(0).toUpperCase()}</span>
                <span style={{ minWidth: 0, flex: 1 }}>
                  <span style={{ display: "block", fontWeight: 600 }}>{c.nom || c.email}</span>
                  <span style={{ display: "block", fontSize: TAILLES.petit, color: C.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.email}</span>
                </span>
                <span style={{ color: C.muted }}>›</span>
              </button>
            ))}
          </div>

          {onAjouter && (
            <button onClick={onAjouter}
              style={{
                width: "100%", marginTop: ESP.lg, padding: `${ESP.md}px`,
                background: "transparent", color: C.muted,
                border: `1px dashed ${C.border}`, borderRadius: R.carte,
                fontSize: TAILLES.petit, cursor: "pointer",
              }}>
              + Ajouter quelqu'un sur cet appareil
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div style={{
      position: "fixed", inset: 0, zIndex: 900, background: C.bg,
      display: "flex", flexDirection: "column", alignItems: "center",
      padding: `calc(${ESP.xl}px + env(safe-area-inset-top)) ${ESP.lg}px ${ESP.lg}px`,
      overflowY: "auto",
    }}>
      <div style={{ width: "100%", maxWidth: 340, display: "flex", flexDirection: "column", alignItems: "center" }}>

        <div style={{
          width: 56, height: 56, borderRadius: R.pastille, background: DEGRADE,
          display: "flex", alignItems: "center", justifyContent: "center", color: "#FFFFFF",
          marginBottom: ESP.lg,
        }}>
          <Icone nom={mode === "creer" ? "cle" : "verrou"} taille={26} />
        </div>

        <h1 style={{ fontSize: TAILLES.gros, fontWeight: 700, color: C.text, textAlign: "center" }}>{titre}</h1>
        <p style={{ fontSize: TAILLES.petit, color: C.muted, textAlign: "center", marginTop: ESP.xs, lineHeight: 1.45 }}>
          {sousTitre}
        </p>

        {/* Les points : on voit combien de chiffres sont tapés, jamais lesquels */}
        <div role="status" aria-label={`${enCours.length} chiffre sur ${LONGUEUR_CODE}`}
          style={{ display: "flex", gap: 12, margin: `${ESP.xl}px 0 ${ESP.md}px` }}>
          {Array.from({ length: LONGUEUR_CODE }).map((_, i) => (
            <span key={i} style={{
              width: 13, height: 13, borderRadius: R.pastille,
              background: i < enCours.length ? C.green : "transparent",
              border: `2px solid ${i < enCours.length ? C.green : C.border}`,
              transition: "background .12s ease, border-color .12s ease",
            }} />
          ))}
        </div>

        <div style={{ minHeight: 40, textAlign: "center" }}>
          {occupe && <span style={{ fontSize: TAILLES.petit, color: C.muted }}>Vérification…</span>}
          {!occupe && (erreur || message) && (
            <span style={{
              display: "inline-flex", alignItems: "center", gap: 6,
              fontSize: TAILLES.petit, fontWeight: 600,
              color: essais >= ESSAIS_AVANT_BLOCAGE ? C.red : C.yellow,
            }}>
              <Icone nom="alerte" taille={14} />{erreur || message}
            </span>
          )}
        </div>

        {/* Champ réel, invisible : fait apparaître le clavier numérique du
            téléphone si la personne préfère, et porte l'accessibilité. */}
        <input
          ref={champRef} type="tel" inputMode="numeric" autoComplete="off"
          aria-label="Code de déverrouillage" value={enCours}
          onChange={(e) => poser(e.target.value.replace(/\D/g, "").slice(0, LONGUEUR_CODE))}
          style={{ position: "absolute", opacity: 0, width: 1, height: 1, pointerEvents: "none" }}
        />

        {/* Pavé numérique : grosses cibles, utilisable au pouce debout */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: ESP.md, width: "100%" }}>
          {CHIFFRES.map((c, i) => c === null ? <span key={i} /> : (
            <button key={i} type="button" onClick={() => taper(c)} disabled={occupe}
              aria-label={c === "effacer" ? "Effacer le dernier chiffre" : c}
              style={{
                height: 62, borderRadius: R.carte, cursor: occupe ? "default" : "pointer",
                border: "none", background: c === "effacer" ? "transparent" : C.surface,
                color: C.text, fontSize: 24, fontWeight: 500,
                boxShadow: c === "effacer" ? "none" : "0 1px 3px rgba(0,0,0,0.07)",
                display: "flex", alignItems: "center", justifyContent: "center",
              }}>
              {c === "effacer" ? <Icone nom="retour" taille={22} /> : c}
            </button>
          ))}
        </div>

        <div style={{ marginTop: ESP.xl, display: "flex", flexDirection: "column", gap: ESP.sm, alignItems: "center" }}>
          {mode === "ouvrir" && onOublie && (
            <button type="button" onClick={onOublie} data-puce
              style={{ background: "transparent", border: "none", color: C.blue, fontSize: TAILLES.petit, fontWeight: 600, cursor: "pointer", padding: ESP.sm }}>
              J'ai oublié mon code
            </button>
          )}
          {mode === "creer" && onAnnuler && (
            <button type="button" onClick={onAnnuler} data-puce
              style={{ background: "transparent", border: "none", color: C.muted, fontSize: TAILLES.petit, cursor: "pointer", padding: ESP.sm }}>
              Plus tard
            </button>
          )}
        </div>

        {mode === "ouvrir" && (
          <p style={{ fontSize: 10, color: C.muted, textAlign: "center", marginTop: ESP.md, maxWidth: 280, lineHeight: 1.5 }}>
            Sans ce code, les données de cette boutique restent illisibles sur ce téléphone.
          </p>
        )}
      </div>
    </div>
  );
}
