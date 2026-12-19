import { useEffect, useRef, useState } from "react";

/* ===== Le geste « retour » du téléphone =====

   Avant, l'app ignorait complètement l'historique du navigateur. Un vendeur
   qui avait ouvert Réglages et qui glissait depuis le bord de l'écran — ou
   appuyait sur le bouton retour d'Android — ne fermait pas le panneau : il
   QUITTAIT l'app. En pleine vente.

   Le principe. Chaque écran posé par-dessus les autres ajoute une entrée
   d'historique en s'ouvrant ; le geste de retour la consomme et ferme ce
   panneau au lieu de quitter.

   CE FICHIER EST LA SEULE AUTORITÉ SUR L'HISTORIQUE. Aucun écran ne doit
   empiler ou dépiler de son côté : le compteur ci-dessous deviendrait faux.
   Le catalogue d'articles l'a fait un jour, et le 19 déc. 2026 valider une
   vente renvoyait à l'accueil en emportant le panier. Un écran s'annonce
   donc comme une COUCHE, il ne touche pas à l'historique.

   Et il doit vraiment s'annoncer : un panneau ouvert qui ne figure dans
   aucune couche laisse croire que rien n'est ouvert, et le retour ferme
   alors ce qu'il y a en dessous — il change d'écran pendant que le panneau
   est encore à l'image. Ce commentaire affirmait que le Scanner était géré
   alors qu'il ne figurait nulle part ; corrigé le 19 déc. 2026. Avant
   d'ajouter un écran par-dessus un autre, on l'ajoute à la liste des
   couches dans App.jsx.

   LA SENTINELLE. Au démarrage, on pose une entrée supplémentaire qui ne
   correspond à aucun écran. Sans elle, au niveau de l'accueil il n'y a rien
   à consommer : le téléphone sort de l'app et notre code n'est JAMAIS appelé
   — on ne pourrait donc pas prévenir avant de quitter. Les quatre tests
   écrits d'abord l'ont montré, et c'est pour cela qu'ils existent.
   Après chaque retour traité, la sentinelle est reposée.

   LE COMPTEUR « À IGNORER ». Quand l'utilisateur ferme un panneau avec la
   CROIX, on doit rendre l'entrée correspondante avec history.go(-n). Cet
   appel déclenche lui-même un popstate, qu'il ne faut pas confondre avec un
   vrai geste, sous peine de fermer deux panneaux d'un coup. */

export function useRetour(couches, surRacine) {
  const couchesRef = useRef(couches);
  couchesRef.current = couches;
  const racineRef = useRef(surRacine);
  racineRef.current = surRacine;

  const profondeur = useRef(0);
  const aIgnorer = useRef(0);

  const nbActives = couches.filter(c => c.actif).length;

  // La sentinelle, posée une seule fois au démarrage.
  useEffect(() => {
    if (typeof window === "undefined" || !window.history) return;
    window.history.pushState({ gollam: "sentinelle" }, "");
  }, []);

  // L'historique suit ce qui est réellement ouvert à l'écran.
  useEffect(() => {
    if (typeof window === "undefined" || !window.history) return;
    if (nbActives > profondeur.current) {
      for (let i = profondeur.current; i < nbActives; i++) {
        window.history.pushState({ gollam: i + 1 }, "");
      }
      profondeur.current = nbActives;
    } else if (nbActives < profondeur.current) {
      const enTrop = profondeur.current - nbActives;
      profondeur.current = nbActives;
      aIgnorer.current += enTrop;
      window.history.go(-enTrop);
    }
  }, [nbActives]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const auRetour = () => {
      if (aIgnorer.current > 0) { aIgnorer.current -= 1; return; }

      const actives = couchesRef.current.filter(c => c.actif);
      if (actives.length > 0) {
        profondeur.current = actives.length - 1;
        actives[actives.length - 1].fermer();
        return;
      }
      // Plus rien d'ouvert : c'est la sentinelle qui vient d'être consommée.
      const laisserPartir = racineRef.current();
      if (!laisserPartir && window.history) {
        window.history.pushState({ gollam: "sentinelle" }, "");
      }
    };
    window.addEventListener("popstate", auRetour);
    return () => window.removeEventListener("popstate", auRetour);
  }, []);
}

/* ===== La mémoire des écrans visités =====

   Le patron, le 9 déc. 2026 : « ça revient toujours sur l'écran d'accueil ».
   C'était une faute de conception : le geste de retour faisait
   setOnglet("dashboard") quel que soit l'écran d'où l'on venait.
   Stock → Crédits → retour envoyait à l'accueil, alors que toutes les autres
   applications ramènent à Stock.

   On garde donc la pile des écrans traversés, et le retour en retire le
   dernier. C'est un état, pas une ref : la couche « onglet » doit savoir
   s'il reste quelque chose derrière pour décider si elle est active.

   La pile est plafonnée : un vendeur qui navigue toute la journée ne doit
   pas accumuler des centaines d'entrées en mémoire. */
export const PILE_MAX = 20;

export function usePileOnglets(onglet, setOnglet) {
  const [pile, setPile] = useState([]);
  const precedent = useRef(null);
  const retourEnCours = useRef(false);

  useEffect(() => {
    if (precedent.current === null) { precedent.current = onglet; return; }
    if (precedent.current === onglet) return;

    // Un retour ne s'empile pas lui-même, sinon on ferait l'aller-retour
    // entre deux écrans sans jamais pouvoir remonter plus haut.
    if (retourEnCours.current) retourEnCours.current = false;
    else {
      const venuDe = precedent.current;
      setPile(p => [...p, venuDe].slice(-PILE_MAX));
    }
    precedent.current = onglet;
  }, [onglet]);

  const retourOnglet = () => {
    setPile(p => {
      if (p.length === 0) return p;
      retourEnCours.current = true;
      setOnglet(p[p.length - 1]);
      return p.slice(0, -1);
    });
  };

  return { pile, retourOnglet };
}
