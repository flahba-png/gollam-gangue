import { useEffect } from "react";

// Empêche la page du fond de défiler pendant qu'un panneau est ouvert.
//
// Le problème vu sur le terrain : on ouvre le menu « Plus », on fait glisser
// le doigt dedans, et c'est l'écran DERRIÈRE qui défile. Deux causes :
//   1. quand le panneau n'a rien à faire défiler (ou qu'on arrive au bout),
//      le navigateur transmet le geste au parent — c'est le « chaînage » ;
//   2. rien n'empêche le document d'en dessous de bouger.
//
// On traite les deux : `overscroll-behavior` coupe le chaînage, et on fige
// le document le temps que le panneau reste ouvert. La position de lecture
// est remise exactement là où elle était à la fermeture.
export function useBloquerFond(actif) {
  useEffect(() => {
    if (!actif) return;
    const corps = document.body;
    const racine = document.documentElement;
    const y = window.scrollY || racine.scrollTop || 0;
    const avant = {
      position: corps.style.position,
      top: corps.style.top,
      width: corps.style.width,
      overflow: corps.style.overflow,
      overscroll: racine.style.overscrollBehavior,
    };
    corps.style.position = "fixed";
    corps.style.top = `-${y}px`;
    corps.style.width = "100%";
    corps.style.overflow = "hidden";
    racine.style.overscrollBehavior = "none";
    return () => {
      corps.style.position = avant.position;
      corps.style.top = avant.top;
      corps.style.width = avant.width;
      corps.style.overflow = avant.overflow;
      racine.style.overscrollBehavior = avant.overscroll;
      window.scrollTo(0, y);
    };
  }, [actif]);
}

// À poser sur la zone qui défile À L'INTÉRIEUR d'un panneau : le geste
// s'arrête à ses bords au lieu d'entraîner ce qu'il y a derrière.
export const DEFILEMENT_CONTENU = {
  overflowY: "auto",
  overscrollBehavior: "contain",
  WebkitOverflowScrolling: "touch",
};
