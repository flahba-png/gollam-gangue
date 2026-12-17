/* La barre de recherche ne doit pas sous-estimer une dette.

   C'est ce qu'on ouvre quand le client est au comptoir et qu'on veut savoir
   vite ce qu'il doit. Ce bloc additionnait les crédits par NOM : chercher
   « Ahmad » affichait 10 000 dû, alors que la personne — notée aussi
   « Flaba » sous le même numéro — en devait 25 000. Une dette sous-estimée
   là, c'est une dette qu'on laisse passer.

   Le piège inverse compte autant : regrouper ne doit pas rendre le client
   introuvable sous le nom qu'on vient de taper. */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import RechercheGlobale from "../components/RechercheGlobale";

vi.mock("../defilement", () => ({ useBloquerFond: () => {} }));

const TEL = "0700000001";
const credit = (id, client, phone, reste) => ({
  id, client, client_phone: phone, article: "1x Batterie",
  total: reste, avance: 0, reste_a_payer: reste, date: "08/12/2026",
});

const chercher = (texte, credits) => {
  render(<RechercheGlobale produits={[]} credits={credits} historique={[]}
    onNaviguer={vi.fn()} onClose={vi.fn()} />);
  // fireEvent.change passe par React : une affectation directe de `value`
  // ne réveille pas son état.
  fireEvent.change(document.querySelector("input"), { target: { value: texte } });
};

const DEUX_NOMS = [
  credit("1", "Ahmad", TEL, 10000),
  credit("2", "Flaba", "+225 07 00 00 00 01", 15000),
];

describe("Recherche globale : la dette d'une personne est entière", () => {
  it("RÉGRESSION : additionne ce qu'elle doit sous TOUS ses noms", () => {
    chercher("ahmad", DEUX_NOMS);
    // 25 000, pas 10 000.
    expect(screen.getByText(/25[\s  ]?000.*dû/)).toBeTruthy();
    expect(screen.queryByText(/10[\s  ]?000.*dû/)).toBeNull();
  });

  it("n'affiche qu'un seul résultat pour cette personne", () => {
    chercher("ahmad", DEUX_NOMS);
    expect(screen.getByText(/CLIENTS \(1\)/)).toBeTruthy();
  });

  it("compte ses deux crédits, pas un seul", () => {
    chercher("ahmad", DEUX_NOMS);
    expect(screen.getByText(/2 crédit\(s\)/)).toBeTruthy();
  });

  it("dit sous quels autres noms elle est enregistrée", () => {
    chercher("ahmad", DEUX_NOMS);
    expect(screen.getByText(/aussi :/i)).toBeTruthy();
  });

  it("PIÈGE : la retrouve en tapant l'orthographe qui ne s'affiche plus", () => {
    /* Le nom affiché est celui du premier crédit. Si la recherche ne portait
       que sur lui, regrouper aurait fait disparaître le client sous son
       autre nom — on aurait corrigé une dette fausse en créant un client
       introuvable. */
    chercher("flaba", DEUX_NOMS);
    expect(screen.getByText(/CLIENTS \(1\)/)).toBeTruthy();
    expect(screen.getByText(/25[\s  ]?000.*dû/)).toBeTruthy();
  });

  it("PIÈGE : deux personnes sans numéro restent deux résultats", () => {
    chercher("amadou", [
      credit("1", "Amadou Diallo", "", 10000),
      credit("2", "Amadou Traoré", null, 15000),
    ]);
    expect(screen.getByText(/CLIENTS \(2\)/)).toBeTruthy();
  });

  it("ne mélange pas deux personnes à numéros différents", () => {
    chercher("amadou", [
      credit("1", "Amadou", "0700000011", 10000),
      credit("2", "Amadou", "0700000022", 15000),
    ]);
    expect(screen.getByText(/CLIENTS \(2\)/)).toBeTruthy();
    expect(screen.queryByText(/25[\s  ]?000.*dû/)).toBeNull();
  });
});
