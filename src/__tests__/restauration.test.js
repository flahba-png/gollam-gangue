import { describe, it, expect } from "vitest";
import fs from "node:fs";
import {
  preparerInsertions, resumeRestauration, signature, norm,
  TABLES_RESTAURATION, CONFIG,
} from "../restauration";

/* REMETTRE EN PLACE UNE SAUVEGARDE.

   Depuis le 11 déc. 2026 la sauvegarde emporte quatorze tables. La
   restauration n'en savait remettre que quatre : produits, historique,
   crédits, documents. Les clients, les fournisseurs, les dettes, les
   commandes étaient DANS le fichier mais ne revenaient pas.

   Une sauvegarde qu'on ne sait pas remettre n'est qu'une demi-sauvegarde :
   le jour du sinistre, il faudrait tout ressaisir à la main depuis un
   fichier JSON. */

const MAP = { vieuxB1: "b1" };
const base = (data, extra = {}) => preparerInsertions({ data, mapBoutiques: MAP, ...extra });

describe("ce qui revient enfin", () => {
  it("les clients du commerçant sont restaurés", () => {
    const { aImporter } = base({ clients: [{ id: "x", boutique_id: "vieuxB1", nom: "Awa", phone: "07" }] });
    expect(aImporter.clients).toHaveLength(1);
    expect(aImporter.clients[0]).toMatchObject({ nom: "Awa", phone: "07", boutique_id: "b1" });
  });

  it("l'ancien identifiant est jeté : la base en attribue un neuf", () => {
    const { aImporter } = base({ clients: [{ id: "ancien", boutique_id: "vieuxB1", nom: "Awa" }] });
    expect(aImporter.clients[0]).not.toHaveProperty("id");
    expect(aImporter.clients[0]).not.toHaveProperty("created_at");
  });

  it("les dix tables ajoutées sont toutes prises en charge", () => {
    for (const t of ["clients", "fournisseurs", "notes_client", "dettes_fournisseurs",
                     "commandes", "bons_commande", "promotions", "fidelite_rachats",
                     "clotures", "plafonds"]) {
      expect(CONFIG[t], `la table ${t} n'est pas restaurée`).toBeTruthy();
    }
  });

  it("les quatre tables d'origine n'ont pas été perdues en route", () => {
    for (const t of ["produits", "historique", "credits", "documents"]) {
      expect(CONFIG[t]).toBeTruthy();
    }
  });

  it("une ligne d'une boutique absente du fichier est ignorée", () => {
    // Sans cela, elle atterrirait chez quelqu'un d'autre.
    const { aImporter } = base({ clients: [{ boutique_id: "boutique-inconnue", nom: "Awa" }] });
    expect(aImporter.clients).toBeUndefined();
  });
});

describe("restaurer deux fois ne crée pas de doublon", () => {
  // Un commerçant qui doute clique deux fois.
  it("une ligne déjà en base est ignorée", () => {
    const { aImporter, ignorees } = base(
      { clients: [{ boutique_id: "vieuxB1", nom: "Awa" }] },
      { existants: { clients: [{ boutique_id: "b1", nom: "Awa" }] } },
    );
    expect(aImporter.clients).toBeUndefined();
    expect(ignorees.clients).toBe(1);
  });

  it("la comparaison ignore la casse et les espaces", () => {
    const { aImporter } = base(
      { clients: [{ boutique_id: "vieuxB1", nom: "  AWA " }] },
      { existants: { clients: [{ boutique_id: "b1", nom: "awa" }] } },
    );
    expect(aImporter.clients).toBeUndefined();
  });

  it("un doublon À L'INTÉRIEUR du fichier est aussi écarté", () => {
    const { aImporter } = base({
      clients: [{ boutique_id: "vieuxB1", nom: "Awa" }, { boutique_id: "vieuxB1", nom: "Awa" }],
    });
    expect(aImporter.clients).toHaveLength(1);
  });

  it("deux boutiques peuvent avoir un client du même nom", () => {
    // L'empreinte inclut la boutique : sinon le second serait avalé.
    const { aImporter } = preparerInsertions({
      data: { clients: [{ boutique_id: "v1", nom: "Awa" }, { boutique_id: "v2", nom: "Awa" }] },
      mapBoutiques: { v1: "b1", v2: "b2" },
    });
    expect(aImporter.clients).toHaveLength(2);
  });

  it("un montant 0 ne se confond pas avec une absence de montant", () => {
    expect(signature("historique", { montant: 0 }, "b1"))
      .not.toBe(signature("historique", { montant: null }, "b1"));
  });
});

describe("le lien vers le fournisseur est recâblé", () => {
  /* Trois tables pointent vers un fournisseur par son identifiant.
     Celui-ci change à la restauration : sans recâblage, la ligne pointe
     dans le vide — ou pire, vers le fournisseur de quelqu'un d'autre. */

  const CMD = { boutique_id: "vieuxB1", fournisseur_id: "ancien-f", fournisseur_nom: "Ets Koné", total: 5000, date: "01/12/2026" };

  it("il retrouve le bon fournisseur par son nom", () => {
    const { aImporter } = base({ commandes: [CMD] },
      { mapParents: { fournisseurs: { "b1|ets koné": "nouveau-f" } } });
    expect(aImporter.commandes[0].fournisseur_id).toBe("nouveau-f");
  });

  it("fournisseur introuvable : on met null, on n'invente pas", () => {
    // Le nom reste écrit dans la ligne : rien n'est perdu pour qui la lit.
    const { aImporter } = base({ commandes: [CMD] }, { mapParents: { fournisseurs: {} } });
    expect(aImporter.commandes[0].fournisseur_id).toBeNull();
    expect(aImporter.commandes[0].fournisseur_nom).toBe("Ets Koné");
  });

  it("on ne pointe jamais vers le fournisseur d'une autre boutique", () => {
    const { aImporter } = base({ commandes: [CMD] },
      { mapParents: { fournisseurs: { "b2|ets koné": "f-d-un-autre" } } });
    expect(aImporter.commandes[0].fournisseur_id).toBeNull();
  });

  it("les trois tables concernées sont bien déclarées", () => {
    for (const t of ["dettes_fournisseurs", "commandes", "bons_commande"]) {
      expect(CONFIG[t].recabler, `${t} ne recâble pas son fournisseur`).toEqual({ fournisseur_id: "fournisseurs" });
    }
  });
});

describe("l'ordre d'insertion", () => {
  it("les parents passent avant ceux qui les référencent", () => {
    const rang = (t) => TABLES_RESTAURATION.findIndex(c => c.table === t);
    for (const enfant of ["dettes_fournisseurs", "commandes", "bons_commande"]) {
      expect(rang("fournisseurs"), `${enfant} est inséré avant ses fournisseurs`)
        .toBeLessThan(rang(enfant));
    }
  });
});

describe("ce qu'on dit au commerçant", () => {
  it("le détail table par table, pour qu'il puisse vérifier", () => {
    const msg = resumeRestauration({ aImporter: { clients: [1, 2], produits: [1] }, ignorees: {} });
    expect(msg).toContain("3 élément");
    expect(msg).toContain("clients 2");
    expect(msg).toContain("produits 1");
  });

  it("« déjà en base » n'est pas un échec, et ne doit pas inquiéter", () => {
    const msg = resumeRestauration({ aImporter: {}, ignorees: { clients: 4 } });
    expect(msg).toContain("✅");
    expect(msg).toContain("déjà en base");
  });

  it("un fichier vide le dit clairement", () => {
    expect(resumeRestauration({ aImporter: {}, ignorees: {} })).toContain("⚠️");
  });
});

describe("le branchement", () => {
  const src = fs.readFileSync("src/App.jsx", "utf8");

  it("App.jsx importe bien ce module", () => {
    /* Le remplacement d'import avait échoué en silence : la construction
       passait, et le code aurait planté chez le commerçant au premier
       clic. C'est le lint qui l'a vu. */
    expect(src).toMatch(/import \{[^}]*preparerInsertions[^}]*\} from "\.\/restauration"/);
  });

  it("l'ancien code en dur a bien disparu", () => {
    expect(src).not.toContain("sigP");
    expect(src).not.toContain("aImporter.documents.push");
  });

  it("les fournisseurs sont posés avant le reste", () => {
    expect(src).toMatch(/from\("fournisseurs"\)\.insert/);
  });
});
