import { useState, useRef, useEffect } from "react";
import { C, R } from "../theme";
import { Icone } from "../icones";
import { demarrerEnregistrement, arreterEnregistrement } from "../recorder";

/* ÉTIQUETTE VOCALE D'UN ARTICLE

   Le commerçant dit le nom de son produit à voix haute, et le réécoute plus
   tard en touchant sa photo. L'application ne transcrit RIEN : elle rejoue
   le son. C'est ce qui lui permet de fonctionner hors ligne, dans n'importe
   quelle langue, et de ne jamais se tromper — il n'y a rien à comprendre.

   Deux secondes suffisent pour un nom de produit, et la durée est bornée :
   une étiquette qui dure trente secondes ne serait ni réécoutée ni
   transportable. */

export const DUREE_MAX_S = 4;
const FORMAT = { rate: 8000, bits: 8 };

const blobEnDataUrl = (blob) => new Promise((resolve, reject) => {
  const l = new FileReader();
  l.onerror = reject;
  l.onload = () => resolve(l.result);
  l.readAsDataURL(blob);
});

export default function EtiquetteVocale({ valeur = "", onChange, onStatut }) {
  const [enCours, setEnCours] = useState(false);
  const [secondes, setSecondes] = useState(0);
  const [lecture, setLecture] = useState(false);
  const minuteur = useRef(null);
  const audioRef = useRef(null);

  // Un enregistrement laissé en cours continuerait d'occuper le micro après
  // la fermeture de la fiche : on le coupe au démontage.
  useEffect(() => () => {
    if (minuteur.current) clearInterval(minuteur.current);
    arreterEnregistrement(true).catch(() => {});
  }, []);

  const arreter = async (annuler = false) => {
    if (minuteur.current) { clearInterval(minuteur.current); minuteur.current = null; }
    setEnCours(false); setSecondes(0);
    let blob;
    try { blob = await arreterEnregistrement(annuler, FORMAT); }
    catch { onStatut && onStatut("Enregistrement interrompu."); return; }
    if (annuler || !blob) return;
    try { onChange(await blobEnDataUrl(blob)); }
    catch { onStatut && onStatut("Enregistrement illisible. Recommence."); }
  };

  const demarrer = async () => {
    try { await demarrerEnregistrement(); }
    catch {
      onStatut && onStatut("Micro inaccessible. Autorise le micro pour cette application dans ton navigateur.");
      return;
    }
    setEnCours(true); setSecondes(0);
    minuteur.current = setInterval(() => {
      setSecondes(s => {
        if (s + 1 >= DUREE_MAX_S) { arreter(false); return DUREE_MAX_S; }
        return s + 1;
      });
    }, 1000);
  };

  const ecouter = () => {
    if (!valeur) return;
    const a = audioRef.current;
    if (!a) return;
    setLecture(true);
    a.currentTime = 0;
    const p = a.play();
    if (p && p.catch) p.catch(() => { setLecture(false); onStatut && onStatut("Lecture impossible sur cet appareil."); });
  };

  const styleBouton = (fond, bord, blanc) => ({
    display: "flex", alignItems: "center", justifyContent: "center", gap: 5,
    flex: 1, minWidth: 0, padding: "10px 0", background: fond,
    color: blanc ? "#fff" : C.text, border: `1px solid ${bord}`,
    borderRadius: R.petit, fontSize: 12, fontWeight: 600, cursor: "pointer",
  });

  return (
    <div>
      <div style={{ fontSize: 11, color: C.muted, fontWeight: "bold", letterSpacing: 0.5, marginBottom: 6 }}>
        NOM À VOIX HAUTE (facultatif)
      </div>
      <div style={{ display: "flex", gap: 6, alignItems: "stretch" }}>
        {enCours ? (
          <button type="button" onClick={() => arreter(false)} aria-label="Arrêter l'enregistrement"
            style={styleBouton(C.red, C.red, true)}>
            <Icone nom="micro" taille={14} />{`Arrêter · ${DUREE_MAX_S - secondes}s`}
          </button>
        ) : (
          <button type="button" onClick={demarrer}
            aria-label={valeur ? "Refaire l'enregistrement" : "Enregistrer le nom à voix haute"}
            style={styleBouton(C.surface2, C.border)}>
            <Icone nom="micro" taille={14} />{valeur ? "Refaire" : "Enregistrer"}
          </button>
        )}

        {valeur && !enCours && (
          <button type="button" onClick={ecouter} aria-label="Écouter le nom enregistré"
            style={styleBouton(C.surface2, C.border)}>
            <span aria-hidden="true">▶</span>{lecture ? "…" : "Écouter"}
          </button>
        )}

        {valeur && !enCours && (
          <button type="button" onClick={() => onChange("")} aria-label="Retirer le son"
            style={{ padding: "9px 12px", background: C.red + "18", color: C.red,
              border: `1px solid ${C.red}44`, borderRadius: 8, fontSize: 12, cursor: "pointer" }}>Retirer</button>
        )}
      </div>
      {valeur && (
        <audio ref={audioRef} src={valeur} onEnded={() => setLecture(false)}
          onError={() => setLecture(false)} style={{ display: "none" }} />
      )}
      <div style={{ fontSize: 11, color: C.muted, marginTop: 5 }}>
        Dis le nom de l'article. Il sera rejoué tel quel, dans ta langue.
      </div>
    </div>
  );
}
