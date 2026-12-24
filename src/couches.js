/* ===== LES COUCHES : LES ÉCRANS POSÉS PAR-DESSUS LES AUTRES =====

   Le 19 déc. 2026, valider une vente renvoyait à l'accueil en emportant le
   panier. La cause n'était pas le catalogue d'articles : c'était qu'un écran
   posé par-dessus un autre devait être DÉCLARÉ à la main dans App.jsx, et
   qu'on pouvait l'oublier. Le catalogue, lui, avait fait pire — il gérait
   son propre historique, ce qui faisait mentir le compteur de retour.js.

   En vérifiant, le scanner s'est révélé non déclaré lui aussi : un geste de
   retour avec le scanner à l'image changeait d'écran et faisait perdre la
   vente. Et le commentaire de retour.js affirmait pourtant qu'il était géré.
   Huit autres panneaux étaient dans le même cas.

   Un oubli possible dans neuf écrans n'est pas une inattention, c'est un
   défaut de conception. On supprime donc l'oubli : un écran dit « je suis
   ouvert, voilà comment me fermer » depuis chez lui, en une ligne, et
   l'application l'ajoute toute seule à la pile du geste retour.

   L'ORDRE. Le retour ferme toujours le panneau le plus HAUT, et ici le plus
   haut est le dernier ouvert — vrai par construction : un panneau ouvert
   depuis un autre s'enregistre après lui. On garde l'ordre d'ouverture, et
   il n'y a rien à régler à la main.

   CE QUI NE DOIT PAS S'ENREGISTRER. Un écran dont le retour ne doit RIEN
   fermer n'appelle pas ce crochet : l'écran de verrouillage (un retour ne
   doit jamais déverrouiller) et le premier lancement (on ne saute pas la
   création de sa boutique d'un geste). */
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";

export const ContexteCouches = createContext(null);

/* Côté application : tient la pile et la donne à useRetour. */
export function usePileCouches() {
  const [couches, setCouches] = useState([]);
  const compteur = useRef(0);

  const api = useMemo(() => ({
    ouvrir: (nom, fermer) => {
      const id = ++compteur.current;
      setCouches(liste => [...liste, { id, nom, fermer }]);
      return id;
    },
    refermer: (id) => setCouches(liste => liste.filter(c => c.id !== id)),
  }), []);

  return { couches, api };
}

/* Côté écran : une ligne. `actif` dit si le panneau est à l'image.

   La fermeture passe par une référence, tenue à jour dans son propre effet.
   Elle est réécrite à chaque rendu, et si elle entrait dans les dépendances
   de l'inscription, le panneau se désinscrirait puis se réinscrirait sans
   arrêt — il remonterait alors au-dessus de ceux ouverts après lui, et le
   retour fermerait le mauvais. Cet effet-ci est déclaré EN PREMIER : les
   effets s'exécutent dans l'ordre, la référence est donc déjà juste quand
   l'inscription a lieu. */
export function useCouche(nom, actif, fermer) {
  const api = useContext(ContexteCouches);
  const fermerRef = useRef(null);

  useEffect(() => { fermerRef.current = fermer; });

  useEffect(() => {
    if (!api || !actif) return undefined;
    const id = api.ouvrir(nom, () => fermerRef.current && fermerRef.current());
    return () => api.refermer(id);
  }, [api, nom, actif]);

  useBlocageDefilement(actif);
}

/* ===== LE FOND NE DÉFILE PLUS DERRIÈRE UNE COUCHE =====
   24 décembre 2026.

   « Je vois qu'on peut défiler à travers l'écran ouvert de l'œil. »

   On ouvrait la fiche d'un document, on poussait du doigt pour lire
   la liste des articles, et c'était LA PAGE DU DESSOUS qui bougeait.
   On refermait la fiche sur une liste qui n'était plus là où on
   l'avait laissée.

   Le défaut n'était pas dans cette fiche : useCouche ne s'occupait
   que du bouton retour, et AUCUNE des neuf couches ne bloquait le
   défilement. On le corrige donc ici, une fois, pour toutes.

   LE COMPTEUR EST INDISPENSABLE. Une couche peut s'ouvrir par-dessus
   une autre — le catalogue d'articles par-dessus la saisie, la
   confirmation de rupture par-dessus le catalogue. Sans compteur, la
   première qui se ferme rendrait le défilement alors qu'une autre est
   encore à l'image.

   ON REMET CE QU'ON A TROUVÉ, pas une valeur en dur : un `overflow`
   posé ailleurs par le thème ou par le navigateur survit au passage. */
let couchesOuvertes = 0;
let defilementAvant = "";

function useBlocageDefilement(actif) {
  useEffect(() => {
    if (!actif || typeof document === "undefined") return undefined;
    if (couchesOuvertes === 0) {
      defilementAvant = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    couchesOuvertes += 1;
    return () => {
      couchesOuvertes -= 1;
      if (couchesOuvertes === 0) document.body.style.overflow = defilementAvant;
    };
  }, [actif]);
}
