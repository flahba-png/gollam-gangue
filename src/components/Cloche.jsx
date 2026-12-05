import React, { useState, useEffect, useRef } from "react";
import { C, fmt, styleCarte } from "../theme";
import { Icone } from "../icones";
import { compterUrgentes } from "../alertes";

// La cloche de l'en-tête : tout ce qui demande une action, au même endroit.
//
// Le chiffre rouge ne compte que les alertes URGENTES. Si la pastille se
// colore pour trois produits bientôt épuisés, le commerçant apprend à ne plus
// la regarder — et le jour où 251 500 F dorment dehors, il ne la voit pas non
// plus.
export default function Cloche({ alertes = [], onAller }) {
  const [ouvert, setOuvert] = useState(false);
  const zone = useRef(null);
  const urgentes = compterUrgentes(alertes);

  // Un clic ailleurs referme : sur un téléphone, on ne vise pas la croix.
  useEffect(() => {
    if (!ouvert) return;
    const dehors = (e) => { if (zone.current && !zone.current.contains(e.target)) setOuvert(false); };
    const echap = (e) => { if (e.key === "Escape") setOuvert(false); };
    document.addEventListener("mousedown", dehors);
    document.addEventListener("keydown", echap);
    return () => { document.removeEventListener("mousedown", dehors); document.removeEventListener("keydown", echap); };
  }, [ouvert]);

  const couleur = { urgent: C.red, attention: C.yellow, info: C.muted };

  return (
    <div ref={zone} style={{ position: "relative" }}>
      <button onClick={() => setOuvert(o => !o)}
        aria-label={alertes.length ? `Alertes (${alertes.length})` : "Alertes"}
        style={{ position: "relative", background: "transparent", border: "none", color: C.text, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", padding: 0 }}>
        <Icone nom="alerte" taille={20} />
        {alertes.length > 0 && (
          <span style={{
            position: "absolute", top: 6, right: 4, minWidth: urgentes ? 16 : 8, height: urgentes ? 16 : 8,
            borderRadius: 999, background: urgentes ? C.red : C.yellow, color: "#fff",
            fontSize: 10, fontWeight: "bold", lineHeight: "16px", textAlign: "center",
            padding: urgentes ? "0 3px" : 0,
          }}>
            {urgentes || ""}
          </span>
        )}
      </button>

      {/* Panneau positionné par rapport à l'écran, pas à la cloche : aligné sur
          elle, il débordait de 41 px à gauche et coupait le texte, parce que la
          cloche n'est pas au bord de l'en-tête. Avec left et right posés et
          marginLeft auto, il se colle à droite sur grand écran et reste dans la
          page sur un téléphone. */}
      {ouvert && (
        <div style={{
          ...styleCarte(), position: "fixed", top: 56, left: 12, right: 12,
          width: "auto", maxWidth: 320, marginLeft: "auto",
          padding: 8, zIndex: 60, boxShadow: "0 10px 30px rgba(0,0,0,0.18)", maxHeight: "70vh", overflowY: "auto",
        }}>
          {alertes.length === 0 ? (
            <div style={{ padding: "22px 14px", textAlign: "center", color: C.muted, fontSize: 13, lineHeight: 1.6 }}>
              Rien ne demande ton attention.<br />Tes crédits et ton stock sont à jour.
            </div>
          ) : alertes.map(a => (
            <button key={a.id}
              onClick={() => { setOuvert(false); onAller && onAller(a.onglet); }}
              style={{
                width: "100%", display: "flex", gap: 10, alignItems: "flex-start", textAlign: "left",
                padding: "10px 8px", background: "transparent", border: "none", borderRadius: 8, cursor: "pointer",
              }}>
              <span style={{ color: couleur[a.ton], flexShrink: 0, marginTop: 1 }}>
                <Icone nom={a.icone} taille={17} />
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontSize: 13, fontWeight: 600, color: C.text }}>{a.titre}</span>
                {a.detail && (
                  <span style={{ display: "block", fontSize: 11, color: C.muted, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {a.detail}
                  </span>
                )}
              </span>
              {a.montant > 0 && (
                <span style={{ fontSize: 13, fontWeight: "bold", color: C.red, whiteSpace: "nowrap" }}>
                  {fmt(a.montant)}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
