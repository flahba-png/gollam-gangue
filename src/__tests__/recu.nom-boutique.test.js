import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { appliquerPays } from "../theme";
import { genererTexteRecu, imprimerFacture } from "../receipt";

/* Le reçu part CHEZ LE CLIENT du commerçant. C'est le seul papier de Gollam
   qui sort de la boutique et atterrit dans la main de quelqu'un d'autre.

   Un commerçant qui n'avait pas encore rempli le nom de sa boutique voyait
   « GOLLAM » s'imprimer à la place : la marque de son logiciel, en haut du
   reçu de SON client, comme si c'était son entreprise. Il ne pouvait pas
   le deviner depuis l'application — il ne le découvrait que devant un
   client, sur un papier déjà donné.

   Ces tests gardent la seule règle qui compte : sur le papier du
   commerçant, c'est son enseigne à lui, ou un repli neutre. Jamais nous. */

const LOG = {
  id: 987654321, heure: "14:05", montant: 12000, mode_paiement: "especes",
  details_facture: { client: "Diallo", article: "Ciment", total: 12000, reste: 0, type: "Vente" },
};

// imprimerFacture écrit dans une fenêtre : on l'intercepte pour lire le HTML.
const imprimerEtLire = (boutique) => {
  let html = "";
  const faux = { document: { write: (s) => { html += s; }, close: () => {} }, focus: () => {}, print: () => {} };
  const espion = vi.spyOn(window, "open").mockReturnValue(faux);
  imprimerFacture(LOG, boutique);
  espion.mockRestore();
  return html;
};

beforeEach(() => { localStorage.clear(); appliquerPays("CI"); vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("Reçu — le nom imprimé est celui du commerçant, jamais le nôtre", () => {
  it("n'écrit JAMAIS Gollam sur le reçu envoyé, même sans nom de boutique", () => {
    const t = genererTexteRecu(LOG, {});
    expect(t.toUpperCase()).not.toContain("GOLLAM");
    expect(t).toContain("MA BOUTIQUE");
  });

  it("n'écrit JAMAIS Gollam sur le reçu imprimé, même sans nom de boutique", () => {
    const html = imprimerEtLire({});
    expect(html.toUpperCase()).not.toContain("GOLLAM");
    expect(html).toContain("MA BOUTIQUE");
  });

  it("traite un nom vide comme un nom absent", () => {
    expect(genererTexteRecu(LOG, { nom: "" }).toUpperCase()).not.toContain("GOLLAM");
    expect(imprimerEtLire({ nom: "" }).toUpperCase()).not.toContain("GOLLAM");
  });

  it("imprime le nom du commerçant quand il existe", () => {
    const t = genererTexteRecu(LOG, { nom: "Quincaillerie Diallo", ville: "Issia" });
    expect(t).toContain("QUINCAILLERIE DIALLO");
    expect(t).not.toContain("MA BOUTIQUE");
    const html = imprimerEtLire({ nom: "Quincaillerie Diallo", ville: "Issia" });
    expect(html).toContain("QUINCAILLERIE DIALLO");
    expect(html).not.toContain("MA BOUTIQUE");
  });

  it("tire l'initiale du cercle du nom du commerçant, pas d'un G par défaut", () => {
    const html = imprimerEtLire({ nom: "Alimentation Keita" });
    expect(html).toContain('<div class="logo">A</div>');
  });

  it("met un M, pas un G, dans le cercle quand la boutique n'a pas de nom", () => {
    const html = imprimerEtLire({});
    expect(html).toContain('<div class="logo">M</div>');
    expect(html).not.toContain('<div class="logo">G</div>');
  });

  it("affiche le logo du commerçant quand il en a un, et pas d'initiale", () => {
    const html = imprimerEtLire({ nom: "Boutique Issia", logo: "data:image/png;base64,iVBORw0KGgo=" });
    expect(html).toContain("data:image/png;base64,iVBORw0KGgo=");
    expect(html).not.toContain('<div class="logo">');
  });

  it("ne glisse aucun fichier de marque Gollam dans le reçu", () => {
    const html = imprimerEtLire({ nom: "Boutique Issia" });
    expect(html).not.toContain("logo-gollam");
    expect(html).not.toContain("icon-512");
  });
});
