/* ========================================================================
   LES COUCHES : PLUS AUCUN PANNEAU NE PEUT ÊTRE OUBLIÉ

   Le 19 déc. 2026, valider une vente renvoyait à l'accueil en emportant le
   panier. La cause profonde n'était pas le catalogue d'articles : c'était
   qu'un écran posé par-dessus un autre devait être déclaré À LA MAIN dans
   App.jsx, et qu'on pouvait l'oublier. En vérifiant, le scanner s'est
   révélé non déclaré dans ses TROIS emplacements, et huit autres panneaux
   avec lui.

   Un oubli possible dans neuf écrans est un défaut de conception, pas une
   inattention. Ces tests tiennent la nouvelle règle.
   ======================================================================== */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { useState } from "react";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { ContexteCouches, usePileCouches, useCouche } from "../couches";

/* Un panneau quelconque : il n'existe que lorsqu'il est à l'image, et il
   s'inscrit depuis chez lui. */
function Panneau({ nom, onClose }) {
  useCouche(nom, true, onClose);
  return <div>panneau {nom}</div>;
}

/* La pile est LUE DANS LA PAGE, pas recopiée dans un objet pendant le rendu :
   on observe ce mécanisme comme l'application le vit. */
function Hote() {
  const { couches, api } = usePileCouches();
  const [ouverts, setOuverts] = useState([]);
  return (
    <ContexteCouches.Provider value={api}>
      <button onClick={() => setOuverts(o => [...o, "a"])}>ouvrir a</button>
      <button onClick={() => setOuverts(o => [...o, "b"])}>ouvrir b</button>
      {/* Le geste retour ferme TOUJOURS la dernière de la pile. */}
      <button onClick={() => {
        const haut = couches[couches.length - 1];
        if (haut) haut.fermer();
      }}>retour</button>
      <span data-testid="pile">{couches.map(c => c.nom).join(",")}</span>
      {ouverts.map((n, i) => (
        <Panneau key={n + i} nom={n}
          onClose={() => setOuverts(o => o.filter((_, j) => j !== i))} />
      ))}
    </ContexteCouches.Provider>
  );
}

const pile = () => screen.getByTestId("pile").textContent;

describe("La pile des couches", () => {
  it("un panneau s'inscrit tout seul en s'ouvrant, et se retire en se fermant", () => {
    render(<Hote />);
    expect(pile()).toBe("");
    fireEvent.click(screen.getByText("ouvrir a"));
    expect(pile()).toBe("a");
    fireEvent.click(screen.getByText("retour"));
    expect(pile()).toBe("");
  });

  it("LE DERNIER OUVERT EST LE PLUS HAUT", () => {
    /* C'est tout l'ordre du geste retour : il ferme le panneau du dessus.
       Si l'ordre se perdait, le retour fermerait la vente en laissant le
       scanner à l'image — exactement le défaut qu'on répare. */
    render(<Hote />);
    fireEvent.click(screen.getByText("ouvrir a"));
    fireEvent.click(screen.getByText("ouvrir b"));
    expect(pile()).toBe("a,b");
    /* Et c'est bien « b » que le retour ferme. */
    fireEvent.click(screen.getByText("retour"));
    expect(pile()).toBe("a");
  });

  it("un panneau rendu plusieurs fois ne remonte pas dans la pile", () => {
    /* La fermeture est réécrite à chaque rendu. Si elle entrait dans les
       dépendances de l'inscription, le panneau se désinscrirait puis se
       réinscrirait — il repasserait au-dessus de ceux ouverts après lui, et
       le retour fermerait le mauvais. */
    const { rerender } = render(<Hote />);
    fireEvent.click(screen.getByText("ouvrir a"));
    fireEvent.click(screen.getByText("ouvrir b"));
    rerender(<Hote />);
    fireEvent.click(screen.getByText("ouvrir a"));
    expect(pile()).toBe("a,b,a");
  });

  it("sans fournisseur, un panneau ne casse pas — il ne s'inscrit nulle part", () => {
    /* Les tests d'écran montent les composants seuls, sans l'application
       autour. Un panneau ne doit pas exiger le contexte pour exister. */
    const onClose = vi.fn();
    expect(() => render(<Panneau nom="seul" onClose={onClose} />)).not.toThrow();
    expect(screen.getByText(/panneau seul/)).toBeInTheDocument();
  });
});

describe("Tous les panneaux de l'application sont déclarés", () => {
  /* LE GARDE DE FOND. Le défaut venait d'un panneau oublié ; ce test liste
     les écrans qui en posent un et vérifie qu'ils s'inscrivent. Les trois
     exclus le sont pour une raison écrite, pas par oubli. */
  /* Chaque panneau s'inscrit là où il VIT, pas chez ceux qui l'ouvrent. Le
     scanner est ouvert depuis trois écrans et le catalogue depuis deux : en
     s'inscrivant eux-mêmes, tous leurs appelants sont couverts d'un coup,
     et le prochain le sera aussi. C'est la leçon du scanner, qu'aucun de ses
     trois hôtes ne déclarait. */
  const DOIVENT_SINSCRIRE = [
    "Scanner", "CatalogueArticles", "DetteAvant", "ImportStock",
    "Surveillance", "Documents",
  ];
  const EXCLUS_VOLONTAIREMENT = {
    Verrou: "un geste de retour ne doit jamais déverrouiller",
    Onboarding: "on ne saute pas la création de sa boutique d'un geste",
    InstallPrompt: "un bandeau en haut ne couvre rien, le retour ne doit pas le consommer",
  };

  it.each(DOIVENT_SINSCRIRE)("%s s'inscrit comme couche", (nom) => {
    const chemin = nom === "Surveillance"
      ? "src/App.jsx" : `src/components/${nom}.jsx`;
    const s = readFileSync(chemin, "utf8");
    expect(s).toMatch(/useCouche\(/);
  });

  it("les écrans volontairement exclus ne s'inscrivent pas", () => {
    for (const nom of Object.keys(EXCLUS_VOLONTAIREMENT)) {
      const s = readFileSync(`src/components/${nom}.jsx`, "utf8");
      expect(s).not.toMatch(/useCouche\(/);
    }
  });

  it("AUCUN ÉCRAN NE TOUCHE À L'HISTORIQUE, SAUF retour.js", () => {
    /* La règle née du défaut : deux autorités sur l'historique, et il
       devient faux. Ce garde balaie tout src, il attrapera donc aussi le
       prochain écran écrit — c'est le seul moyen, ni le compilateur ni le
       vérificateur de style ne signalent un window.history de trop. */
    const fautifs = [];
    const parcourir = (dossier) => {
      for (const e of readdirSync(dossier, { withFileTypes: true })) {
        const chemin = join(dossier, e.name);
        if (e.isDirectory()) { if (e.name !== "__tests__") parcourir(chemin); continue; }
        if (!/\.jsx?$/.test(e.name)) continue;
        if (chemin.replace(/\\/g, "/").endsWith("src/retour.js")) continue;
        if (/window\.history|history\.(pushState|replaceState|back|forward|go)\b/
              .test(readFileSync(chemin, "utf8"))) fautifs.push(chemin);
      }
    };
    parcourir("src");
    expect(fautifs, `Ces fichiers touchent à l'historique alors que retour.js
       en est le seul gardien. Inscris plutôt le panneau avec useCouche :
       ${fautifs.join(", ")}`).toEqual([]);
  });
});
