import { describe, it, expect } from "vitest";
import { preparerInsertions, TABLES_RESTAURATION, signature } from "../restauration";
import { TABLES_SAUVEGARDE } from "../sauvegarde";

const MAP = { "b-vieux": "b-neuf" };
const preparer = (data, existants = {}) =>
  preparerInsertions({ data, mapBoutiques: MAP, existants });

describe("La sauvegarde et la restauration couvrent les mêmes tables", () => {
  it("aucune table sauvegardée n'est oubliée à la restauration", () => {
    // Le piège qu'on surveille : ajouter une table à l'export et croire
    // qu'elle revient. Un fichier qui contient une table que la
    // restauration ignore donne une fausse impression de protection.
    const restaurees = TABLES_RESTAURATION.map(c => c.table);
    const oubliees = TABLES_SAUVEGARDE.filter(t => !restaurees.includes(t));
    expect(oubliees).toEqual([]);
  });

  it("aucune table restaurée n'est absente de l'export", () => {
    const oubliees = TABLES_RESTAURATION.map(c => c.table).filter(t => !TABLES_SAUVEGARDE.includes(t));
    expect(oubliees).toEqual([]);
  });

  it("l'équipe et les deux journaux sont bien dedans", () => {
    ["membres", "journal_audit", "logs_modifications"].forEach(t => {
      expect(TABLES_SAUVEGARDE).toContain(t);
      expect(TABLES_RESTAURATION.map(c => c.table)).toContain(t);
    });
  });
});

describe("L'équipe revient, mais détachée des anciens comptes", () => {
  const EQUIPE = [
    { id: 9, boutique_id: "b-vieux", email: "vendeur@ex.ci", nom: "Awa",
      user_id: "ancien-compte-qui-n-existe-plus", voir_benefice: false, peut_modifier: true },
  ];

  it("réintègre l'employé avec ses permissions", () => {
    const { aImporter } = preparer({ membres: EQUIPE });
    expect(aImporter.membres).toHaveLength(1);
    const m = aImporter.membres[0];
    expect(m.email).toBe("vendeur@ex.ci");
    expect(m.voir_benefice).toBe(false);
    expect(m.peut_modifier).toBe(true);
    expect(m.boutique_id).toBe("b-neuf");
  });

  it("vide le user_id : c'est le mécanisme, pas une précaution", () => {
    // Un `user_id` d'une autre base ne désigne personne. Vidé, la ligne
    // redevient une invitation que l'employé réclame à sa connexion.
    // Laissé en place, l'employé ne pourrait jamais rejoindre la boutique.
    const { aImporter } = preparer({ membres: EQUIPE });
    expect(aImporter.membres[0].user_id).toBeNull();
  });

  it("ne recrée pas un employé déjà présent", () => {
    const { aImporter, ignorees } = preparer(
      { membres: EQUIPE },
      { membres: [{ boutique_id: "b-neuf", email: "vendeur@ex.ci" }] }
    );
    expect(aImporter.membres).toBeUndefined();
    expect(ignorees.membres).toBe(1);
  });

  it("reconnaît le même email écrit avec une majuscule", () => {
    const { ignorees } = preparer(
      { membres: [{ ...EQUIPE[0], email: "Vendeur@EX.ci" }] },
      { membres: [{ boutique_id: "b-neuf", email: "vendeur@ex.ci" }] }
    );
    expect(ignorees.membres).toBe(1);
  });
});

describe("Les journaux d'audit gardent leur date", () => {
  const TRACE = [
    { id: 1, boutique_id: "b-vieux", created_at: "2026-09-12T10:04:00.000Z",
      action: "retour", user_nom: "Awa", details: { resume: "1x BOUGIE" } },
  ];

  it("une trace de septembre ne revient pas datée d'aujourd'hui", () => {
    // Une trace qui ment sur sa date n'est plus une trace.
    const { aImporter } = preparer({ journal_audit: TRACE });
    expect(aImporter.journal_audit[0].created_at).toBe("2026-09-12T10:04:00.000Z");
  });

  it("une deuxième restauration ne duplique pas la trace", () => {
    // Possible seulement parce que la date est conservée : c'est elle qui
    // distingue deux actions identiques faites à deux moments.
    const { aImporter, ignorees } = preparer(
      { journal_audit: TRACE },
      { journal_audit: [{ boutique_id: "b-neuf", created_at: "2026-09-12T10:04:00.000Z", action: "retour", user_nom: "Awa" }] }
    );
    expect(aImporter.journal_audit).toBeUndefined();
    expect(ignorees.journal_audit).toBe(1);
  });

  it("deux retours du même employé à deux moments restent deux traces", () => {
    const { aImporter } = preparer({ journal_audit: [
      TRACE[0],
      { ...TRACE[0], id: 2, created_at: "2026-09-12T16:40:00.000Z" },
    ] });
    expect(aImporter.journal_audit).toHaveLength(2);
  });

  it("le log de modification garde sa date et sa cible", () => {
    const { aImporter } = preparer({ logs_modifications: [
      { id: 3, boutique_id: "b-vieux", created_at: "2026-10-01T08:00:00.000Z",
        table_cible: "historique", cible_id: "42", action: "suppression",
        ancienne_valeur: { montant: 15000 }, user_nom: "Awa" },
    ] });
    const l = aImporter.logs_modifications[0];
    expect(l.created_at).toBe("2026-10-01T08:00:00.000Z");
    expect(l.cible_id).toBe("42");
    expect(l.ancienne_valeur).toEqual({ montant: 15000 });
  });

  it("l'identifiant d'origine n'est jamais réutilisé", () => {
    const { aImporter } = preparer({ journal_audit: TRACE, membres: [{ id: 9, boutique_id: "b-vieux", email: "a@b.ci" }] });
    expect(aImporter.journal_audit[0].id).toBeUndefined();
    expect(aImporter.membres[0].id).toBeUndefined();
  });

  it("les autres tables, elles, ne gardent pas leur date de création", () => {
    // Pour un produit ou une vente, la date utile est dans ses propres
    // colonnes ; `created_at` n'est qu'un horodatage technique.
    const { aImporter } = preparer({ produits: [{ id: 1, boutique_id: "b-vieux", nom: "BOUGIE", created_at: "2026-01-01T00:00:00.000Z" }] });
    expect(aImporter.produits[0].created_at).toBeUndefined();
  });

  it("l'empreinte d'une trace dépend bien de la boutique", () => {
    expect(signature("journal_audit", TRACE[0], "b-neuf"))
      .not.toBe(signature("journal_audit", TRACE[0], "autre-boutique"));
  });
});
