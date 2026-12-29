/* LA FICHE D'UNE OPÉRATION — 29 décembre 2026.

   « Quand on voit l'information, on clique dessus et puis ça ouvre
   l'écran où se trouvent les modifications, annulation, retour,
   imprimer, relance message. »

   Chaque ligne du journal entassait jusqu'à cinq boutons-icônes de
   11 px avec 2 px de marge. Intouchables sur un téléphone de 375 px, et
   muets : aucun ne disait ce qu'il faisait. Et une entrée de stock
   n'offrait QUE « supprimer », alors que son annulation existait depuis
   la veille — c'est ce que le patron a constaté sur le terrain.

   CE QUE CES TESTS GARDENT, C'EST LA RÈGLE, PAS LA MISE EN PAGE :

   · ce qu'on ne peut pas faire est ÉCRIT, jamais caché — un bouton
     absent laisse chercher, une ligne qui explique répond ;
   · le geste qui efface est en dernier et seul de sa couleur ;
   · l'annulation d'une entrée passe par la MÊME fonction que l'écran
     des entrées, jamais par une copie. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import fs from "node:fs";

vi.mock("../supabase", () => ({ supabase: { from: () => ({}) } }));

import FicheOperation from "../components/FicheOperation";

const VENTE = {
  id: "h1", type: "vente", texte: "Vente #84", montant: 17000,
  date_iso: "2026-12-29", heure: "10:12", vendeur_nom: "KOFFI",
  details_facture: { lignes: [{ nom: "Casque", qte: 2, pu: 5000 }] },
};
const ENTREE = {
  id: "h2", type: "ajout", texte: "+10 x Patin", montant: 0,
  date_iso: "2026-12-29", heure: "09:00",
  details_facture: { nature: "paye", article: "Patin", quantite: 10 },
};
const PRODUITS = [{ id: "p1", nom: "Patin", stock: 40 }];

const poser = (props = {}) => {
  const f = {
    onFermer: vi.fn(), onImprimer: vi.fn(), onWhatsApp: vi.fn(),
    onRetour: vi.fn(), onModifier: vi.fn(), onSupprimer: vi.fn(),
    onAnnulerEntree: vi.fn(),
  };
  render(<FicheOperation operation={VENTE} produits={PRODUITS}
    peutModifier peutRetourner {...f} {...props} />);
  return { user: userEvent.setup(), ...f };
};

beforeEach(() => vi.clearAllMocks());

describe("une vente ouvre toutes ses actions, nommées", () => {
  it("les cinq actions sont en toutes lettres", async () => {
    poser();
    for (const mot of [/Imprimer le reçu/i, /Envoyer le reçu par WhatsApp/i,
                       /Faire un retour/i, /Corriger cette vente/i,
                       /Supprimer cette ligne/i]) {
      expect(screen.getByText(mot), `action manquante : ${mot}`).toBeTruthy();
    }
  });

  it("et le détail de la vente se lit sans ouvrir autre chose", () => {
    poser();
    expect(screen.getByText(/2× Casque/)).toBeTruthy();
  });

  it("chaque action ferme la fiche avant d'agir", async () => {
    /* Sinon le panneau de retour s'ouvrirait DERRIÈRE la fiche, et le
       commerçant croirait que son geste n'a rien fait. */
    const { user, onImprimer, onFermer } = poser();
    await user.click(screen.getByText(/Imprimer le reçu/i));
    expect(onFermer).toHaveBeenCalled();
    expect(onImprimer).toHaveBeenCalledWith(VENTE);
  });
});

describe("CE QU'ON NE PEUT PAS FAIRE EST ÉCRIT, PAS CACHÉ", () => {
  it("sans le droit de corriger, la fiche le dit", () => {
    /* La leçon de la semaine, apprise deux fois : l'information
       existait, elle était juste invisible. Un bouton absent laisse
       chercher ; une ligne grise répond tout de suite. */
    poser({ peutModifier: false });
    expect(screen.getByText(/Tes accès ne permettent pas de corriger/i)).toBeTruthy();
    expect(screen.getByText(/Tes accès ne permettent pas de supprimer/i)).toBeTruthy();
  });

  it("sans le droit de retour non plus", () => {
    poser({ peutRetourner: false });
    expect(screen.getByText(/ne permettent pas les retours/i)).toBeTruthy();
  });

  it("une action empêchée ne se déclenche pas quand on appuie dessus", async () => {
    const { user, onSupprimer } = poser({ peutModifier: false });
    await user.click(screen.getByText(/Supprimer cette ligne/i));
    expect(onSupprimer).not.toHaveBeenCalled();
  });

  it("une entrée déjà annulée explique son refus", () => {
    poser({
      operation: { ...ENTREE, details_facture: { ...ENTREE.details_facture, annule: true } },
    });
    expect(screen.getByText(/déjà été annulée/i)).toBeTruthy();
  });

  it("une entrée dont la marchandise est vendue dit combien il reste", () => {
    // Trois gardes protègent l'annulation ; celle-ci est la plus utile
    // à expliquer, parce qu'elle arrive vraiment.
    poser({ operation: ENTREE, produits: [{ id: "p1", nom: "Patin", stock: 3 }] });
    expect(screen.getByText(/il ne reste que 3 en stock sur les 10/i)).toBeTruthy();
  });
});

describe("une entrée de stock peut enfin s'annuler depuis le journal", () => {
  it("l'action est proposée, et nommée", () => {
    poser({ operation: ENTREE });
    expect(screen.getByText(/Annuler cette entrée/i)).toBeTruthy();
  });

  it("une vente ne propose pas d'annuler une entrée", () => {
    poser();
    expect(screen.queryByText(/Annuler cette entrée/i)).toBeNull();
  });
});

describe("LE GESTE QUI EFFACE EST EN DERNIER", () => {
  it("supprimer vient après corriger dans le code de la fiche", () => {
    const src = fs.readFileSync("src/components/FicheOperation.jsx", "utf8");
    expect(src.indexOf("Corriger cette vente"))
      .toBeLessThan(src.indexOf("Supprimer cette ligne"));
  });

  it("et l'annulation d'une entrée ne se recopie pas", () => {
    /* Le test qui compte le plus ici. Annuler une entrée touche au
       stock, au journal ET à l'argent. Une seconde version de cette
       opération dériverait, et celle qu'on oublie est celle qui laisse
       un stock faux. */
    const histo = fs.readFileSync("src/components/Historique.jsx", "utf8");
    const mouv = fs.readFileSync("src/components/MouvementsStock.jsx", "utf8");
    expect(histo).toMatch(/executerAnnulation/);
    expect(mouv).toMatch(/executerAnnulation/);
    /* Et aucun des deux ne refait le retrait du stock dans son coin.
       On vise le calcul PROPRE À L'ANNULATION (`- ctrl.qte`) : l'écran
       des entrées écrit légitimement le stock quand il en crée une, et
       une garde qui confondrait les deux se briserait pour rien. */
    const retrait = /\.update\(\{ stock: Math\.max\(0, \(produit\.stock/;
    expect(histo).not.toMatch(retrait);
    expect(mouv).not.toMatch(retrait);
    expect(fs.readFileSync("src/annulerEntree.js", "utf8")).toMatch(retrait);
  });
});

describe("la ligne du journal ouvre la fiche", () => {
  it("elle porte un repère unique, plus cinq icônes", () => {
    const histo = fs.readFileSync("src/components/Historique.jsx", "utf8");
    expect(histo).toMatch(/Ouvrir la fiche de cette opération/);
    // La grappe est partie : plus de bouton WhatsApp ni d'imprimante
    // directement sur la ligne.
    expect(histo).not.toMatch(/aria-label="Envoyer le reçu par WhatsApp"/);
    expect(histo).not.toMatch(/aria-label="Imprimer le reçu"/);
  });
});
