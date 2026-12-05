import React from "react";
import { C, ESP, R, TAILLES } from "../theme";
import { Icone } from "../icones";

// ============================================================
// ÉTATS VIDES ET CHARGEMENT
// ============================================================
// Deux moments que l'app traitait par un blanc ou une ligne grise en italique,
// et qui sont pourtant les PREMIERS que verra la boutique :
//   - le premier jour, tous les écrans sont vides ;
//   - à chaque ouverture sur une connexion moyenne, les données mettent un
//     instant à venir.
// Un écran blanc à ce moment-là ressemble à une app cassée.

// Écran vide qui propose l'action au lieu de constater le vide.
// « Aucun produit. » ne sert à rien : ce qu'il faut, c'est le bouton qui
// remplit l'écran.
export function EtatVide({ icone = "inventaire", titre, detail, action, libelleAction, compact = false }) {
  return (
    <div style={{
      display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center",
      gap: ESP.sm, padding: compact ? `${ESP.lg}px ${ESP.md}px` : `${ESP.xl}px ${ESP.lg}px`,
    }}>
      <span style={{
        width: 44, height: 44, borderRadius: R.pastille, display: "inline-flex",
        alignItems: "center", justifyContent: "center", background: C.surface2, color: C.muted,
      }}>
        <Icone nom={icone} taille={20} />
      </span>
      <div style={{ fontSize: TAILLES.texte, fontWeight: 600, color: C.text }}>{titre}</div>
      {detail && (
        <div style={{ fontSize: TAILLES.petit, color: C.muted, maxWidth: 280, lineHeight: 1.45 }}>{detail}</div>
      )}
      {action && libelleAction && (
        <button type="button" onClick={action}
          style={{
            marginTop: ESP.xs, display: "inline-flex", alignItems: "center", gap: 7,
            padding: "11px 18px", borderRadius: R.bouton, background: C.green, color: "#FFFFFF",
            border: "none", fontSize: TAILLES.texte, fontWeight: 600, cursor: "pointer",
          }}>
          {libelleAction}
        </button>
      )}
    </div>
  );
}

// Squelette : la forme grise de ce qui va s'afficher.
// Donne à voir la mise en page avant les données, au lieu d'un vide. Ne rend
// rien plus rapide — change seulement la perception, ce qui est exactement ce
// qui se compare quand on met deux logiciels côte à côte.
export function Squelette({ lignes = 4, hauteur = 58 }) {
  return (
    <div aria-hidden="true" style={{ display: "flex", flexDirection: "column", gap: ESP.sm }}>
      {Array.from({ length: lignes }).map((_, i) => (
        <div key={i} className="squelette" style={{ height: hauteur, borderRadius: R.carte }} />
      ))}
    </div>
  );
}

// Variante pour les cartes d'indicateurs du tableau de bord
export function SqueletteKpi({ nombre = 4 }) {
  return (
    <div aria-hidden="true" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: ESP.sm }}>
      {Array.from({ length: nombre }).map((_, i) => (
        <div key={i} className="squelette" style={{ height: 76, borderRadius: R.carte }} />
      ))}
    </div>
  );
}
