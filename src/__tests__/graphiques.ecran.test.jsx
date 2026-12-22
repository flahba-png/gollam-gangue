/* L'ÉCRAN DES GRAPHIQUES.

   Les calculs sont prouvés ailleurs (graphiques.test.js). Ici on vérifie
   ce qui ne se voit qu'à l'écran, et qui a vraiment failli passer :

     - LES COULEURS DES PARTS. Le thème est monochrome exprès (`blue`,
       `purple` et `green` sont la même couleur). Un anneau tracé avec ces
       noms-là affiche des parts identiques — bug constaté le 22 déc. 2026
       avant livraison. La palette des données est désormais à part.
     - LE FILTRE DE PÉRIODE commande bien tout le reste.
     - LA VALEUR DU STOCK suit la permission des prix d'achat. */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { C } from "../theme";
import Graphiques from "../components/Graphiques";

const maintenant = Date.now();
const ilYA = (jours, heure = 10) => {
  const d = new Date(maintenant - jours * 86400000);
  d.setHours(heure, 0, 0, 0);
  return d.toISOString();
};

const HISTORIQUE = [
  { id: "v1", type: "vente", montant: 80000, created_at: ilYA(0, 11), mode_paiement: "especes",
    details_facture: { lignes: [{ nom: "Moteur", qte: 1, pu: 80000, total: 80000 }] } },
  { id: "v2", type: "vente", montant: 5000, created_at: ilYA(3, 15), mode_paiement: "orange",
    details_facture: { lignes: [{ nom: "Vis", qte: 100, pu: 50, total: 5000 }] } },
  { id: "v3", type: "vente", montant: 1200000, created_at: ilYA(200, 9), mode_paiement: "wave",
    details_facture: { lignes: [{ nom: "Camion", qte: 1, pu: 1200000, total: 1200000 }] } },
];

const PRODUITS = [
  { id: "p1", nom: "Moteur", categorie: "Moteur", stock: 2, prix_vente: 80000 },
  { id: "p2", nom: "Vis", categorie: "Visserie", stock: 300, prix_vente: 50 },
];

describe("Les couleurs des parts", () => {
  it("LA PALETTE DES DONNÉES EXISTE ET N'EST PAS MONOCHROME", () => {
    /* Le piège d'origine : C.blue === C.green === C.purple. Si quelqu'un
       remet ces noms-là dans l'anneau, les parts redeviennent identiques. */
    expect(Array.isArray(C.serie)).toBe(true);
    expect(C.serie.length).toBeGreaterThanOrEqual(5);
    expect(new Set(C.serie).size).toBe(C.serie.length);
  });

  it("et les arcs de l'anneau portent des couleurs différentes", () => {
    const { container } = render(
      <Graphiques historique={HISTORIQUE} produits={PRODUITS} voirPrixAchat />);
    /* On vise l'anneau par son rôle, pas `querySelector("svg")` : les
       icônes de l'écran SONT des <svg>, et certaines contiennent des
       <circle>. Première version du test, elle lisait une icône et
       « prouvait » n'importe quoi. */
    const anneau = container.querySelector('svg[aria-label^="Répartition"]');
    expect(anneau).toBeTruthy();
    const traits = [...anneau.querySelectorAll("circle")].map(c => c.getAttribute("stroke"));
    expect(traits.length).toBeGreaterThan(1);
    expect(new Set(traits).size).toBe(traits.length);
  });
});

describe("Le filtre de période", () => {
  it("part sur 30 jours : la vente d'il y a 200 jours n'est pas comptée", () => {
    render(<Graphiques historique={HISTORIQUE} produits={PRODUITS} voirPrixAchat />);
    expect(screen.getAllByText(/30 DERNIERS JOURS/i).length).toBeGreaterThan(0);
    expect(screen.queryByText(/1[\s ]?285[\s ]?000/)).toBeNull();
  });

  it("ET IL COMMANDE TOUT : passer à l'année fait entrer l'ancienne vente", () => {
    render(<Graphiques historique={HISTORIQUE} produits={PRODUITS} voirPrixAchat />);
    fireEvent.click(screen.getByText("12 derniers mois"));
    expect(screen.getByText(/Camion/)).toBeTruthy();
  });

  it("et « aujourd'hui » ne garde que la vente du jour", () => {
    render(<Graphiques historique={HISTORIQUE} produits={PRODUITS} voirPrixAchat />);
    fireEvent.click(screen.getByText("Aujourd'hui"));
    expect(screen.getAllByText(/Moteur/).length).toBeGreaterThan(0);
    /* Exactement « Vis », pas /Vis/ : la catégorie « Visserie » de l'anneau
       du stock contient ces trois lettres et faisait passer le test pour
       une mauvaise raison. */
    expect(screen.queryByText("Vis")).toBeNull();
  });
});

describe("Le palmarès", () => {
  it("PAR ARGENT ET PAR QUANTITÉ NE DONNENT PAS LE MÊME PREMIER", () => {
    render(<Graphiques historique={HISTORIQUE} produits={PRODUITS} voirPrixAchat />);

    /* On lit les RANGS écrits à l'écran (« 1. », « 2. ») plutôt que de
       remonter le DOM à coups de parentElement : un changement de mise en
       page casserait le test sans que rien soit cassé. */
    const rangDe = (nom) => {
      const ligne = screen.getAllByText(nom)
        .map(n => n.closest("span"))
        .find(n => n && /^\d+\./.test(n.textContent.trim()));
      return ligne ? parseInt(ligne.textContent.trim()) : null;
    };

    // Par défaut : l'argent → le moteur devant les vis.
    expect(rangDe("Moteur")).toBeLessThan(rangDe("Vis"));

    fireEvent.click(screen.getByText("Quantité"));
    expect(rangDe("Vis")).toBeLessThan(rangDe("Moteur"));
  });
});

describe("Ce que l'écran dit en toutes lettres", () => {
  it("L'HEURE DE POINTE EST ÉCRITE, pas seulement dessinée", () => {
    render(<Graphiques historique={HISTORIQUE} produits={PRODUITS} voirPrixAchat />);
    expect(screen.getByText(/Le plus gros passe à/)).toBeTruthy();
  });

  it("une période sans rien le dit, au lieu d'un graphique vide", () => {
    render(<Graphiques historique={[]} produits={[]} voirPrixAchat />);
    expect(screen.getAllByText(/Rien sur cette période/).length).toBeGreaterThan(0);
  });
});

describe("La permission", () => {
  it("LA VALEUR DU STOCK EST CACHÉE SANS LA PERMISSION", () => {
    render(<Graphiques historique={HISTORIQUE} produits={PRODUITS} voirPrixAchat={false} />);
    expect(screen.queryByText(/OÙ EST L'ARGENT DANS LE MAGASIN/i)).toBeNull();
  });

  it("et visible avec", () => {
    render(<Graphiques historique={HISTORIQUE} produits={PRODUITS} voirPrixAchat />);
    expect(screen.getByText(/OÙ EST L'ARGENT DANS LE MAGASIN/i)).toBeTruthy();
  });
});

/* ========================================================================
   LES BOUTONS D'IMPRESSION
   ======================================================================== */
describe("Les rapports imprimables", () => {
  it("LE FINANCIER EST CACHÉ SANS LA PERMISSION, le commercial non", () => {
    /* Le commercial ne contient aucune marge : tout le monde peut
       l'imprimer. Le financier montre les marges et les dettes. */
    render(<Graphiques historique={HISTORIQUE} produits={PRODUITS} voirPrixAchat={false} />);
    expect(screen.getByText("Rapport commercial")).toBeTruthy();
    expect(screen.queryByText("Rapport financier")).toBeNull();
  });

  it("les deux sont là pour le patron", () => {
    render(<Graphiques historique={HISTORIQUE} produits={PRODUITS} voirPrixAchat />);
    expect(screen.getByText("Rapport commercial")).toBeTruthy();
    expect(screen.getByText("Rapport financier")).toBeTruthy();
  });

  it("ET LE BOUTON SUIT LA PÉRIODE AFFICHÉE", () => {
    /* Imprimer autre chose que ce qu'on vient de lire à l'écran serait
       le pire des deux mondes : on croirait vérifier, on se tromperait. */
    render(<Graphiques historique={HISTORIQUE} produits={PRODUITS} voirPrixAchat />);
    expect(screen.getByText(/IMPRIMER — 30 DERNIERS JOURS/i)).toBeTruthy();
    fireEvent.click(screen.getByText("Aujourd'hui"));
    expect(screen.getByText(/IMPRIMER — AUJOURD'HUI/i)).toBeTruthy();
  });

  it("une fenêtre bloquée le dit au lieu de ne rien faire", () => {
    const statut = vi.fn();
    const avant = window.open;
    window.open = () => null;   // le navigateur refuse la fenêtre
    try {
      render(<Graphiques historique={HISTORIQUE} produits={PRODUITS} voirPrixAchat onStatut={statut} />);
      fireEvent.click(screen.getByText("Rapport commercial"));
      expect(statut).toHaveBeenCalledWith(expect.stringMatching(/fenêtres/i));
    } finally {
      window.open = avant;
    }
  });
});
