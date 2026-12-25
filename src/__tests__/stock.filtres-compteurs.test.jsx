/* LES COMPTEURS DU STOCK SONT DES BOUTONS DE FILTRE.

   Demandé par le patron le 25 décembre 2026 : « je veux que ça soit des
   boutons de filtre. Quand on touche le stock disponible, on voit les
   produits qui sont disponibles. Quand on touche le stock en péril, on
   voit les produits qui sont finis. »

   Les chiffres étaient déjà là et déjà justes. Ce qui manquait, c'est que
   les toucher ne faisait rien — et un chiffre qu'on ne peut pas ouvrir
   oblige à faire défiler 2 724 articles pour retrouver les 187 qui
   comptent.

   CE QUE CES TESTS PROTÈGENT VRAIMENT : que la tuile et la liste parlent
   du même ensemble. Si la tuile dit 2 et que la liste en montre 3, le
   patron ne sait plus lequel croire, et la bande entière perd sa valeur —
   elle sert justement à décider sans ouvrir. */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import Stock from "../components/Stock";
import { BandeCompteurs } from "../components/Compteurs";

vi.mock("../supabase", () => ({
  supabase: { from: () => new Proxy({}, { get: () => () => ({}) }) },
}));

/* Quatre articles, un par état, plus un deuxième disponible : « 2 · 50 % »
   dans la barre de proportions vient de là. */
const PRODUITS = [
  { id: "1", nom: "Patin", stock: 50, seuil_alerte: 2, prix_vente: 2000 },
  { id: "2", nom: "Ampoule", stock: 50, seuil_alerte: 2, prix_vente: 500 },
  { id: "3", nom: "Pneu", stock: 1, seuil_alerte: 2, prix_vente: 15000 },
  { id: "4", nom: "Batterie", stock: 0, seuil_alerte: 2, prix_vente: 30000 },
];

const poser = (props = {}) => render(
  <Stock produits={PRODUITS} boutiqueActive={{ id: "b1", nom: "Issia" }}
    historique={[]} monNom="Patron" onRefresh={vi.fn()} onStatut={vi.fn()}
    peutModifier voirPrixAchat {...props} />
);

const tuile = (libelle) => screen.getByRole("button", { name: new RegExp(libelle, "i") });

/* Les noms d'articles n'apparaissent que dans la liste : la barre de
   proportions ne nomme que les états (« Disponibles », « En rupture »).
   Chercher sur l'écran entier est donc exact, et un conteneur deviné à
   coups de closest() se casse au premier changement de mise en page. */
const listeContient = (nom) => screen.queryAllByText(new RegExp(nom)).length > 0;
const combienAnnonce = () => Number(/CATALOGUE \((\d+) articles\)/.exec(screen.getByText(/CATALOGUE \(/).textContent)[1]);

describe("toucher un compteur filtre la liste", () => {
  it("RUPTURE ne montre que ce qui est fini", async () => {
    const user = userEvent.setup();
    poser();
    expect(combienAnnonce()).toBe(4);

    await user.click(tuile("RUPTURE"));

    expect(combienAnnonce()).toBe(1);
    expect(listeContient("Batterie")).toBe(true);
    expect(listeContient("Patin")).toBe(false);
    expect(listeContient("Pneu")).toBe(false);
  });

  it("DISPONIBLES ne montre que ce qui est au-dessus du seuil", async () => {
    const user = userEvent.setup();
    poser();

    await user.click(tuile("DISPONIBLES"));

    expect(combienAnnonce()).toBe(2);
    expect(listeContient("Patin")).toBe(true);
    expect(listeContient("Ampoule")).toBe(true);
    /* Pneu est à 1 pour un seuil de 2 : il n'est pas « disponible », il
       est à recommander. C'est la frontière qui compte. */
    expect(listeContient("Pneu")).toBe(false);
    expect(listeContient("Batterie")).toBe(false);
  });

  it("À COMMANDER ne montre que ce qui est au seuil ou en dessous, sans être fini", async () => {
    const user = userEvent.setup();
    poser();

    await user.click(tuile("À COMMANDER"));

    expect(combienAnnonce()).toBe(1);
    expect(listeContient("Pneu")).toBe(true);
    /* Un article fini n'est pas « à recommander » ici : il a sa propre
       tuile. Sinon on le compterait deux fois et la somme des tuiles
       dépasserait le total des articles. */
    expect(listeContient("Batterie")).toBe(false);
  });

  it("LES TROIS ÉTATS ADDITIONNÉS FONT LE TOTAL — aucun article perdu, aucun compté deux fois", async () => {
    /* La promesse qui rend les boutons utilisables : on les touche l'un
       après l'autre et on a vu tout le catalogue. */
    const user = userEvent.setup();
    poser();
    let somme = 0;
    for (const nom of ["DISPONIBLES", "À COMMANDER", "RUPTURE"]) {
      await user.click(tuile(nom));
      somme += combienAnnonce();
    }
    await user.click(tuile("ARTICLES"));
    expect(somme).toBe(combienAnnonce());
    expect(somme).toBe(PRODUITS.length);
  });

  it("ARTICLES remet tout, et retoucher la tuile active la relâche", async () => {
    const user = userEvent.setup();
    poser();

    await user.click(tuile("RUPTURE"));
    expect(combienAnnonce()).toBe(1);

    await user.click(tuile("ARTICLES"));
    expect(combienAnnonce()).toBe(4);

    /* Le deuxième geste : retoucher la tuile déjà active. Sans ça, un
       commerçant qui a touché RUPTURE par curiosité cherche la sortie. */
    await user.click(tuile("RUPTURE"));
    expect(combienAnnonce()).toBe(1);
    await user.click(tuile("RUPTURE"));
    expect(combienAnnonce()).toBe(4);
  });

  it("la tuile active s'annonce comme enfoncée", async () => {
    /* Au doigt, le cadre plus épais suffit. Au lecteur d'écran, non :
       sans aria-pressed, rien ne dit quel filtre est posé. */
    const user = userEvent.setup();
    poser();
    expect(tuile("RUPTURE").getAttribute("aria-pressed")).toBe("false");
    await user.click(tuile("RUPTURE"));
    expect(tuile("RUPTURE").getAttribute("aria-pressed")).toBe("true");
    expect(tuile("ARTICLES").getAttribute("aria-pressed")).toBe("false");
  });

  it("LE FILTRE D'ÉTAT N'EFFACE PAS LA RECHERCHE", async () => {
    /* C'est le croisement qui sert au moment de commander : ce qui est
       fini, chez cette marque-là. */
    const user = userEvent.setup();
    poser();
    const champ = screen.getByPlaceholderText(/recherche/i);
    await user.type(champ, "Patin");
    expect(combienAnnonce()).toBe(1);

    await user.click(tuile("RUPTURE"));
    /* Patin est disponible : croiser avec « rupture » ne doit rien
       laisser, et surtout pas jeter la recherche pour sauver la face. */
    expect(combienAnnonce()).toBe(0);
    expect(champ.value).toBe("Patin");
  });

  it("quand le croisement ne laisse rien, le bouton d'effacement relâche AUSSI l'état", async () => {
    /* Sans ça : le patron touche RUPTURE, lit « aucun article ne
       correspond », touche « effacer les filtres », et la liste reste
       vide. Il conclut que son catalogue a disparu. */
    const user = userEvent.setup();
    poser();
    await user.type(screen.getByPlaceholderText(/recherche/i), "Patin");
    await user.click(tuile("RUPTURE"));
    expect(combienAnnonce()).toBe(0);

    await user.click(screen.getByRole("button", { name: /effacer la recherche et les filtres/i }));
    expect(combienAnnonce()).toBe(4);
    expect(tuile("RUPTURE").getAttribute("aria-pressed")).toBe("false");
  });
});

describe("les libellés se lisent d'un coup d'œil", () => {
  it("LE MOT « À COMMANDER » VIENT DES TRADUCTIONS, pas d'un texte en dur", () => {
    /* La tuile disait « À RECOMMANDER » alors que le patron avait fait
       renommer « À racheter » en « À commander » la veille. Un écran qui
       écrit son vocabulaire en dur rate chaque renommage suivant. */
    const s = readFileSync("src/components/Stock.jsx", "utf8");
    expect(s).toMatch(/libelle: t\("reassort"\)\.toUpperCase\(\)/);
    expect(s).not.toMatch(/libelle: "À RECOMMANDER"/);
  });

  it("LES TUILES SONT ASSEZ LARGES POUR NE PAS COUPER LES MOTS", () => {
    /* À 72 px, « DISPONIBLES » s'affichait « DISPONIB / LES » sur un
       téléphone. Un mot cassé au milieu se déchiffre au lieu de se lire. */
    const s = readFileSync("src/components/Stock.jsx", "utf8");
    expect(s).toMatch(/largeurMin=\{120\}/);
  });

  it("mais la largeur d'origine reste celle des autres écrans", () => {
    /* Le défaut vaut pour les quatre tuiles du Stock, pas pour les deux
       ou trois des autres écrans. Changer la valeur par défaut irait
       remettre en page cinq écrans que personne n'a demandé de toucher. */
    const s = readFileSync("src/components/Compteurs.jsx", "utf8");
    expect(s).toMatch(/largeurMin = 72/);
  });
});

describe("la bande de compteurs reste ce qu'elle était pour les autres écrans", () => {
  it("SANS onClick, AUCUN BOUTON N'APPARAÎT", () => {
    /* Cette bande est partagée par Crédits, Dettes fournisseurs,
       Documents, Factures fournisseurs et Fiche produit. Un chiffre
       cliquable qui ne filtre rien apprend au commerçant à ne plus
       toucher les boutons. */
    render(<BandeCompteurs tuiles={[{ libelle: "IMPAYÉES", valeur: 7 }]} />);
    expect(screen.getByText("IMPAYÉES")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("avec onClick, c'est un vrai bouton et il appelle", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<BandeCompteurs tuiles={[{ libelle: "IMPAYÉES", valeur: 7, onClick }]} />);
    await user.click(screen.getByRole("button", { name: /IMPAYÉES/i }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe("le code garde la promesse", () => {
  const src = () => readFileSync("src/components/Stock.jsx", "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

  it("le filtre d'état est dans les dépendances de la liste ET de la pagination", () => {
    /* Oublié, la liste ne se recalculerait pas au clic, et le bouton
       « afficher de plus » compterait des articles déjà filtrés. */
    const s = src();
    expect(s).toMatch(/useEffect\(\(\) => \{ setLimite\(PAR_PAGE\); \}, \[recherche, categorie, marque, tri, etat\]\)/);
    expect(s).toMatch(/\}, \[produits, recherche, categorie, marque, tri, etat\]\)/);
  });

  it("LA DÉFINITION DES ÉTATS N'EST PAS RÉÉCRITE AVEC D'AUTRES BORNES", () => {
    /* ETAT_DE doit poser exactement les mêmes bornes que etatStock()
       dans graphiques.js : zéro = fini, au-dessus du seuil = disponible.
       Une borne différente ici et la tuile ne dirait plus la même chose
       que la liste qu'elle ouvre. */
    const s = src();
    const i = s.indexOf("const ETAT_DE");
    expect(i).toBeGreaterThan(-1);
    const corps = s.slice(i, i + 260);
    expect(corps).toMatch(/q <= 0\) return "rupture"/);
    expect(corps).toMatch(/q <= \(p\.seuil_alerte \?\? 2\)\) return "alerte"/);
    expect(corps).toMatch(/return "dispo"/);
  });
});
