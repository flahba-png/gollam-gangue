import { useRef, useState } from "react";
import { syntheseDisponible, direTexte } from "./vocal";

/* ÉCOUTER LE NOM D'UN ARTICLE, pour qui ne le lit pas.

   Partagé par le petit menu de recherche et par le grand écran de choix.
   Deux copies de ce code finiraient par diverger, et le commerçant
   entendrait l'article dans un écran et pas dans l'autre.

   Deux sources de son, dans cet ordre :
     1. l'étiquette enregistrée par le patron, quand elle existe ;
     2. sinon le téléphone lit le nom écrit.

   C'est le second cas qui couvre les quatre cents articles que personne
   n'enregistrera jamais — et il marche hors réseau. L'enregistrement
   manuel n'est donc plus la règle, mais le rattrapage des quelques noms
   que la voix de synthèse écorche. */
export const useEcoute = (avecVoix, chargerVoix) => {
  const sons = useRef({});
  const [joue, setJoue] = useState(null);

  const etiquetteDe = (g) => (g?.ids || [g?.id]).find(i => avecVoix && avecVoix.has(i));

  // Presque toujours vrai : à défaut d'étiquette, la synthèse prend le relais.
  const aUneVoix = (g) => !!etiquetteDe(g) || syntheseDisponible();

  const ecouter = async (g) => {
    const id = etiquetteDe(g);
    if (!id || !chargerVoix) { direTexte(g?.nom); return; }
    setJoue(id);
    try {
      if (!sons.current[id]) sons.current[id] = await chargerVoix(id);
      const src = sons.current[id];
      /* L'étiquette annoncée est introuvable (réseau tombé, ligne effacée) :
         on ne reste pas muet, on lit le nom. */
      if (!src) { setJoue(null); direTexte(g?.nom); return; }
      const a = new Audio(src);
      a.onended = () => setJoue(null);
      a.onerror = () => setJoue(null);
      const p = a.play();
      if (p && p.catch) p.catch(() => setJoue(null));
    } catch { setJoue(null); direTexte(g?.nom); }
  };

  return { aUneVoix, ecouter, joue, etiquetteDe };
};
