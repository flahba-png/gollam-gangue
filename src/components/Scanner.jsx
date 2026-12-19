import { useEffect, useRef, useState } from "react";
import { C } from "../theme";
import { Icone } from "../icones";
import { useBloquerFond } from "../defilement";
import { useCouche } from "../couches";

// Modal de scan code-barres via la caméra arrière du téléphone.
// La librairie html5-qrcode (~350 Ko) est chargée dynamiquement à l'ouverture
// du scanner, pour ne pas alourdir le démarrage de l'app.
// Robuste : si la caméra est refusée/indisponible, on affiche un message
// au lieu de planter (toutes les opérations html5-qrcode sont protégées).
export default function Scanner({ onScan, onClose }) {
  /* LE SCANNER S'INSCRIT ICI, PAS CHEZ CEUX QUI L'OUVRENT.

     Il est ouvert depuis trois écrans — la vente, les documents et le
     stock — et aucun des trois ne le déclarait. Un geste de retour avec le
     scanner à l'image changeait donc d'écran, et en pleine vente cela
     faisait perdre le panier. Le commentaire en tête de retour.js
     affirmait pourtant qu'il était géré ; trouvé le 19 déc. 2026 en
     vérifiant toute l'application. En s'inscrivant depuis ici, les trois
     emplacements sont couverts d'un coup, et un quatrième le serait aussi.
     Le composant n'existe que lorsqu'il est à l'image, d'où le `true`. */
  useCouche("scanner", true, () => onClose && onClose());
  // Tant que ce panneau est ouvert, la page du fond ne défile plus.
  useBloquerFond(true);
  const [erreur, setErreur] = useState("");
  const scannerRef = useRef(null);
  const scanneRef = useRef(false); // évite les doubles lectures

  useEffect(() => {
    let annule = false;
    let stopper = async () => {};

    import("html5-qrcode").then(({ Html5Qrcode, Html5QrcodeScannerState }) => {
      if (annule) return;

      // Arrête proprement le scanner sans jamais lever d'erreur
      stopper = async () => {
        const scanner = scannerRef.current;
        if (!scanner) return;
        try {
          const etat = scanner.getState && scanner.getState();
          if (etat === Html5QrcodeScannerState.SCANNING || etat === Html5QrcodeScannerState.PAUSED) {
            await scanner.stop();
          }
        } catch { /* ignore */ }
        try { scanner.clear(); } catch { /* ignore */ }
      };

      const scanner = new Html5Qrcode("reader");
      scannerRef.current = scanner;

      scanner.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 250, height: 160 } },
        (decodedText) => {
          if (scanneRef.current) return;
          scanneRef.current = true;
          stopper().finally(() => onScan(decodedText));
        },
        () => {} // erreurs de frame ignorées
      ).catch((e) => {
        console.warn("Caméra indisponible :", e?.message || e);
        setErreur("Caméra indisponible. Autorise l'accès à la caméra dans ton navigateur, ou saisis le produit manuellement.");
      });
    }).catch(() => setErreur("Scanner indisponible. Vérifie ta connexion puis réessaie."));

    return () => { annule = true; stopper(); };
  }, [onScan]);

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(0,0,0,0.92)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "calc(20px + var(--marge-haut)) 20px calc(20px + var(--marge-bas))" }}>
      <div style={{ color: C.text, fontSize: 14, fontWeight: "bold", marginBottom: 14 }}><Icone nom="photo" taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />Vise le code-barres</div>

      <div id="reader" style={{ width: "100%", maxWidth: 340, borderRadius: 12, overflow: "hidden", background: "#000", minHeight: 120 }} />

      {erreur && (
        <div style={{ color: C.red, fontSize: 12, textAlign: "center", marginTop: 14, maxWidth: 300 }}>{erreur}</div>
      )}

      <button onClick={onClose}
        style={{ marginTop: 22, padding: "10px 28px", background: C.surface, color: C.text, border: `1px solid ${C.border}`, borderRadius: 10, fontSize: 14, fontWeight: "bold", cursor: "pointer" }}>
        Fermer
      </button>
    </div>
  );
}
