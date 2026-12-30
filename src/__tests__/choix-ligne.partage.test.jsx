/* « JE VEUX QUE TOUTE L'APPLICATION SOIT AU MÊME NIVEAU » — 30 déc. 2026.

   Le menu déroulant des transferts n'était pas un défaut isolé : c'était
   un reste. Un écran oublié pendant que les autres avançaient. Le patron
   a demandé qu'on les cherche tous.

   Il en restait UN : « Modifier une vente », avec son « + Ajouter un
   article… » listant sept cents références — et qui retrouvait la ligne
   par `find(x => x.nom === ajout)`, donc toujours la première des
   homonymes.

   Ce fichier garde les deux acquis : plus aucun menu déroulant
   d'articles nulle part, et UNE seule façon de poser la question
   « lequel, au juste ? ». */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { readFileSync, readdirSync } from "fs";
import ChoixLigne from "../components/ChoixLigne";

const p = (id, marque, stock) => ({ id, nom: "Huile", marque, stock });

describe("le panneau de choix", () => {
  it("NE S'AFFICHE PAS QUAND IL N'Y A RIEN À DÉPARTAGER", () => {
    /* Une question posée pour une seule réponse est du bruit, et le
       patron finirait par cliquer sans lire. */
    const { container } = render(<ChoixLigne lignes={[p("a", "Total", 4)]} />);
    expect(container.firstChild).toBeNull();
    expect(render(<ChoixLigne lignes={[]} />).container.firstChild).toBeNull();
  });

  it("montre LA MARQUE ET LE STOCK de chaque ligne", () => {
    /* La marque distingue, le stock est ce qu'on s'apprête à déplacer. */
    render(<ChoixLigne lignes={[p("a", "Total", 4), p("b", "Elf", 7)]} />);
    expect(screen.getByText("Total")).toBeTruthy();
    expect(screen.getByText("Elf")).toBeTruthy();
    expect(screen.getByText(/stock 4/)).toBeTruthy();
    expect(screen.getByText(/stock 7/)).toBeTruthy();
  });

  it("une ligne sans marque est nommée, pas laissée vide", () => {
    render(<ChoixLigne lignes={[p("a", "", 4), p("b", "Elf", 7)]} />);
    expect(screen.getByText("Sans marque")).toBeTruthy();
  });

  it("rend la LIGNE choisie, pas son rang", () => {
    const onChoisir = vi.fn();
    render(<ChoixLigne lignes={[p("a", "Total", 4), p("b", "Elf", 7)]} onChoisir={onChoisir} />);
    fireEvent.click(screen.getByText("Elf"));
    expect(onChoisir).toHaveBeenCalledWith(expect.objectContaining({ id: "b", marque: "Elf" }));
  });

  it("CHAQUE CHOIX EST NOMMÉ POUR QUI NE VOIT PAS L'ÉCRAN", () => {
    /* « Total — stock 4 » ne dit rien hors contexte, et ce clic engage
       du stock. */
    render(<ChoixLigne lignes={[p("a", "Total", 4), p("b", "Elf", 7)]} />);
    expect(screen.getByLabelText(/Choisir Total, stock 4/)).toBeTruthy();
    expect(screen.getByLabelText(/Choisir sans marque|Choisir Elf, stock 7/)).toBeTruthy();
  });

  it("la question peut être celle de l'écran appelant", () => {
    render(<ChoixLigne lignes={[p("a", "T", 1), p("b", "E", 2)]} question="LEQUEL PARS-TU TRANSFÉRER ?" />);
    expect(screen.getByText("LEQUEL PARS-TU TRANSFÉRER ?")).toBeTruthy();
  });
});

describe("TOUTE L'APPLICATION AU MÊME NIVEAU", () => {
  const ecrans = readdirSync("src/components").filter(f => f.endsWith(".jsx"));
  const lire = (f) => readFileSync(`src/components/${f}`, "utf8");

  it("PLUS AUCUN ÉCRAN NE LISTE LES ARTICLES DANS UN MENU DÉROULANT", () => {
    /* Le garde central de cette demande. Un <option> construit en
       bouclant sur `produits` est l'ancienne manière : impraticable
       au-delà de quelques dizaines de références, et deux homonymes y
       sont indiscernables. */
    const coupables = ecrans.filter((f) => {
      const src = lire(f);
      return /\(?produits[^)]{0,20}\)?\s*(\|\|\s*\[\])?\s*\.map\(\s*\w+\s*=>\s*\(?\s*<option/.test(src);
    });
    expect(coupables, `écran(s) restés à l'ancienne manière : ${coupables.join(", ")}`)
      .toEqual([]);
  });

  it("et la question « lequel, au juste ? » n'existe qu'à UN endroit", () => {
    /* Deux copies finiraient par ne plus poser la même question. */
    const copies = ecrans.filter(f =>
      f !== "ChoixLigne.jsx" && /PLUSIEURS ARTICLES PORTENT CE NOM/.test(lire(f))
      && !/<ChoixLigne/.test(lire(f)));
    expect(copies, `panneau recopié dans : ${copies.join(", ")}`).toEqual([]);
  });

  it("les deux écrans qui agissent sur une ligne l'utilisent", () => {
    for (const f of ["Transferts.jsx", "ModifierVente.jsx"]) {
      expect(lire(f), f).toMatch(/<ChoixLigne/);
      expect(lire(f), f).toMatch(/lignesDuGroupe/);
      expect(lire(f), f).toMatch(/<ProduitSelect/);
    }
  });

  it("RIEN N'EST CHOISI TANT QUE LA QUESTION EST POSÉE", () => {
    /* Le point qui protège le stock dans les deux écrans : si la
       sélection restait posée, on pourrait valider sans voir la
       question, et c'est la première ligne qui partirait. */
    for (const f of ["Transferts.jsx", "ModifierVente.jsx"]) {
      const src = lire(f);
      const i = src.indexOf("const choisirGroupe");
      expect(i, f).toBeGreaterThan(-1);
      const corps = src.slice(i, i + 700);
      expect(corps, f).toMatch(/set\w+\((?:""|null)\);\s*\n\s*setCandidats\(lignes\)/);
    }
  });

  it("MODIFIER UNE VENTE NE RETROUVE PLUS L'ARTICLE PAR SON NOM", () => {
    /* Le défaut d'origine : `find(x => x.nom === ajout)` prenait la
       première ligne des homonymes, donc décomptait le mauvais stock. */
    /* On regarde LE CODE, pas les commentaires : celui qui explique la
       correction cite forcément l'ancienne ligne, et une garde qui
       trébuche là-dessus accuse à tort la correction elle-même. */
    const code = lire("ModifierVente.jsx")
      .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    expect(code).not.toMatch(/find\(x => x\.nom === ajout\)/);
    expect(code).toMatch(/const p = ajout;/);
  });
});
