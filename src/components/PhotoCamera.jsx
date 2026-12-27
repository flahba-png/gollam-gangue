import { useEffect, useRef, useState } from "react";
import { C, R, TAILLES, ESP } from "../theme";
import { Icone } from "../icones";
import { useBloquerFond } from "../defilement";
import { useCouche } from "../couches";

/* ══════════════════════════════════════════════════════════════════
   PRENDRE LA PHOTO DANS GOLLAM — 27 décembre 2026.

   Signalé sur le téléphone d'un client : « quand on essaie de choisir
   une photo pour un article, ça rouvre l'application et puis ça prend
   pas. » Android, appareil photo.

   LA CAUSE. Depuis le 14 décembre, le bouton « Appareil photo » est un
   `<input type="file" capture="environment">`. Ce champ ne prend pas
   de photo : il demande à ANDROID de lancer son application appareil
   photo. Gollam passe alors à l'arrière-plan. Sur un téléphone chargé
   — et l'appareil photo est ce qu'il y a de plus gourmand — Android
   tue l'application en arrière-plan pour récupérer la mémoire. Au
   retour, la PWA redémarre à zéro : l'écran d'édition n'existe plus,
   le champ qui attendait le fichier non plus. La photo n'a nulle part
   où revenir. D'où « ça rouvre l'application et ça prend pas ».

   Ce n'est pas un bug qu'on corrige dans le champ : tant qu'on passe
   la main à une autre application, le risque reste entier.

   LA CORRECTION. On ne sort plus de Gollam. La caméra s'affiche DANS
   l'application, l'image est figée sur une toile et rendue telle
   quelle. Aucun changement d'application, donc rien à tuer, et la
   photo ne peut plus se perdre en chemin.

   LA GALERIE, ELLE, NE BOUGE PAS. Choisir une image déjà prise ouvre
   un sélecteur beaucoup plus léger que l'appareil photo, et il a
   toujours marché. On ne répare pas ce qui n'est pas cassé.

   ET SI LA CAMÉRA REFUSE — autorisation déclinée, appareil occupé par
   une autre application, navigateur trop ancien — on le dit, et on
   propose la galerie. Jamais un écran noir sans explication.
   ══════════════════════════════════════════════════════════════════ */

export default function PhotoCamera({ onPhoto, onGalerie, onClose, titre = "Prends la photo de l'article" }) {
  useCouche("photo-camera", true, () => onClose && onClose());
  useBloquerFond(true);

  const videoRef = useRef(null);
  const fluxRef = useRef(null);
  const [erreur, setErreur] = useState("");
  const [prete, setPrete] = useState(false);
  const [occupe, setOccupe] = useState(false);

  useEffect(() => {
    let annule = false;

    /* COUPER LA CAMÉRA EST AUSSI IMPORTANT QUE L'ALLUMER.

       Un flux laissé ouvert garde la lampe témoin allumée, vide la
       batterie, et empêche toute autre application d'utiliser
       l'appareil photo — y compris le scanner de codes-barres de
       Gollam. On l'arrête dans tous les cas de sortie. */
    const couper = () => {
      const flux = fluxRef.current;
      if (!flux) return;
      try { flux.getTracks().forEach(t => t.stop()); } catch { /* déjà coupé */ }
      fluxRef.current = null;
    };

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setErreur("Ce téléphone ne permet pas de prendre la photo dans l'application. Choisis-en une dans la galerie.");
        return;
      }
      try {
        const flux = await navigator.mediaDevices.getUserMedia({
          // La caméra arrière, celle qu'on pointe vers l'article.
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 960 } },
          audio: false,
        });
        if (annule) { flux.getTracks().forEach(t => t.stop()); return; }
        fluxRef.current = flux;
        if (videoRef.current) {
          videoRef.current.srcObject = flux;
          // `playsInline` et la lecture explicite : sans ça, certains
          // navigateurs mobiles passent en plein écran natif — on
          // retomberait dans le changement d'application qu'on évite.
          await videoRef.current.play().catch(() => {});
        }
        setPrete(true);
      } catch (e) {
        const nom = e?.name || "";
        setErreur(
          nom === "NotAllowedError"
            ? "Tu as refusé l'accès à l'appareil photo. Autorise-le dans les réglages du téléphone, ou choisis une image dans la galerie."
            : nom === "NotFoundError"
              ? "Aucun appareil photo trouvé sur ce téléphone. Choisis une image dans la galerie."
              : "L'appareil photo n'a pas pu s'ouvrir (il est peut-être utilisé par une autre application). Ferme les autres applications, ou choisis une image dans la galerie.");
      }
    })();

    return () => { annule = true; couper(); };
  }, []);

  const declencher = () => {
    const v = videoRef.current;
    if (!v || !prete || occupe) return;
    setOccupe(true);
    try {
      const toile = document.createElement("canvas");
      toile.width = v.videoWidth || 1280;
      toile.height = v.videoHeight || 960;
      toile.getContext("2d").drawImage(v, 0, 0, toile.width, toile.height);
      /* On rend un blob, pas une image encodée en texte : c'est ce que
         `compresserPhoto` attend déjà pour un fichier choisi dans la
         galerie. Les deux chemins se rejoignent ici, et il n'y a donc
         qu'une seule façon de traiter une photo dans l'application. */
      toile.toBlob((blob) => {
        setOccupe(false);
        if (!blob) { setErreur("La photo n'a pas pu être enregistrée. Réessaie."); return; }
        onPhoto(blob);
      }, "image/jpeg", 0.92);
    } catch {
      setOccupe(false);
      setErreur("La photo n'a pas pu être prise. Réessaie, ou choisis une image dans la galerie.");
    }
  };

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(0,0,0,0.94)",
      display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
      padding: "calc(20px + var(--marge-haut)) 20px calc(20px + var(--marge-bas))" }}>

      <div style={{ color: "#FFFFFF", fontSize: TAILLES.texte, fontWeight: "bold", marginBottom: ESP.md }}>
        <Icone nom="photo" taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />{titre}
      </div>

      {!erreur && (
        <video ref={videoRef} playsInline muted autoPlay
          style={{ width: "100%", maxWidth: 360, aspectRatio: "4 / 3", objectFit: "cover",
            borderRadius: R.carte, background: "#000" }} />
      )}

      {erreur && (
        <div style={{ color: "#FFFFFF", fontSize: TAILLES.texte, textAlign: "center", maxWidth: 320, lineHeight: 1.5 }}>
          {erreur}
        </div>
      )}

      <div style={{ display: "flex", gap: ESP.sm, marginTop: ESP.xl, alignItems: "center" }}>
        <button onClick={onClose}
          style={{ padding: "11px 20px", background: "transparent", color: "#FFFFFF",
            border: "1px solid rgba(255,255,255,0.35)", borderRadius: R.bouton,
            fontSize: TAILLES.texte, cursor: "pointer" }}>
          Fermer
        </button>

        {!erreur && (
          <button onClick={declencher} disabled={!prete || occupe} aria-label="Prendre la photo"
            style={{ width: 68, height: 68, borderRadius: "50%", background: prete ? "#FFFFFF" : "rgba(255,255,255,0.35)",
              border: "4px solid rgba(255,255,255,0.5)", cursor: prete ? "pointer" : "not-allowed",
              display: "flex", alignItems: "center", justifyContent: "center" }}>
            <span style={{ color: C.green, display: "flex" }}><Icone nom="photo" taille={26} /></span>
          </button>
        )}

        {onGalerie && (
          <button onClick={onGalerie}
            style={{ padding: "11px 20px", background: "rgba(255,255,255,0.12)", color: "#FFFFFF",
              border: "1px solid rgba(255,255,255,0.35)", borderRadius: R.bouton,
              fontSize: TAILLES.texte, cursor: "pointer" }}>
            Galerie
          </button>
        )}
      </div>

      {!erreur && !prete && (
        <div style={{ color: "rgba(255,255,255,0.75)", fontSize: TAILLES.petit, marginTop: ESP.md }}>
          Ouverture de l'appareil photo…
        </div>
      )}
    </div>
  );
}
