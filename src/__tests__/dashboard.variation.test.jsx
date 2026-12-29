/* LE TABLEAU DE BORD : LES INDICATEURS COMPARÉS ET L'ÉTAT DU STOCK.

   Les calculs sont prouvés dans variation.test.js. Ici, ce qui ne se voit
   qu'à l'écran — et chacun de ces points a failli passer :

   1. LA COULEUR NE VEUT PAS DIRE LA MÊME CHOSE PARTOUT. Une hausse du
      chiffre d'affaires est bonne ; une hausse des dépenses ne l'est pas.
      Le même vert sur les deux mentirait.
   2. « NOUVEAU » PLUTÔT QU'UN POURCENTAGE INVENTÉ quand il n'y a pas de
      passé.
   3. LE VENDEUR NE VOIT NI CHIFFRE D'AFFAIRES NI MARGE. */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { Variation } from "../components/Dashboard";
import Dashboard from "../components/Dashboard";

const maintenant = Date.now();
const ilYA = (jours) => {
  const d = new Date(maintenant - jours * 86400000);
  d.setHours(10, 0, 0, 0);
  return d.toISOString();
};

/* 7 derniers jours : 100 000. Les 7 d'avant : 200 000. Donc −50 %. */
const HISTORIQUE = [
  { id: "a", type: "vente", montant: 60000, benefice_etabli: 18000, created_at: ilYA(1),
    date_iso: ilYA(1).slice(0, 10), details_facture: { client: "Awa" } },
  { id: "b", type: "vente", montant: 40000, benefice_etabli: 12000, created_at: ilYA(3),
    date_iso: ilYA(3).slice(0, 10), details_facture: { client: "Awa" } },
  { id: "c", type: "vente", montant: 200000, benefice_etabli: 60000, created_at: ilYA(9),
    date_iso: ilYA(9).slice(0, 10), details_facture: { client: "Moussa" } },
];

const PRODUITS = [
  { id: "1", nom: "A", stock: 50, seuil_alerte: 2 },
  { id: "2", nom: "B", stock: 50, seuil_alerte: 2 },
  { id: "3", nom: "C", stock: 1, seuil_alerte: 2 },
  { id: "4", nom: "D", stock: 0, seuil_alerte: 2 },
];

const poser = (props = {}) => render(
  <Dashboard kpi={{ dettes: 0 }} historique={HISTORIQUE} credits={[]} produits={PRODUITS}
    estPatron onImprimer={vi.fn()} onWhatsApp={vi.fn()} {...props} />
);

/* ON CLIQUE LE BOUTON DE PÉRIODE, PAS N'IMPORTE QUEL « Aujourd'hui ».

   Le sélecteur de date en haut de l'écran en affiche un autre. Chercher
   le texte au hasard dans la page attraperait le mauvais. */
const basculer = (libelle) => {
  /* ON VISE LA RANGÉE « COMPARER », PAS « AFFICHER » — 25 déc. 2026.

     L'écran portait deux rangées de périodes dont trois libellés étaient
     identiques au mot près. Chercher par le texte visible trouvait la
     première venue, et ce test réglait la mauvaise ; chaque bouton
     annonçait donc son rôle.

     29 DÉCEMBRE 2026 — « dans l'accueil je vois le filtrage par date
     2 fois ». La seconde rangée est partie : la comparaison suit
     l'affichage. Il n'y a plus de « Comparer : », et plus d'ambiguïté
     à lever — mais on garde l'annonce comme repère, parce qu'un test
     qui vise un libellé visible se rebrise au premier changement de
     mot. */
  const bouton = [...document.querySelectorAll("button")]
    .find(b => b.getAttribute("aria-label") === `Afficher : ${libelle}`);
  expect(bouton, `bouton « Afficher : ${libelle} » introuvable`).toBeTruthy();
  fireEvent.click(bouton);
};

describe("La flèche de variation", () => {
  it("LA HAUSSE EST VERTE SUR LES VENTES, ROUGE SUR LES DÉPENSES", () => {
    /* Le même code couleur partout ferait dire au tableau de bord qu'une
       explosion des dépenses est une bonne nouvelle. */
    const { container: bon } = render(<Variation pct={20} />);
    const { container: mauvais } = render(<Variation pct={20} bonSiBaisse />);
    expect(bon.textContent).toBe("+20 %");
    expect(mauvais.textContent).toBe("+20 %");
    expect(bon.firstChild.style.color).not.toBe(mauvais.firstChild.style.color);
  });

  it("une baisse porte son signe moins", () => {
    const { container } = render(<Variation pct={-17.5} />);
    expect(container.textContent).toBe("-17,5 %");
  });

  it("SANS PASSÉ : « nouveau », PAS « +100 % »", () => {
    const { container } = render(<Variation pct={null} />);
    expect(container.textContent).toBe("nouveau");
    expect(container.textContent).not.toMatch(/%/);
  });

  it("zéro est neutre, ni vert ni rouge", () => {
    const { container: zero } = render(<Variation pct={0} />);
    const { container: hausse } = render(<Variation pct={5} />);
    expect(zero.firstChild.style.color).not.toBe(hausse.firstChild.style.color);
  });
});

describe("Les indicateurs de la période", () => {
  it("LE CHIFFRE PORTE SA VARIATION", () => {
    poser();
    basculer("7 derniers jours");
    /* DANS LE BLOC DE LA PÉRIODE. « Total des ventes » apparaît aussi
       dans les chiffres du jour, plus bas : sans ce cadrage, le test
       lirait le mauvais chiffre et passerait pour de mauvaises raisons. */
    const bloc = screen.getByLabelText("Indicateurs de la période");
    const ca = within(bloc).getByText(/Total des ventes/i).parentElement;
    expect(ca.textContent).toMatch(/100[\s ]?000/);
    expect(ca.textContent).toMatch(/-50 %/);
  });

  it("ET LE FILTRE COMMANDE TOUT, LA COMPARAISON COMPRISE", () => {
    /* 29 décembre 2026 — depuis qu'il n'y a plus qu'un réglage, la
       comparaison porte sur les bornes EXACTEMENT affichées. C'est ce
       qui empêche la flèche de parler d'une période que l'écran ne
       montre pas. On vérifie donc que le nombre de jours comparés SUIT
       le filtre, au lieu de viser un chiffre figé : « cette année » ne
       fait pas 365 jours le 25 décembre, et un test qui l'exigeait
       mentait sur ce que l'écran promet. */
    poser();
    basculer("un seul jour");
    expect(screen.getByText(/comparé aux 1 jour\(s\) d'avant/i)).toBeTruthy();

    basculer("7 derniers jours");
    expect(screen.getByText(/comparé aux 7 jour\(s\) d'avant/i)).toBeTruthy();

    basculer("30 derniers jours");
    expect(screen.getByText(/comparé aux 30 jour\(s\) d'avant/i)).toBeTruthy();
  });

  it("et « depuis le début » ne compare rien plutôt que de mentir", () => {
    /* Sans période d'avant, une flèche serait inventée. On l'écrit au
       lieu d'afficher un pourcentage sorti de nulle part. */
    poser();
    basculer("Depuis le début");
    expect(screen.getByText(/n'a pas de veille/i)).toBeTruthy();
  });

  it("deux achats de la même cliente font UNE cliente", () => {
    poser();
    basculer("7 derniers jours");
    const clients = screen.getByText(/Clients servis/i).parentElement;
    expect(within(clients).getByText("1")).toBeTruthy();
    const ventes = screen.getByText("Ventes").parentElement;
    expect(within(ventes).getByText("2")).toBeTruthy();
  });

  it("LE VENDEUR NE VOIT NI CHIFFRE D'AFFAIRES NI MARGE", () => {
    poser({ estPatron: false });
    expect(screen.queryByText(/Comparé aux/i)).toBeNull();
    expect(screen.queryByText("Panier moyen")).toBeNull();
  });
});

describe("L'état du stock", () => {
  it("DIT LA PROPORTION, pas seulement les nombres", () => {
    /* 1 rupture sur 4 articles n'est pas la même nouvelle que 1 sur 300.
       Sans le pourcentage, on ne peut pas faire la différence. */
    poser();
    expect(screen.getByText(/ÉTAT DU STOCK · 4 article/i)).toBeTruthy();
    const rupture = screen.getByText("En rupture").parentElement;
    expect(rupture.textContent).toMatch(/1 · 25 %/);
  });

  it("les trois états sont nommés", () => {
    poser();
    expect(screen.getByText("Disponibles")).toBeTruthy();
    expect(screen.getByText("Stock faible")).toBeTruthy();
    expect(screen.getByText("En rupture")).toBeTruthy();
  });

  it("un catalogue vide n'affiche pas de bloc vide", () => {
    poser({ produits: [] });
    expect(screen.queryByText(/ÉTAT DU STOCK/i)).toBeNull();
  });

  it("et il reste visible pour un vendeur : c'est lui qui est devant l'étagère", () => {
    poser({ estPatron: false });
    expect(screen.getByText(/ÉTAT DU STOCK/i)).toBeTruthy();
  });
});

describe("LE MÊME CHIFFRE NE S'AFFICHE PAS DEUX FOIS", () => {
  /* Le 22 déc. 2026, le bloc de période a été posé au-dessus des chiffres
     du jour. Réglé sur « Aujourd'hui », il répétait mot pour mot le total
     des ventes déjà affiché plus bas.

     Ce n'est pas qu'une question de place. Un commerçant qui voit deux
     fois la même somme se demande laquelle croire — puis cesse de croire
     les deux. Un tableau de bord qui se répète perd sa seule utilité :
     qu'on lui fasse confiance sans vérifier. */

  it("DEUX TITRES SÉPARENT LES DEUX QUESTIONS", () => {
    poser();
    expect(screen.getByText("AUJOURD'HUI")).toBeTruthy();
    /* « SUR LA PÉRIODE » jusqu'au 25 déc. 2026. Le titre a été précisé le
       jour où une deuxième rangée de périodes est apparue sur cet écran :
       deux réglages peuvent coexister s'ils disent chacun ce qu'ils
       font. */
    expect(screen.getByText("ÉVOLUTION")).toBeTruthy();
  });

  it("le total des ventes du jour ne double plus le bloc de période", () => {
    poser();
    /* Filtre sur « Aujourd'hui » : c'est là que le doublon se voyait. */
    basculer("un seul jour");
    const bloc = screen.getByLabelText("Indicateurs de la période");
    const dansLeBloc = within(bloc).getAllByText(/Total des ventes/i).length;
    const dansLaPage = screen.getAllByText(/Total des ventes/i).length;
    expect(dansLeBloc).toBe(1);
    expect(dansLaPage).toBe(1);
  });

  it("MAIS LES DÉPENSES DU JOUR RESTENT : rien d'autre ne les donne", () => {
    poser();
    expect(screen.getByText(/Dépenses/i)).toBeTruthy();
  });

  it("et le vendeur garde son chiffre du jour dans la carte héros", () => {
    /* Le bloc de période lui est fermé. Si on lui retirait aussi la carte
       héros, il n'aurait plus aucun chiffre de sa journée. */
    poser({ estPatron: false });
    expect(screen.queryByLabelText("Indicateurs de la période")).toBeNull();
    expect(screen.getByText(/Total des ventes/i)).toBeTruthy();
  });
});
