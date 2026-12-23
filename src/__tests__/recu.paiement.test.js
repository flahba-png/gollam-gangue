/* LE REÇU D'UN RÈGLEMENT — demandé le 23 déc. 2026.

   « On doit pouvoir faire un reçu de paiement après un règlement, que ce
   soit côté client ou côté fournisseur. »

   CE QUE CE PAPIER PROUVE. Pas une vente : de l'argent a changé de main,
   et il reste tant après. C'est la pièce que le client agite trois mois
   plus tard en disant « j'ai payé ». Elle doit donc être juste sur trois
   points — le sens, le montant, et le reste. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  genererTexteRecuPaiement, imprimerRecuPaiement,
  SENS_CLIENT, SENS_FOURNISSEUR,
} from "../recuPaiement";

const BOUTIQUE = { nom: "Ets Gangue", ville: "Issia", telephone: "0769691415" };

describe("Le sens du règlement", () => {
  it("UN SENS MANQUANT CASSE TOUT DE SUITE", () => {
    /* Sans valeur par défaut, et c'est voulu. Un reçu qui se trompe de
       sens prouve EXACTEMENT LE CONTRAIRE de ce qui s'est passé — et
       c'est une pièce qu'on sort dans une dispute. Mieux vaut planter à
       l'appel qu'imprimer un papier faux. */
    expect(() => genererTexteRecuPaiement({ montant: 5000 }, BOUTIQUE)).toThrow(/sens/);
    expect(() => genererTexteRecuPaiement({ sens: "peu_importe" }, BOUTIQUE)).toThrow(/sens/);
  });

  it("CÔTÉ CLIENT, LA BOUTIQUE REÇOIT", () => {
    const t = genererTexteRecuPaiement(
      { sens: SENS_CLIENT, nom: "Awa Koné", montant: 50000, mode: "wave", reste: 20000 }, BOUTIQUE);
    expect(t).toMatch(/REÇU DE PAIEMENT/);
    expect(t).toMatch(/Reçu de : \*Awa Koné\*/);
    expect(t).toMatch(/RESTE DÛ/);
    expect(t).not.toMatch(/Payé à/);
  });

  it("CÔTÉ FOURNISSEUR, ELLE PAIE", () => {
    const t = genererTexteRecuPaiement(
      { sens: SENS_FOURNISSEUR, nom: "Sotra Pièces", montant: 400000, mode: "especes", reste: 0 }, BOUTIQUE);
    expect(t).toMatch(/REÇU DE RÈGLEMENT/);
    expect(t).toMatch(/Payé à : \*Sotra Pièces\*/);
    expect(t).toMatch(/RESTE À PAYER|SOLDÉ/);
    expect(t).not.toMatch(/Reçu de :/);
  });
});

describe("Ce que le reçu doit dire", () => {
  const p = { sens: SENS_CLIENT, nom: "Awa", montant: 50000, mode: "orange", reste: 20000 };

  it("LE MONTANT ET LE MODE", () => {
    /* Le mode est la raison d'être de ce reçu : c'est lui qui distingue
       « j'ai donné les billets » de « j'ai envoyé par Orange Money ». */
    const t = genererTexteRecuPaiement(p, BOUTIQUE);
    expect(t).toMatch(/50[\s  ]?000/);
    expect(t).toMatch(/Orange/i);
  });

  it("CE QUI RESTE APRÈS — c'est le point qu'on conteste", () => {
    expect(genererTexteRecuPaiement(p, BOUTIQUE)).toMatch(/RESTE DÛ : \*20[\s  ]?000/);
  });

  it("ET QU'IL N'Y A PLUS RIEN, QUAND C'EST SOLDÉ", () => {
    const t = genererTexteRecuPaiement({ ...p, reste: 0 }, BOUTIQUE);
    expect(t).toMatch(/SOLDÉ/);
    expect(t).not.toMatch(/RESTE DÛ/);
  });

  it("UN RESTE NÉGATIF NE S'IMPRIME PAS", () => {
    /* Un arrondi ou un trop-perçu donnerait « RESTE DÛ : -2 000 », que
       personne ne sait lire. Zéro et en dessous, c'est soldé. */
    expect(genererTexteRecuPaiement({ ...p, reste: -2000 }, BOUTIQUE)).toMatch(/SOLDÉ/);
  });
});

describe("Ce que le reçu ne doit PAS dire", () => {
  const p = { sens: SENS_CLIENT, nom: "Awa", montant: 50000, mode: "especes", reste: 0 };

  it("JAMAIS LE MOT « FACTURE »", () => {
    /* Gollam n'imprime pas de facture homologuée DGI. Un reçu de
       versement n'en est pas une, et le mot ne doit pas y figurer. */
    expect(genererTexteRecuPaiement(p, BOUTIQUE)).not.toMatch(/facture/i);
  });

  it("NI TVA, NI PRIX D'ACHAT, NI MARGE", () => {
    /* Un règlement n'est pas une opération commerciale : la vente a déjà
       eu lieu. Une TVA ici la compterait deux fois. */
    const t = genererTexteRecuPaiement(p, { ...BOUTIQUE, taux_tva: 18 });
    expect(t).not.toMatch(/TVA|HT\b|bénéfice|marge|prix d'achat/i);
  });

  it("ET JAMAIS « GOLLAM » À LA PLACE DE L'ENSEIGNE", () => {
    /* Le reçu part chez le client du commerçant. Gollam n'a rien à faire
       sur le papier d'une autre entreprise. */
    const t = genererTexteRecuPaiement(p, {});
    expect(t).not.toMatch(/GOLLAM/i);
    expect(t).toMatch(/MA BOUTIQUE/);
  });
});

/* ── L'IMPRESSION ────────────────────────────────────────────────── */
vi.mock("../impression", async (orig) => {
  const vrai = await orig();
  return { ...vrai, ouvrirImpression: vi.fn(() => ({ ok: true })) };
});
const { ouvrirImpression, BLOQUEE } = await import("../impression");

describe("Le ticket imprimé", () => {
  beforeEach(() => ouvrirImpression.mockClear());

  const imprimer = (p) => {
    imprimerRecuPaiement(p, BOUTIQUE);
    return ouvrirImpression.mock.calls.at(-1)[0];
  };

  it("DEUX EXEMPLAIRES SUR LE MÊME TICKET", () => {
    /* Un reçu dont le commerçant ne garde pas de trace ne lui sert à
       rien le jour où on le conteste — et il n'allait pas imprimer deux
       fois de suite. */
    const { corps } = imprimer({ sens: SENS_CLIENT, nom: "Awa", montant: 5000, mode: "especes", reste: 0 });
    expect(corps).toMatch(/EXEMPLAIRE CLIENT/);
    expect(corps).toMatch(/EXEMPLAIRE BOUTIQUE/);
  });

  it("LA SIGNATURE SUIT LE SENS", () => {
    /* Piège attrapé en écrivant ce module : la comparaison était
       enfermée dans une chaîne de caractères, donc jamais vraie — le
       reçu d'un client annonçait « Signature fournisseur ». */
    expect(imprimer({ sens: SENS_CLIENT, nom: "Awa", montant: 1, mode: "especes" }).corps)
      .toMatch(/Signature client/);
    expect(imprimer({ sens: SENS_FOURNISSEUR, nom: "Sotra", montant: 1, mode: "especes" }).corps)
      .toMatch(/Signature fournisseur/);
  });

  it("UN RESTE NÉGATIF NE S'IMPRIME PAS NON PLUS", () => {
    /* GARDE AJOUTÉ APRÈS UNE MUTATION QUI N'A RÉVEILLÉ PERSONNE. Le
       `Math.max(0, …)` existe en DEUX exemplaires — un pour le texte
       WhatsApp, un pour le ticket — et seul le premier était éprouvé.
       Retirer celui du ticket ne cassait aucun test : la moitié
       imprimée, celle qu'on garde dans un classeur, n'était pas
       couverte. */
    const { corps } = imprimer({ sens: SENS_CLIENT, nom: "Awa", montant: 5000, mode: "especes", reste: -2000 });
    expect(corps).not.toMatch(/-\s*2[\s  ]?000/);
    expect(corps).toMatch(/SOLDÉ/);
  });

  it("LE NOM DU CLIENT EST ÉCHAPPÉ", () => {
    /* La fenêtre d'impression tourne sur le MÊME DOMAINE que
       l'application, donc avec la session du patron. Un nom contenant du
       HTML s'exécuterait avec ses droits à lui — et ce nom-là est saisi
       par un vendeur. Voir securite.js. */
    const { corps, titre } = imprimer({
      sens: SENS_CLIENT, nom: '<img src=x onerror="alert(1)">', montant: 1, mode: "especes",
    });
    expect(corps).not.toMatch(/<img src=x/);
    expect(corps).toMatch(/&lt;img/);
    expect(titre).not.toMatch(/<img src=x/);
  });

  it("IL PASSE PAR LA FENÊTRE SÛRE, PAS PAR window.open", () => {
    /* ouvrirImpression pose la barre de retour — sans elle, le
       commerçant est enfermé dans une fenêtre sans navigation sur son
       téléphone, en pleine vente. Et elle rend BLOQUEE au lieu de
       planter quand le navigateur refuse la fenêtre. */
    imprimer({ sens: SENS_CLIENT, nom: "Awa", montant: 1, mode: "especes" });
    expect(ouvrirImpression).toHaveBeenCalledOnce();
  });

  it("UNE FENÊTRE REFUSÉE EST SIGNALÉE, PAS AVALÉE", () => {
    ouvrirImpression.mockReturnValueOnce(BLOQUEE);
    expect(imprimerRecuPaiement({ sens: SENS_CLIENT, nom: "Awa", montant: 1, mode: "especes" }, BOUTIQUE))
      .toBe(BLOQUEE);
  });
});
