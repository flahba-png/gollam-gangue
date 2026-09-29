// Préparation commune aux tests d'écran.
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// Chaque test repart d'un DOM vide : aucun écran ne fuit sur le suivant.
afterEach(() => {
  cleanup();
  localStorage.clear();
});

// jsdom n'implémente pas matchMedia, dont l'app se sert pour le mode ordinateur.
if (!window.matchMedia) {
  window.matchMedia = (query) => ({
    matches: false, media: query, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {},
    addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  });
}

// Ni scrollIntoView, utilisé par les listes déroulantes de produits.
if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = vi.fn();
