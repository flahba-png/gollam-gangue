/* Le palmarès disait « Les plus vendus » et classait par bénéfice.

   Ce n'est pas un détail de vocabulaire : l'article qui part le plus n'est
   presque jamais celui qui rapporte le plus, et un patron qui décide ses
   réassorts sur un titre faux se trompe de carton à commander. On ne
   tranche plus à sa place — il choisit la lecture, et le titre dit la
   vérité dans les deux cas. */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Stats from "../components/Stats";

vi.mock("../rapport", () => ({ imprimerRapportMensuel: vi.fn(), envoyerRapportWhatsApp: vi.fn() }));
vi.mock("../dossier", () => ({ imprimerDossierActivite: vi.fn() }));
/* UNE IMITATION DOIT RÉPONDRE À TOUT CE QUE LE VRAI MODULE SAIT FAIRE,
   MÊME À CE QUE CE TEST NE VÉRIFIE PAS.

   Ce faux module ne donnait que `exporterSYSCOHADA`, le seul export que
   l'écran utilisait alors. Le 25 décembre 2026, resultat.js s'est mis à
   lire `estVersement` depuis compta — et ces six tests sont tombés d'un
   coup, sur une erreur qui ne parlait ni du palmarès ni des ventes.

   On importe donc le vrai module et on ne remplace que ce qui doit
   l'être : l'export de fichier, qu'un test ne doit pas déclencher. Le
   reste suit tout seul, aujourd'hui et aux prochains ajouts. */
vi.mock("../compta", async (importOriginal) => ({
  ...(await importOriginal()),
  exporterSYSCOHADA: vi.fn(),
}));

/* Deux articles qui se contredisent exprès :
   - le bidon d'huile part en masse et ne rapporte presque rien ;
   - la batterie part peu et porte tout le bénéfice. */
const vente = (id, nom, qte, total, benefice) => ({
  id, type: "vente", date_iso: "2026-12-10", montant: total,
  benefice_etabli: benefice,
  details_facture: { lignes: [{ nom, qte, total }] },
});
const HISTORIQUE = [
  vente(1, "Bidon huile", 20, 20000, 1000),
  vente(2, "Batterie", 2, 60000, 20000),
];
const KPI = { benefice: 21000, ca: 80000, margeTotal: 21000 };

const poser = () => {
  const vue = render(<Stats kpi={KPI} historique={HISTORIQUE} produits={[]} />);
  return { ...vue, user: userEvent.setup() };
};
const ordre = (c, a, b) => c.textContent.indexOf(a) < c.textContent.indexOf(b);

describe("Palmarès : deux lectures, et le titre ne ment plus", () => {
  it("classe par bénéfice par défaut : la batterie passe devant", () => {
    const { container } = poser();
    expect(ordre(container, "Batterie", "Bidon huile")).toBe(true);
  });

  it("propose les deux lectures, sans en imposer une", () => {
    poser();
    expect(screen.getByText("Les plus vendus")).toBeTruthy();
    expect(screen.getByText("Les plus rentables")).toBeTruthy();
  });

  it("« Les plus vendus » reclasse vraiment par quantité", async () => {
    const { container, user } = poser();
    await user.click(screen.getByText("Les plus vendus"));
    expect(ordre(container, "Bidon huile", "Batterie")).toBe(true);
  });

  it("revenir aux plus rentables remet le bénéfice en tête", async () => {
    const { container, user } = poser();
    await user.click(screen.getByText("Les plus vendus"));
    await user.click(screen.getByText("Les plus rentables"));
    expect(ordre(container, "Batterie", "Bidon huile")).toBe(true);
  });

  it("affiche la quantité vendue, la question qu'un commerçant a posée", () => {
    poser();
    expect(screen.getByText(/20 vendu\(s\)/)).toBeTruthy();
  });

  it("dit lequel des deux classements est actif", async () => {
    const { user } = poser();
    const vendus = screen.getByText("Les plus vendus");
    expect(vendus.getAttribute("aria-pressed")).toBe("false");
    await user.click(vendus);
    expect(vendus.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("Les plus rentables").getAttribute("aria-pressed")).toBe("false");
  });
});
