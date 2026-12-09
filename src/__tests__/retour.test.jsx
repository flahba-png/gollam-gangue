import React, { useState } from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRetour, creerGardeQuitter, DELAI_DOUBLE_RETOUR } from "../retour";

// Une mini-app : un onglet, deux panneaux empilables, un garde à la racine.
function App({ surQuitter }) {
  const [reglages, setReglages] = useState(false);
  const [recherche, setRecherche] = useState(false);
  const [onglet, setOnglet] = useState("accueil");

  useRetour(
    [
      { nom: "onglet", actif: onglet !== "accueil", fermer: () => setOnglet("accueil") },
      { nom: "reglages", actif: reglages, fermer: () => setReglages(false) },
      { nom: "recherche", actif: recherche, fermer: () => setRecherche(false) },
    ],
    surQuitter
  );

  return (
    <div>
      <div>onglet:{onglet}</div>
      <button onClick={() => setReglages(true)}>ouvrir reglages</button>
      <button onClick={() => setRecherche(true)}>ouvrir recherche</button>
      <button onClick={() => setOnglet("stock")}>aller stock</button>
      {reglages && <div>PANNEAU REGLAGES<button onClick={() => setReglages(false)}>croix reglages</button></div>}
      {recherche && <div>PANNEAU RECHERCHE<button onClick={() => setRecherche(false)}>croix recherche</button></div>}
    </div>
  );
}

const geste = async () => {
  await act(async () => {
    window.history.back();
    await new Promise(r => setTimeout(r, 80));
  });
};

describe("le geste retour du téléphone", () => {
  it("ferme le panneau ouvert au lieu de quitter l'app", async () => {
    const quitter = vi.fn(() => false);
    render(<App surQuitter={quitter} />);
    await userEvent.click(screen.getByText("ouvrir reglages"));
    expect(screen.getByText("PANNEAU REGLAGES")).toBeTruthy();

    await geste();

    expect(screen.queryByText("PANNEAU REGLAGES")).toBeNull();
    expect(quitter, "l'app ne doit surtout pas se quitter").not.toHaveBeenCalled();
  });

  it("ferme les panneaux un par un, du dessus vers le dessous", async () => {
    render(<App surQuitter={vi.fn()} />);
    await userEvent.click(screen.getByText("ouvrir reglages"));
    await userEvent.click(screen.getByText("ouvrir recherche"));

    await geste();
    expect(screen.queryByText("PANNEAU RECHERCHE"), "le dessus part en premier").toBeNull();
    expect(screen.getByText("PANNEAU REGLAGES"), "celui du dessous reste").toBeTruthy();

    await geste();
    expect(screen.queryByText("PANNEAU REGLAGES")).toBeNull();
  });

  it("fermer par la croix ne laisse pas d'entrée fantôme derrière", async () => {
    const quitter = vi.fn(() => false);
    render(<App surQuitter={quitter} />);
    await userEvent.click(screen.getByText("ouvrir reglages"));
    await act(async () => { await new Promise(r => setTimeout(r, 80)); });
    await userEvent.click(screen.getByText("croix reglages"));
    await act(async () => { await new Promise(r => setTimeout(r, 80)); });

    // Le geste suivant doit agir sur la RACINE, pas consommer une entrée morte.
    await geste();
    expect(quitter, "l'entrée de l'historique doit avoir été rendue").toHaveBeenCalled();
  });


  it("fermer le panneau du dessus par la croix n'emporte pas celui du dessous", async () => {
    // Le cas le plus subtil du module. Fermer par la croix oblige à rendre une
    // entrée d'historique avec history.go(-1), ce qui déclenche un popstate
    // que le code ne doit PAS prendre pour un geste de l'utilisateur. Sans
    // cette précaution, les deux panneaux se referment d'un coup.
    render(<App surQuitter={vi.fn(() => false)} />);
    await userEvent.click(screen.getByText("ouvrir reglages"));
    await userEvent.click(screen.getByText("ouvrir recherche"));
    await act(async () => { await new Promise(r => setTimeout(r, 80)); });

    await userEvent.click(screen.getByText("croix recherche"));
    await act(async () => { await new Promise(r => setTimeout(r, 120)); });

    expect(screen.queryByText("PANNEAU RECHERCHE")).toBeNull();
    expect(screen.getByText("PANNEAU REGLAGES"),
      "le panneau du dessous ne doit pas avoir ete emporte").toBeTruthy();
  });

  it("ramène à l'accueil quand on est sur un autre onglet", async () => {
    const quitter = vi.fn(() => false);
    render(<App surQuitter={quitter} />);
    await userEvent.click(screen.getByText("aller stock"));
    expect(screen.getByText("onglet:stock")).toBeTruthy();

    await geste();
    expect(screen.getByText("onglet:accueil")).toBeTruthy();
    expect(quitter).not.toHaveBeenCalled();
  });
});

describe("le garde-fou avant de quitter", () => {
  it("le premier retour prévient, le second laisse partir", () => {
    const avertir = vi.fn();
    let t = 1000;
    const garde = creerGardeQuitter(avertir, () => t);

    expect(garde(), "le premier retour retient").toBe(false);
    expect(avertir).toHaveBeenCalledTimes(1);

    t += 300;
    expect(garde(), "un second geste rapide laisse partir").toBe(true);
  });

  it("au-delà du délai, il faut de nouveau deux gestes", () => {
    const avertir = vi.fn();
    let t = 1000;
    const garde = creerGardeQuitter(avertir, () => t);
    garde();
    t += DELAI_DOUBLE_RETOUR + 1;
    expect(garde(), "trop tard : on redemande confirmation").toBe(false);
    expect(avertir).toHaveBeenCalledTimes(2);
  });
});
