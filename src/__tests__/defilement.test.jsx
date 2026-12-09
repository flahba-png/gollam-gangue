import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";

vi.mock("../supabase", () => ({ supabase: { from: () => ({ select: () => ({ eq: async () => ({ data: [], error: null }) }) }) } }));

import Historique from "../components/Historique";

// Données inventées.
const OPS = Array.from({ length: 80 }, (_, i) => ({
  id: `h${i}`, type: "vente", texte: `Vendu 1x PIÈCE ${i}`, montant: 1000,
  heure: "10:00", date_iso: "2026-12-08", details_facture: { lignes: [] },
}));

describe("Historique : profondeur chargée annoncée au commerçant", () => {
  it("dit que seuls les N derniers jours sont chargés, et propose le reste", async () => {
    const charger = vi.fn();
    const { container } = render(
      <Historique historique={OPS} produits={[]} boutiqueId="b1"
        onRefresh={() => {}} onImprimer={() => {}} onWhatsApp={() => {}} onRetour={() => {}}
        joursCharges={180} toutCharge={false} onToutCharger={charger} />
    );
    // Sans ce message, le commerçant croirait ses anciennes ventes perdues.
    expect(container.textContent).toContain("180 derniers jours");
    expect(container.textContent).toContain("toujours en sécurité");
    const bouton = [...container.querySelectorAll("button")]
      .find(b => b.textContent.includes("Charger tout l'historique"));
    expect(bouton).toBeTruthy();
    bouton.click();
    expect(charger).toHaveBeenCalled();
  });

  it("ne propose plus rien une fois que tout est chargé", () => {
    const { container } = render(
      <Historique historique={OPS} produits={[]} boutiqueId="b1"
        onRefresh={() => {}} onImprimer={() => {}} onWhatsApp={() => {}} onRetour={() => {}}
        joursCharges={180} toutCharge={true} onToutCharger={() => {}} />
    );
    expect(container.textContent).not.toContain("Charger tout l'historique");
  });
});

describe("Défilement : une seule zone qui défile, la page", () => {
  it("l'historique coule dans la page, sans boîte interne qui attrape le pouce", () => {
    const { container } = render(
      <Historique historique={OPS} produits={[]} boutiqueId="b1"
        onRefresh={() => {}} onImprimer={() => {}} onWhatsApp={() => {}} onRetour={() => {}} />
    );

    // Une boîte à hauteur fixe qui défile toute seule au milieu de l'écran
    // capture le geste : le commerçant croit faire défiler la page et ne
    // bouge que la boîte. C'est ce qui rendait le défilement « difficile »
    // sur les téléphones des commerçants pendant la campagne de décembre 2026.
    const pieges = [...container.querySelectorAll("*")].filter(e => {
      const o = e.style.overflowY || e.style.overflow;
      return (o === "auto" || o === "scroll") && (e.style.maxHeight || e.style.height);
    });
    expect(pieges.map(e => e.style.cssText)).toEqual([]);
  });

  it("affiche un paquet de lignes, pas les 80 d'un coup", () => {
    const { container } = render(
      <Historique historique={OPS} produits={[]} boutiqueId="b1"
        onRefresh={() => {}} onImprimer={() => {}} onWhatsApp={() => {}} onRetour={() => {}} />
    );
    // Sans boîte à hauteur fixe, six mois d'historique rendraient la page
    // lourde : on affiche par paquets, avec un bouton pour la suite.
    expect(container.textContent).toContain("Afficher 50 de plus");
    expect(container.textContent).toContain("30 restantes");
  });
});

describe("Les écrans principaux ne piègent pas le doigt", () => {
  // Garde-fou sur le source : ces deux écrans sont ceux que le commerçant
  // regarde toute la journée. Une liste à hauteur fixe qui défile toute seule
  // n'y a pas sa place. Les menus, modales et listes déroulantes, eux, ont le
  // droit — ils sont posés PAR-DESSUS la page, pas au milieu.
  it.each(["Dashboard", "Historique"])("%s n'a pas de liste à défilement interne", (nom) => {
    const src = fs.readFileSync(path.resolve(`src/components/${nom}.jsx`), "utf8");
    const lignes = src.split("\n")
      .filter(l => /overflowY:\s*"(auto|scroll)"/.test(l) && /maxHeight/.test(l));
    expect(lignes).toEqual([]);
  });
});
