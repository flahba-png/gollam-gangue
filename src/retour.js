import { useEffect, useRef } from "react";

/* ===== Le geste « retour » du téléphone =====

   Avant, l'app ignorait complètement l'historique du navigateur. Un vendeur
   qui avait ouvert Réglages et qui glissait depuis le bord de l'écran — ou
   appuyait sur le bouton retour d'Android — ne fermait pas le panneau : il
   QUITTAIT l'app. En pleine vente.

   Le principe. Chaque écran posé par-dessus les autres (Réglages, Recherche,
   menu Plus, Scanner) ajoute une entrée d'historique en s'ouvrant ; le geste
   de retour la consomme et ferme ce panneau au lieu de quitter.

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

export const DELAI_DOUBLE_RETOUR = 2500;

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

/* Le garde-fou de l'accueil : un premier retour prévient, un second quitte.
   Renvoie true quand il faut laisser l'utilisateur partir pour de bon. */
export function creerGardeQuitter(avertir, maintenant = () => Date.now()) {
  let dernier = null;
  return () => {
    const t = maintenant();
    if (dernier !== null && t - dernier < DELAI_DOUBLE_RETOUR) return true;
    dernier = t;
    avertir();
    return false;
  };
}
