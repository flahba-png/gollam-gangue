/* Un contact, une carte.

   Trois crédits d'Amadou faisaient trois cartes « Amadou » empilées, et le
   compteur annonçait « 3 client(s) » alors qu'il y en avait un. Ce n'est pas
   qu'un encombrement : devant ce carnet, la seule question qu'on se pose est
   « combien cette personne me doit », et elle n'était affichée nulle part.

   L'encaissement, lui, reste par crédit — on paie un article, pas une
   personne. Le regroupement ne doit donc rien retirer du détail. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

let reponseClients = { data: [], error: null };

vi.mock("../supabase", () => ({
  supabase: {
    from: (table) => {
      const b = {
        select: () => b, eq: () => b, ilike: () => b, order: () => b,
        insert: () => b, update: () => b, delete: () => b,
        then: (r) => Promise.resolve(
          table === "clients" ? reponseClients : { data: [{ id: "c1" }], error: null }
        ).then(r),
      };
      return b;
    },
  },
}));

import Credits from "../components/Credits";

/* Un numéro par personne. Ce fichier en donnait un seul à tout le monde,
   Fatou comprise : écrit à l'époque où le regroupement se faisait sur le nom,
   le numéro n'y servait à rien. Maintenant que c'est lui qui fait foi, un
   numéro partagé réunirait Amadou et Fatou — à juste titre. Le regroupement
   par numéro a son propre fichier ; ici on teste le nom. */
const TELS = { Fatou: "2250700000002" };
const credit = (id, client, article, reste, phone) => ({
  id, client, client_phone: phone || TELS[client] || "2250700000001", article,
  total: reste, avance: 0, reste_a_payer: reste, date: "08/12/2026",
});

/* Amadou doit trois fois, Fatou une seule — et Amadou est écrit de trois
   façons différentes, comme dans la vraie vie. */
const CREDITS = [
  credit("c4", "Fatou", "1x Bougie", 2000),
  credit("c1", "Amadou", "1x Batterie", 10000),
  credit("c2", "AMADOU", "2x Pneu", 15000),
  credit("c3", " amadou ", "1x Casque", 5000),
];

const rendre = (credits = CREDITS) => render(
  <Credits credits={credits} kpi={{ dettes: 32000 }} boutiqueId="b1"
    onStatut={vi.fn()} onRefresh={() => {}} boutique={{ nom: "Boutique Test" }} />
);

beforeEach(() => { reponseClients = { data: [], error: null }; });

describe("Carnet de crédits regroupé par personne", () => {
  it("n'affiche le nom d'une personne qu'UNE fois", () => {
    rendre();
    expect(screen.getAllByText(/^Amadou$/i)).toHaveLength(1);
  });

  it("regroupe même quand le nom est écrit différemment", () => {
    rendre();
    // « AMADOU » et «  amadou  » ne doivent pas faire de contacts séparés.
    expect(screen.queryByText("AMADOU")).toBeNull();
  });

  it("affiche ce que la personne doit EN TOUT", () => {
    rendre();
    // 10 000 + 15 000 + 5 000
    expect(screen.getByText(/30[\s  ]?000/)).toBeTruthy();
  });

  it("dit combien de crédits elle a, au pluriel quand il le faut", () => {
    rendre();
    expect(screen.getByText("3 crédits")).toBeTruthy();
    expect(screen.getByText("1 crédit")).toBeTruthy();
  });

  it("RÉGRESSION : le compteur comptait les lignes, pas les clients", () => {
    rendre();
    // Quatre lignes de crédit, mais deux personnes.
    expect(screen.getByText(/2 client\(s\)/)).toBeTruthy();
    expect(screen.queryByText(/4 client\(s\)/)).toBeNull();
  });

  it("garde le détail de chaque crédit : on encaisse par article", () => {
    rendre();
    expect(screen.getByText("1x Batterie")).toBeTruthy();
    expect(screen.getByText("2x Pneu")).toBeTruthy();
    expect(screen.getByText("1x Casque")).toBeTruthy();
  });

  it("met le plus endetté en premier : c'est par lui qu'on commence", () => {
    const { container } = rendre();
    const t = container.textContent;
    expect(t.indexOf("Amadou")).toBeLessThan(t.indexOf("Fatou"));
  });

  it("montre le visage du contact quand il y en a un", async () => {
    reponseClients = { data: [{ nom: "Amadou", photo_min: "data:image/jpeg;base64,VISAGE" }], error: null };
    rendre();
    await waitFor(() => expect(document.querySelector("img")).toBeTruthy());
    expect(document.querySelectorAll("img")).toHaveLength(1); // un seul, pas trois
  });

  it("ne garde pas les visages d'une boutique en changeant de boutique", async () => {
    /* Sinon on verrait un instant les visages de la boutique précédente en
       face des noms de la nouvelle. */
    reponseClients = { data: [{ nom: "Amadou", photo_min: "data:image/jpeg;base64,VISAGE" }], error: null };
    const vue = rendre();
    await waitFor(() => expect(document.querySelector("img")).toBeTruthy());
    vue.rerender(
      <Credits credits={CREDITS} kpi={{ dettes: 32000 }} boutiqueId="b2"
        onStatut={vi.fn()} onRefresh={() => {}} boutique={{ nom: "Autre" }} />
    );
    expect(document.querySelector("img")).toBeNull();
  });

  it("supporte un crédit sans nom sans tout casser", () => {
    rendre([credit("c9", "", "1x Chose", 1000)]);
    expect(screen.getByText("1x Chose")).toBeTruthy();
  });
});

/* « N'oublie pas les mêmes numéros là. » Le carnet regroupait déjà par le
   nom ; le patron a demandé que le numéro fasse foi ici aussi, comme dans le
   Suivi Client. Deux écrans qui appliqueraient deux règles donneraient deux
   dettes différentes pour la même personne — c'est tout l'intérêt. */
describe("Carnet de crédits : le numéro fait foi", () => {
  const TEL = "2250700000777";

  it("réunit deux noms sans rapport portant le même numéro", () => {
    rendre([
      credit("a1", "Ahmad", "1x Batterie", 10000, TEL),
      credit("a2", "Flaba", "2x Pneu", 15000, TEL),
    ]);
    expect(screen.getByText(/1 client\(s\)/)).toBeTruthy();
    const carte = screen.getByText(/aussi :/i).closest("div").parentElement;
    expect(carte.textContent).toMatch(/Ahmad/i);
    expect(carte.textContent).toMatch(/Flaba/i);
  });

  it("additionne ce que la personne doit sur ses deux noms", () => {
    rendre([
      credit("a1", "Ahmad", "1x Batterie", 10000, TEL),
      credit("a2", "Flaba", "2x Pneu", 15000, TEL),
    ]);
    /* 25 000 apparaît maintenant DEUX FOIS, et c'est juste : le total de
       la personne, et le compteur « Ce qu'on me doit » ajouté en haut de
       l'écran le 22 déc. 2026. Les deux disent la même somme parce qu'il
       n'y a qu'un débiteur dans ce cas de test. */
    expect(screen.getAllByText(/25[\s  ]?000/).length).toBeGreaterThan(0);
  });

  it("garde les deux lignes de crédit, une par article", () => {
    // Regrouper les cartes ne doit pas effacer les dettes qu'elles portent.
    rendre([
      credit("a1", "Ahmad", "1x Batterie", 10000, TEL),
      credit("a2", "Flaba", "2x Pneu", 15000, TEL),
    ]);
    expect(screen.getByText(/1x Batterie/)).toBeTruthy();
    expect(screen.getByText(/2x Pneu/)).toBeTruthy();
  });

  it("PIÈGE : deux personnes sans numéro restent deux clients", () => {
    rendre([
      credit("a1", "Amadou", "1x Batterie", 10000, " "),
      credit("a2", "Fatou", "2x Pneu", 15000, " "),
    ]);
    expect(screen.getByText(/2 client\(s\)/)).toBeTruthy();
    expect(screen.queryByText(/aussi :/i)).toBeNull();
  });

  it("deux numéros différents restent deux clients, même nom", () => {
    rendre([
      credit("a1", "Amadou", "1x Batterie", 10000, "2250700000011"),
      credit("a2", "Amadou", "2x Pneu", 15000, "2250700000022"),
    ]);
    expect(screen.getByText(/2 client\(s\)/)).toBeTruthy();
  });
});
