import { useEffect, useRef, useState } from "react";
import { C } from "../theme";
import { Icone } from "../icones";
import { moteurReconnaissance } from "../vocal";

/* Le micro de la recherche : le commerçant dit le nom, la liste se réduit.

   Il s'AJOUTE au champ texte et à la grille de photos, il ne les remplace
   pas — et cette fois ce n'est pas une précaution de principe. La
   reconnaissance du navigateur envoie le son dehors pour le comprendre :
   sans réseau, elle ne répond pas. Les photos, elles, marchent hors ligne.
   C'est pour ça qu'on les a faites en premier.

   Le bouton n'apparaît pas du tout là où le navigateur ne sait pas écouter :
   un micro qui ne fait jamais rien use la confiance plus vite qu'une
   fonction absente. */
export default function MicroRecherche({ onTexte, onStatut }) {
  const [ecoute, setEcoute] = useState(false);
  const recRef = useRef(null);
  const Moteur = moteurReconnaissance();

  // Relâcher le micro si l'écran se ferme pendant l'écoute. Un micro resté
  // ouvert, le téléphone dans la poche, c'est de la batterie et une petite
  // lumière rouge que personne ne s'explique.
  useEffect(() => () => {
    try { recRef.current?.abort?.(); } catch { /* déjà fermé */ }
    recRef.current = null;
  }, []);

  if (!Moteur) return null;

  const arreter = () => {
    try { recRef.current?.stop?.(); } catch { /* déjà arrêté */ }
    recRef.current = null;
    setEcoute(false);
  };

  const ecouterUneFois = () => {
    if (ecoute) { arreter(); return; }
    let rec;
    try { rec = new Moteur(); } catch { onStatut && onStatut("⚠️ Le micro n'est pas disponible sur ce téléphone."); return; }
    rec.lang = "fr-FR";
    rec.continuous = false;
    rec.interimResults = false;
    rec.maxAlternatives = 3;

    rec.onresult = (e) => {
      /* On remonte toutes les hypothèses du moteur, pas seulement la
         première. Le rapprochement se fait ensuite contre une liste de noms
         connus : si la deuxième hypothèse colle mieux à un article réel,
         c'est elle qui a raison. */
      const dites = [];
      for (const res of e.results) {
        for (let i = 0; i < res.length; i++) dites.push(res[i].transcript);
      }
      setEcoute(false);
      recRef.current = null;
      if (dites.length) onTexte(dites);
    };
    rec.onerror = (e) => {
      setEcoute(false);
      recRef.current = null;
      const code = e?.error;
      if (code === "no-speech") { onStatut && onStatut("🎤 Je n'ai rien entendu. Réessaie en parlant plus près."); return; }
      if (code === "not-allowed" || code === "service-not-allowed") {
        onStatut && onStatut("⚠️ Le micro est bloqué. Autorise-le dans les réglages du navigateur.");
        return;
      }
      if (code === "network") {
        // Le vrai cas de brousse : on dit ce qui marche encore.
        onStatut && onStatut("⚠️ Pas de réseau pour écouter. Utilise les images ou tape le nom.");
        return;
      }
      onStatut && onStatut("⚠️ L'écoute s'est arrêtée. Réessaie.");
    };
    rec.onend = () => { setEcoute(false); recRef.current = null; };

    try { rec.start(); } catch { onStatut && onStatut("⚠️ L'écoute n'a pas démarré. Réessaie."); return; }
    recRef.current = rec;
    setEcoute(true);
  };

  return (
    <button type="button" onMouseDown={(e) => { e.preventDefault(); ecouterUneFois(); }}
      aria-label={ecoute ? "Arrêter l'écoute" : "Dire le nom de l'article"}
      aria-pressed={ecoute}
      title={ecoute ? "J'écoute…" : "Dire le nom de l'article"}
      style={{ flexShrink: 0, width: 40, height: 40, borderRadius: 10, cursor: "pointer",
        background: ecoute ? C.red + "22" : C.surface2,
        color: ecoute ? C.red : C.green,
        border: `1px solid ${ecoute ? C.red + "66" : C.border}`,
        fontSize: 17, lineHeight: 1 }}>
      <Icone nom={ecoute ? "fermer" : "micro"} taille={16} />
    </button>
  );
}
