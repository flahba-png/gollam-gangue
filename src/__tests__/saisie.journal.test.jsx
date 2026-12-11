import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import fs from "node:fs";
import SaisieForm from "../components/SaisieForm";
import { todayISO } from "../theme";

/* Demandé par le patron le 10 déc. 2026 : « en bas du bouton enregistrer
   une vente, on ne peut pas afficher les historiques journalières des
   ventes enregistrées. Ainsi de suite pour là où on enregistre un stock. »

   Après avoir enregistré, il ne voyait rien. Il fallait quitter l'écran
   pour vérifier qu'une vente était passée — donc on ressaisit par doute,
   ou on ne vérifie pas du tout. */

const J = todayISO();
const HIER = "2026-12-09";

const ligne = (id, type, texte, montant, heure, date = J, extra = {}) =>
  ({ id, type, texte, montant, heure, date_iso: date, ...extra });

const JOURNAL = [
  ligne(1, "vente",   "2 × Ciment",      14000, "08:12:00"),
  ligne(2, "vente",   "1 × Tôle",         9500, "09:40:00"),
  ligne(3, "vente",   "5 × Brouette",    62500, "11:22:00"),
  ligne(4, "ajout",   "Réception Ciment", 240000, "09:00:00"),
  ligne(5, "depense", "Transport",        5000, "16:00:00"),
  ligne(6, "vente",   "Vente d'hier",    99999, "10:00:00", HIER),
];

const poser = (journal = JOURNAL, props = {}) =>
  render(<SaisieForm produits={[]} journal={journal} onSubmit={vi.fn()} chargement={false} {...props} />);

const sansEspaceFine = (s) => s.replace(/\u202f|\u00a0/g, " ");

describe("la liste du jour sous le bouton", () => {
  it("montre les ventes déjà enregistrées aujourd'hui", () => {
    poser();
    expect(screen.getByText(/MES VENTES DU JOUR/)).toBeInTheDocument();
    expect(screen.getByText("2 × Ciment")).toBeInTheDocument();
    expect(screen.getByText("5 × Brouette")).toBeInTheDocument();
  });

  it("compte les lignes et additionne le total", () => {
    poser();
    expect(screen.getByText(/MES VENTES DU JOUR · 3/)).toBeInTheDocument();
    // 14 000 + 9 500 + 62 500
    const totaux = screen.getAllByText(t => sansEspaceFine(t) === "86 000 F");
    expect(totaux.length).toBeGreaterThan(0);
  });

  it("la plus récente est en haut", () => {
    poser();
    const heures = screen.getAllByText(/^\d\d:\d\d$/).map(e => e.textContent);
    expect(heures).toEqual(["11:22", "09:40", "08:12"]);
  });

  it("n'affiche pas les opérations d'un autre jour", () => {
    poser();
    expect(screen.queryByText("Vente d'hier")).not.toBeInTheDocument();
  });

  it("ne mélange pas les ventes avec le stock ni les dépenses", () => {
    poser();
    expect(screen.queryByText("Réception Ciment")).not.toBeInTheDocument();
    expect(screen.queryByText("Transport")).not.toBeInTheDocument();
  });

  it("rien enregistré ce jour-là → aucun bloc, pas de cadre vide", () => {
    poser([]);
    expect(screen.queryByText(/DU JOUR/)).not.toBeInTheDocument();
  });
});

describe("l'onglet ouvert commande la liste", () => {
  it("Stock montre les entrées de stock", () => {
    poser();
    fireEvent.click(screen.getByRole("button", { name: /Stock/i }));
    expect(screen.getByText(/MES ENTRÉES DE STOCK DU JOUR/)).toBeInTheDocument();
    expect(screen.getByText("Réception Ciment")).toBeInTheDocument();
    expect(screen.queryByText("2 × Ciment")).not.toBeInTheDocument();
  });

  it("Dépense montre les dépenses", () => {
    poser();
    fireEvent.click(screen.getByRole("button", { name: /Dépense/i }));
    expect(screen.getByText(/MES DÉPENSES DU JOUR/)).toBeInTheDocument();
    expect(screen.getByText("Transport")).toBeInTheDocument();
  });

  it("Crédit montre les ventes — un crédit s'enregistre comme une vente", () => {
    poser();
    fireEvent.click(screen.getByRole("button", { name: /Crédit/i }));
    expect(screen.getByText(/MES VENTES DU JOUR/)).toBeInTheDocument();
  });
});

describe("quand la journée est chargée", () => {
  const beaucoup = Array.from({ length: 12 }, (_, i) =>
    ligne(100 + i, "vente", `Article ${i}`, 1000, `0${i % 10}:00:00`));

  it("on n'en montre que 5, avec le compte des autres", () => {
    poser(beaucoup);
    expect(screen.getByText("Voir les 7 autres")).toBeInTheDocument();
    expect(screen.getByText(/MES VENTES DU JOUR · 12/)).toBeInTheDocument();
  });

  it("le total porte sur TOUTE la journée, pas sur les 5 visibles", () => {
    poser(beaucoup);
    const totaux = screen.getAllByText(t => sansEspaceFine(t) === "12 000 F");
    expect(totaux.length).toBeGreaterThan(0);
  });

  it("on peut déplier puis replier", () => {
    poser(beaucoup);
    fireEvent.click(screen.getByText("Voir les 7 autres"));
    expect(screen.getByText("Article 11")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Réduire"));
    expect(screen.queryByText("Article 11")).not.toBeInTheDocument();
  });
});

describe("chacun ne voit que ce qu'il a enregistré", () => {
  /* Correction demandée par le patron : sous le bouton, le vendeur veut
     retrouver SA saisie, pas la journée de ses collègues. Pour voir qui a
     fait quoi, l'accueil affiche déjà l'auteur et la Clôture filtre par
     vendeur. */

  const partage = [
    ligne(1, "vente", "2 × Ciment", 14000, "08:12:00", J, { vendeur_nom: "Awa", details_facture: { client: "Koné Moussa" } }),
    ligne(2, "vente", "1 × Tôle",    9500, "09:40:00", J, { vendeur_nom: "Ibrahim" }),
    ligne(3, "vente", "1 × Seau",    1500, "10:00:00", J, { vendeur_nom: "Awa", details_facture: { client: "Client Comptoir" } }),
    ligne(4, "vente", "Vieille vente", 2000, "07:00:00", J, {}),
  ];

  it("Awa ne voit que ses propres ventes", () => {
    poser(partage, { moi: "Awa" });
    expect(screen.getByText("2 × Ciment")).toBeInTheDocument();
    expect(screen.getByText("1 × Seau")).toBeInTheDocument();
    expect(screen.queryByText("1 × Tôle")).not.toBeInTheDocument();
  });

  it("le compte et le total ne portent que sur les siennes", () => {
    poser(partage, { moi: "Awa" });
    expect(screen.getByText(/MES VENTES DU JOUR · 2/)).toBeInTheDocument();
    const totaux = screen.getAllByText(t => sansEspaceFine(t) === "15 500 F");
    expect(totaux.length).toBeGreaterThan(0);
  });

  it("Ibrahim voit les siennes, et pas celles d'Awa", () => {
    poser(partage, { moi: "Ibrahim" });
    expect(screen.getByText("1 × Tôle")).toBeInTheDocument();
    expect(screen.queryByText("2 × Ciment")).not.toBeInTheDocument();
  });

  it("le patron récupère les vieilles lignes sans auteur", () => {
    // Convention employée partout ailleurs dans l'app : pas d'auteur = Patron.
    poser(partage, { moi: "Patron" });
    expect(screen.getByText("Vieille vente")).toBeInTheDocument();
    expect(screen.queryByText("2 × Ciment")).not.toBeInTheDocument();
  });

  it("le nom du vendeur n'est plus répété sur chaque ligne", () => {
    // Toutes les lignes sont les miennes : l'écrire serait du bruit.
    poser(partage, { moi: "Awa" });
    expect(screen.queryByText("Awa")).not.toBeInTheDocument();
  });

  it("le client, lui, reste affiché — il change à chaque vente", () => {
    poser(partage, { moi: "Awa" });
    expect(screen.getByText("Koné Moussa")).toBeInTheDocument();
  });

  it("un passant au comptoir n'encombre pas la ligne", () => {
    poser(partage, { moi: "Awa" });
    expect(screen.queryByText(/Client Comptoir/)).not.toBeInTheDocument();
  });
});

describe("le branchement dans l'application", () => {
  /* Les tests ci-dessus passent « moi » à la main. Sans cette vérification,
     on pouvait retirer le branchement dans App.jsx — chaque vendeur
     revoyait alors la journée de tous — sans qu'un seul test tombe. */
  it("App.jsx transmet bien l'utilisateur et l'historique au formulaire", () => {
    const src = fs.readFileSync("src/App.jsx", "utf8");
    const i = src.indexOf("<SaisieForm ");
    expect(i, "le formulaire de saisie a disparu ?").toBeGreaterThan(-1);
    const appel = src.slice(i, src.indexOf("/>", i));
    expect(appel, "sans moi={...}, chacun revoit les ventes des autres").toContain("moi={monNom}");
    expect(appel, "sans journal, la liste du jour est vide").toContain("journal={historique}");
  });
});

describe("robustesse", () => {
  it("sans journal du tout, le formulaire s'affiche quand même", () => {
    render(<SaisieForm produits={[]} onSubmit={vi.fn()} chargement={false} />);
    expect(screen.getByRole("button", { name: /Enregistrer la vente/i })).toBeInTheDocument();
  });
});
