import { describe, it, expect, beforeEach } from "vitest";
import { appliquerPays } from "../theme";
import { genererTexteRecu } from "../receipt";

// Un reçu part chez le client. S'il annonce le mauvais pays, ou le métier de
// quelqu'un d'autre, c'est devant ses clients que le commerçant le découvre.

const LOG = {
  id: 123456789, heure: "10:30", montant: 5000, mode_paiement: "especes",
  details_facture: { client: "Keita", article: "Sac de riz", total: 5000, reste: 0, type: "Vente" },
};

beforeEach(() => { localStorage.clear(); appliquerPays("CI"); });

describe("Reçu — le pays suit la boutique", () => {
  it("annonce le Mali quand la boutique est au Mali", () => {
    appliquerPays("ML");
    const t = genererTexteRecu(LOG, { nom: "Alimentation Keita", ville: "Bamako" });
    expect(t).toContain("Bamako");
    expect(t).toContain("Mali");
    expect(t).not.toContain("Côte d'Ivoire");
  });

  it("reste correct pour une boutique ivoirienne", () => {
    const t = genererTexteRecu(LOG, { nom: "Quincaillerie", ville: "Daloa" });
    expect(t).toContain("Daloa");
    expect(t).toContain("Côte d'Ivoire");
  });

  it("n'écrit pas de ville fantôme quand la boutique n'en a pas", () => {
    appliquerPays("SN");
    const t = genererTexteRecu(LOG, { nom: "Boutique" });
    expect(t).toContain("Sénégal");
    expect(t).not.toContain("undefined");
  });
});
