import React, { useState } from "react";
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { usePileOnglets, PILE_MAX } from "../retour";
import userEvent from "@testing-library/user-event";

/* « Ça revient toujours sur l'écran d'accueil » — le patron, 9 déc. 2026.
   Il avait raison : le geste de retour faisait setOnglet("dashboard") quel
   que soit l'écran d'où l'on venait. Stock → Crédits → retour envoyait à
   l'accueil, alors que toutes les autres applications ramènent à Stock.

   On reproduit ici la mémoire des écrans telle qu'elle est écrite dans
   App.jsx, et on vérifie le parcours. */

/* On branche le VRAI hook de l'application, pas une copie : une copie
   testerait ma reproduction du code, pas le code livré. */
function Navigation() {
  const [onglet, setOnglet] = useState("dashboard");
  const { pile: pileOnglets, retourOnglet } = usePileOnglets(onglet, setOnglet);

  return (
    <div>
      <div data-testid="ecran">{onglet}</div>
      <div data-testid="pile">{pileOnglets.join(">")}</div>
      <div data-testid="actif">{pileOnglets.length > 0 ? "oui" : "non"}</div>
      {["dashboard", "stock", "credits", "saisie", "historique"].map(o => (
        <button key={o} onClick={() => setOnglet(o)}>aller:{o}</button>
      ))}
      <button onClick={retourOnglet}>retour</button>
    </div>
  );
}

const aller = (o) => userEvent.click(screen.getByText(`aller:${o}`));
const retour = () => userEvent.click(screen.getByText("retour"));
const ecran = () => screen.getByTestId("ecran").textContent;

describe("le retour ramène à l'écran précédent", () => {
  it("Stock → Crédits → retour ramène à Stock, pas à l'accueil", async () => {
    render(<Navigation />);
    await aller("stock");
    await aller("credits");
    await retour();
    expect(ecran(), "c'est le bug signalé : il repartait à dashboard").toBe("stock");
  });

  it("on remonte tout le chemin, écran par écran", async () => {
    render(<Navigation />);
    await aller("stock");
    await aller("credits");
    await aller("saisie");

    await retour(); expect(ecran()).toBe("credits");
    await retour(); expect(ecran()).toBe("stock");
    await retour(); expect(ecran()).toBe("dashboard");
  });

  it("un retour ne s'empile pas lui-même", async () => {
    // Sinon on ferait l'aller-retour entre deux écrans sans jamais remonter.
    render(<Navigation />);
    await aller("stock");
    await aller("credits");
    await retour();
    expect(screen.getByTestId("pile").textContent).toBe("dashboard");
    await retour();
    expect(ecran()).toBe("dashboard");
    expect(screen.getByTestId("pile").textContent).toBe("");
  });

  it("au bout du chemin, la couche se désactive et laisse la main au garde-fou", async () => {
    render(<Navigation />);
    expect(screen.getByTestId("actif").textContent).toBe("non");
    await aller("stock");
    expect(screen.getByTestId("actif").textContent).toBe("oui");
    await retour();
    expect(ecran()).toBe("dashboard");
    expect(screen.getByTestId("actif").textContent,
      "pile vide : c'est au garde-fou de quitter, plus à la navigation").toBe("non");
  });

  it("revenir à l'accueil par la barre du bas laisse le chemin derrière soi", async () => {
    render(<Navigation />);
    await aller("stock");
    await aller("dashboard");
    // On est à l'accueil, mais on est passé par Stock : le retour doit y ramener.
    await retour();
    expect(ecran()).toBe("stock");
  });

  it("toucher l'onglet où l'on est déjà n'empile rien", async () => {
    render(<Navigation />);
    await aller("stock");
    await aller("stock");
    await aller("stock");
    expect(screen.getByTestId("pile").textContent).toBe("dashboard");
  });

  it("la pile est plafonnée, elle ne gonfle pas toute la journée", async () => {
    render(<Navigation />);
    // Bien au-delà du plafond : à 12 tours le test passait même sans plafond.
    const tour = ["stock", "credits", "saisie", "historique", "dashboard"];
    for (let i = 0; i < PILE_MAX * 2 + 5; i++) await aller(tour[i % tour.length]);
    const pile = screen.getByTestId("pile").textContent.split(">").filter(Boolean);
    expect(pile.length).toBeLessThanOrEqual(PILE_MAX);
  });
});

describe("l'application branche bien cette mémoire", () => {
  it("App.jsx passe par la pile, et non plus par un retour fixe vers l'accueil", () => {
    // Les tests ci-dessus montent le hook eux-mêmes : sans cette vérification,
    // App.jsx pourrait retomber sur setOnglet("dashboard") sans qu'on le voie.
    const src = require("node:fs").readFileSync("src/App.jsx", "utf8");
    expect(src).toContain("usePileOnglets(onglet, setOnglet)");
    expect(src).toMatch(/actif: pileOnglets\.length > 0, fermer: retourOnglet/);
    expect(src, "l'ancien retour fixe vers l'accueil ne doit plus exister")
      .not.toMatch(/fermer: \(\) => setOnglet\("dashboard"\)/);
  });
});

describe("quitter depuis l'accueil", () => {
  it("un seul geste suffit, sans message d'avertissement", () => {
    /* Il y avait un garde-fou : un premier geste affichait « Appuie encore
       une fois pour quitter », un second laissait partir. Retiré à la
       demande du patron le 9 déc. 2026 — il le trouvait inutile, et son
       texte parlait d'appuyer alors qu'on glisse. */
    const src = require("node:fs").readFileSync("src/App.jsx", "utf8");
    expect(src, "le message ne doit plus exister").not.toContain("Appuie encore une fois");
    expect(src, "plus de garde-fou : la racine laisse partir").not.toContain("gardeQuitter");

    const retour = require("node:fs").readFileSync("src/retour.js", "utf8");
    expect(retour, "code mort : il n'est plus appelé nulle part")
      .not.toContain("creerGardeQuitter");
  });
});
