/* ========================================================================
   « ON CLIQUE SUR TERMINER ET PUIS C'EST FINI, ÇA REVIENT DANS L'ACCUEIL »

   Signalé par le patron le 19 déc. 2026, sur son téléphone. La vente
   entière disparaissait — panier compris — au moment de valider le choix
   des articles.

   La cause était un conflit d'autorité. Gollam gère le geste de retour en
   un seul endroit, retour.js : un compteur suit exactement le nombre de
   panneaux ouverts et pose ou retire les entrées d'historique lui-même. Le
   nouvel écran de catalogue en empilait une de son côté, puis reculait d'un
   cran pour se fermer. Le compteur recevait alors un retour qu'il
   n'attendait pas, voyait la couche « onglet » comme la plus haute ouverte,
   et faisait ce qu'on lui demande dans ce cas : revenir à l'écran
   précédent, c'est-à-dire l'accueil.

   Ces tests reproduisent le mécanisme exact, sans l'application entière :
   d'abord la panne telle qu'elle s'est produite, puis la réparation.
   ======================================================================== */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, act, screen, fireEvent } from "@testing-library/react";
import { useState } from "react";
import { useRetour } from "../retour";

/* Un historique simulé : seule façon de voir qui empile quoi, jsdom ne
   rejouant pas les popstate d'un vrai navigateur. */
let pile, aIgnorerVrai;
const poserHistorique = () => {
  pile = [{ gollam: "depart" }];
  aIgnorerVrai = [];
  vi.spyOn(window.history, "pushState").mockImplementation((etat) => { pile.push(etat); });
  vi.spyOn(window.history, "back").mockImplementation(() => { reculer(1); });
  vi.spyOn(window.history, "go").mockImplementation((n) => { reculer(-n); });
};
const reculer = (n) => {
  for (let i = 0; i < n; i++) pile.pop();
  aIgnorerVrai.push(true);
  window.dispatchEvent(new PopStateEvent("popstate", { state: pile[pile.length - 1] }));
};
/* Le vrai geste du commerçant : le téléphone dépile et prévient. */
const gesteRetour = () => {
  pile.pop();
  window.dispatchEvent(new PopStateEvent("popstate", { state: pile[pile.length - 1] }));
};

beforeEach(() => { vi.restoreAllMocks(); poserHistorique(); });

/* L'application réduite à ce qui compte : un onglet derrière (le commerçant
   est arrivé sur la vente depuis l'accueil) et le catalogue par-dessus. */
function AppReduite({ retourOnglet, avecCouche }) {
  const [catalogueOuvert, setCatalogueOuvert] = useState(false);
  useRetour(
    [
      { nom: "onglet", actif: true, fermer: retourOnglet },
      ...(avecCouche
        ? [{ nom: "catalogue", actif: catalogueOuvert, fermer: () => setCatalogueOuvert(false) }]
        : []),
    ],
    () => true
  );
  /* De vrais boutons plutôt qu'une poignée passée au composant : on pilote
     ce test comme le commerçant pilote son téléphone, par des clics. */
  return (
    <div>
      <button onClick={() => setCatalogueOuvert(true)}>ouvrir</button>
      <button onClick={() => setCatalogueOuvert(false)}>valider</button>
      <span data-testid="etat">{catalogueOuvert ? "ouvert" : "ferme"}</span>
    </div>
  );
}

const monter = ({ avecCouche }) => {
  const retourOnglet = vi.fn();
  render(<AppReduite retourOnglet={retourOnglet} avecCouche={avecCouche} />);
  const surCatalogue = {
    ouvrir: () => fireEvent.click(screen.getByText("ouvrir")),
    fermer: () => fireEvent.click(screen.getByText("valider")),
    estOuvert: () => screen.getByTestId("etat").textContent === "ouvert",
  };
  return { retourOnglet, surCatalogue };
};

describe("Le catalogue et le geste retour", () => {
  it("LA PANNE : un écran qui empile son entrée tout seul renvoie à l'accueil", () => {
    /* On rejoue l'ancien code : le catalogue n'est pas déclaré comme couche,
       il empile son entrée puis recule d'un cran sur « Terminé ». C'est ce
       test qui doit prouver que le défaut était bien là — sans lui, on ne
       saurait pas que la correction corrige quelque chose. */
    const { retourOnglet } = monter({ avecCouche: false });
    window.history.pushState({ catalogue: true }, "");   // ouverture
    window.history.back();                                // « Terminé »
    expect(retourOnglet).toHaveBeenCalled();              // → l'accueil. Le défaut.
  });

  it("LA RÉPARATION : déclaré comme couche, « Terminé » ne quitte pas la vente", () => {
    const { retourOnglet, surCatalogue } = monter({ avecCouche: true });
    surCatalogue.ouvrir();
    surCatalogue.fermer();                                // « Terminé »
    expect(retourOnglet).not.toHaveBeenCalled();
  });

  it("le bouton retour du téléphone ferme le catalogue, et rien d'autre", () => {
    const { retourOnglet, surCatalogue } = monter({ avecCouche: true });
    surCatalogue.ouvrir();
    expect(surCatalogue.estOuvert()).toBe(true);
    act(() => { gesteRetour(); });
    expect(surCatalogue.estOuvert()).toBe(false);
    expect(retourOnglet).not.toHaveBeenCalled();
  });

  it("une fois le catalogue fermé, le retour ramène à l'écran précédent", () => {
    /* La contrepartie : la correction ne doit pas rendre le retour muet.
       Catalogue fermé, le geste doit de nouveau remonter d'un écran. */
    const { retourOnglet, surCatalogue } = monter({ avecCouche: true });
    surCatalogue.ouvrir();
    surCatalogue.fermer();
    act(() => { gesteRetour(); });
    expect(retourOnglet).toHaveBeenCalled();
  });
});
