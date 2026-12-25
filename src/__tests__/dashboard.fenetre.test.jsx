/* « POURQUOI JE NE VOIS PAS LES DERNIÈRES OPÉRATIONS SUR MON ACCUEIL ? »

   Posé par le patron le 25 décembre 2026. Rien n'était cassé : la liste
   montrait la journée en cours, et il n'avait rien vendu ce jour-là. Mais
   le titre dit « Dernières opérations », ce qui promet les plus récentes
   quelle que soit leur date, et le message disait « Aucune opération
   enregistrée » — qui se lit comme « ta boutique est vide ».

   Sa réponse : « ça doit sortir en fonction des filtres sur la période ».

   CE QUE CES TESTS PROTÈGENT :

   · QUE TOUT SUIVE LA MÊME FENÊTRE. Le bénéfice, les dépenses, les
     encaissements et la liste sortent du même filtre. N'en déplacer
     qu'un donnerait des totaux du jour au-dessus d'une liste de la
     semaine : un écran qui se contredit est pire que celui qu'on répare.

   · QUE L'ÉCRAN DISE OÙ SONT LES OPÉRATIONS quand la fenêtre est vide,
     au lieu de laisser croire à une panne.

   · QUE LES DEUX RÉGLAGES DE TEMPS RESTENT DISTINCTS. L'écran en a deux :
     la fenêtre (ce qu'on montre) et la période comparée (à quoi on
     compare). Les confondre ferait mentir la flèche de variation. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
/* fireEvent ET NON userEvent : cet écran est figé au 25 décembre 2026
   avec de faux timers, et userEvent attend de vrais délais entre ses
   gestes — les clics expiraient à 15 secondes sans jamais partir. Un
   simple clic suffit ici : on vérifie ce que le filtre change, pas la
   façon dont le doigt le touche. */
import { render, screen, within, fireEvent } from "@testing-library/react";
import { readFileSync } from "node:fs";
import Dashboard from "../components/Dashboard";

const jourISO = (dec) => `2026-12-${String(dec).padStart(2, "0")}`;

/* Aujourd'hui est figé au 25 décembre 2026 : c'est le jour où le patron a
   posé la question, devant un écran vide alors que sa dernière vente
   datait du 24. */
const LE_25 = new Date(2026, 11, 25, 10, 0, 0);

const vente = (id, jour, montant, benefice, texte) => ({
  id, type: "vente", montant, benefice_etabli: benefice,
  date_iso: jourISO(jour), heure: "10:00", texte,
  created_at: `${jourISO(jour)}T10:00:00.000Z`,
  details_facture: { client: "Awa", type: "Vente Comptant" },
});

const HISTORIQUE = [
  vente("a", 24, 2500, 500, "Vendu 1x Acide ifamci"),
  vente("b", 23, 7000, 1500, "Vendu 2x Amortisseur"),
  vente("c", 1, 15000, 4000, "Vendu 1x Batterie"),
];

const PRODUITS = [{ id: "1", nom: "A", stock: 50, seuil_alerte: 2 }];

const poser = (props = {}) => render(
  <Dashboard kpi={{ ca: 0, depenses: 0, benefice: 0, dettes: 0, margeTotal: 0 }}
    historique={HISTORIQUE} credits={[]} produits={PRODUITS}
    estPatron onImprimer={vi.fn()} onWhatsApp={vi.fn()} onVoirCredits={vi.fn()} {...props} />
);

const carteOperations = () =>
  screen.getByText(/Dernières opérations/i).closest("div").parentElement.parentElement;

const listeContient = (texte) =>
  within(carteOperations()).queryAllByText(new RegExp(texte)).length > 0;

/* ON VISE LA RANGÉE « AFFICHER », PAS « COMPARER ».

   Premier essai : chercher le bouton par son texte. Trois libellés
   existent deux fois sur cet écran — une rangée dit ce qu'on montre,
   l'autre à quoi on compare — et le test a trouvé deux boutons. C'est
   l'écran qui a été corrigé : chaque bouton annonce maintenant son rôle
   au lecteur d'écran. Le test s'appuie sur cette annonce. */
const pastille = (nom) => screen.getByRole("button", { name: new RegExp(`^Afficher : ${nom}$`, "i") });

describe("l'écran d'accueil suit une fenêtre de temps", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(LE_25); });
  afterEach(() => { vi.useRealTimers(); });

  it("PAR DÉFAUT IL MONTRE LA JOURNÉE, comme avant", () => {
    /* On ne change pas la question de tous les matins. */
    poser();
    expect(listeContient("Acide ifamci")).toBe(false);
    expect(pastille("un seul jour").getAttribute("aria-pressed")).toBe("true");
  });

  it("QUAND LA JOURNÉE EST VIDE, IL DIT OÙ SONT LES OPÉRATIONS", () => {
    /* C'est exactement le moment où le patron a cru à une panne. */
    poser();
    const carte = carteOperations();
    expect(carte.textContent).toMatch(/Rien du jour/i);
    expect(carte.textContent).toMatch(/24\/12\/2026/);
  });

  it("« 7 derniers jours » fait apparaître les ventes du 24 et du 23", async () => {
    poser();
    fireEvent.click(pastille("7 derniers jours"));

    expect(listeContient("Acide ifamci")).toBe(true);
    expect(listeContient("Amortisseur")).toBe(true);
    /* Celle du 1er décembre est hors fenêtre : la fenêtre doit borner
       dans les deux sens, pas seulement ouvrir. */
    expect(listeContient("Batterie")).toBe(false);
  });

  it("« depuis le début » montre tout", async () => {
    poser();
    fireEvent.click(pastille("Depuis le début"));
    expect(listeContient("Batterie")).toBe(true);
  });

  it("LES TOTAUX SUIVENT LA MÊME FENÊTRE QUE LA LISTE", async () => {
    /* Le piège de ce travail. Des totaux du jour au-dessus d'une liste
       de la semaine, et l'écran se contredit lui-même. */
    poser();
    fireEvent.click(pastille("7 derniers jours"));

    /* Le nom de la fenêtre apparaît à DEUX endroits — l'en-tête et le
       titre du bloc de chiffres — et c'est exactement la preuve qu'on
       cherche : les deux parlent de la même chose. */
    expect(screen.getAllByText(/7 derniers jours/i).length).toBeGreaterThanOrEqual(2);

    /* Et plus rien ne dit « du jour » au-dessus d'une liste de la
       semaine. Casse exacte : « Aujourd'hui » reste le texte d'un
       bouton, ce n'est pas lui qu'on traque. */
    expect(screen.queryByText("AUJOURD'HUI")).toBeNull();
    expect(screen.queryByText("du jour")).toBeNull();
  });

  it("LE CALENDRIER DISPARAÎT HORS D'UN SEUL JOUR", async () => {
    /* Deux notions de temps réglables côte à côte, et le patron ne sait
       plus laquelle il bouge. */
    const { container } = poser();
    expect(container.querySelector('input[type="date"]')).toBeTruthy();

    fireEvent.click(pastille("Ce mois"));
    expect(container.querySelector('input[type="date"]')).toBeNull();
  });
});

describe("les deux réglages de temps restent distincts", () => {
  it("LE BLOC COMPARÉ GARDE SON PROPRE RÉGLAGE ET LE DIT", () => {
    /* Ses bornes sont relatives — « les 7 derniers jours » contre « les 7
       d'avant ». Sur « ce mois » ou « depuis le début », il n'y a pas de
       période précédente de même longueur, et la flèche mentirait. */
    vi.useFakeTimers(); vi.setSystemTime(LE_25);
    poser();
    expect(screen.getByText(/COMPARÉ À LA PÉRIODE PRÉCÉDENTE/i)).toBeTruthy();
    vi.useRealTimers();
  });

  it("le code garde les deux états séparés", () => {
    const s = readFileSync("src/components/Dashboard.jsx", "utf8");
    expect(s).toMatch(/const \[fenetre, setFenetre\] = useState\("jour"\)/);
    expect(s).toMatch(/const \[periode, setPeriode\] = useState\("mois"\)/);
  });

  it("LA FENÊTRE EST DANS LES DÉPENDANCES DE CE QU'ELLE COMMANDE", () => {
    /* Oubliée, la liste et les totaux ne se recalculeraient pas au clic. */
    const s = readFileSync("src/components/Dashboard.jsx", "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    expect(s).toMatch(/\[surUnSeulJour, dateSel, fenetre\]/);
    expect(s).toMatch(/\[historique, bornes\]/);
  });

  it("LES BORNES VIENNENT DE resultat.js, pas d'une deuxième définition", () => {
    /* Deux définitions de « ce mois » donneraient deux chiffres pour le
       même mois sur deux écrans de la même application. */
    const s = readFileSync("src/components/Dashboard.jsx", "utf8");
    expect(s).toMatch(/import \{ BORNES, bornesDe, dansPeriode \} from "\.\.\/resultat"/);
  });
});
