/* TOUS LES EMPLOYÉS D'UNE BOUTIQUE ONT SON ENTREPÔT — 31 décembre 2026.

   Décision d'Amadou : tout employé d'une boutique doit avoir accès à
   l'entrepôt rattaché, automatiquement. On le fait en créant une vraie
   ligne `membres` sur l'entrepôt (la sécurité de la base s'appuie
   dessus), jamais en suivant parent_id en douce — sinon l'employé
   verrait l'entrepôt et la base lui refuserait les données : l'écran
   vide de Duékoué. */
import { describe, it, expect } from "vitest";
import { entrepotsDe, lignesManquantes, ligneAcces, memeEmail } from "../entrepotsAcces";

const boutiques = [
  { id: "b1", type: "boutique" },
  { id: "e1", type: "entrepot", parent_id: "b1" },
  { id: "e2", type: "entrepot", parent_id: "b1" },
  { id: "b2", type: "boutique" },
  { id: "e3", type: "entrepot", parent_id: "b2" },
];

describe("LES ENTREPÔTS D'UNE BOUTIQUE", () => {
  it("ne rend que ceux rattachés à cette boutique", () => {
    expect(entrepotsDe("b1", boutiques).map((e) => e.id)).toEqual(["e1", "e2"]);
    expect(entrepotsDe("b2", boutiques).map((e) => e.id)).toEqual(["e3"]);
  });
  it("une boutique sans entrepôt en rend zéro", () => {
    expect(entrepotsDe("b9", boutiques)).toEqual([]);
    expect(entrepotsDe("b1", [])).toEqual([]);
  });
});

describe("LES LIGNES D'ACCÈS MANQUANTES", () => {
  const membresBoutique = [
    { email: "awa@x.com", nom: "Awa", role: "vendeur", telephone: "01" },
    { email: "ben@x.com", nom: "Ben", role: "gerant", permissions: { prix_achat_voir: false } },
  ];
  const entrepots = entrepotsDe("b1", boutiques); // e1, e2

  it("CHAQUE EMPLOYÉ × CHAQUE ENTREPÔT quand rien n'existe", () => {
    /* 2 employés × 2 entrepôts = 4 lignes à créer. C'est le sens même
       de « tous les employés ont tous les entrepôts ». */
    const rows = lignesManquantes({ membresBoutique, entrepots, membresEntrepots: [], proprietaireId: "p1" });
    expect(rows).toHaveLength(4);
    expect(new Set(rows.map((r) => r.boutique_id))).toEqual(new Set(["e1", "e2"]));
    expect(new Set(rows.map((r) => r.email))).toEqual(new Set(["awa@x.com", "ben@x.com"]));
  });

  it("IDEMPOTENT : ce qui existe déjà n'est pas recréé", () => {
    /* La fonction tourne à chaque ouverture de l'écran Équipe. Si elle
       recréait les lignes existantes, un employé accumulerait des
       doublons à chaque visite. */
    const dejaLa = [
      { boutique_id: "e1", email: "awa@x.com" },
      { boutique_id: "e2", email: "awa@x.com" },
      { boutique_id: "e1", email: "ben@x.com" },
    ];
    const rows = lignesManquantes({ membresBoutique, entrepots, membresEntrepots: dejaLa, proprietaireId: "p1" });
    // Il ne manque que Ben sur e2.
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ boutique_id: "e2", email: "ben@x.com" });
  });

  it("tout en place → aucune ligne, donc aucune écriture", () => {
    const dejaLa = [
      { boutique_id: "e1", email: "awa@x.com" }, { boutique_id: "e2", email: "awa@x.com" },
      { boutique_id: "e1", email: "ben@x.com" }, { boutique_id: "e2", email: "ben@x.com" },
    ];
    expect(lignesManquantes({ membresBoutique, entrepots, membresEntrepots: dejaLa, proprietaireId: "p1" })).toEqual([]);
  });

  it("l'employé garde son rôle et ses permissions de la boutique mère", () => {
    const rows = lignesManquantes({ membresBoutique, entrepots: entrepotsDe("b1", boutiques).slice(0, 1), membresEntrepots: [], proprietaireId: "p1" });
    const ben = rows.find((r) => r.email === "ben@x.com");
    expect(ben.role).toBe("gerant");
    expect(ben.permissions).toEqual({ prix_achat_voir: false });
    expect(ben.proprietaire_id).toBe("p1");
  });

  it("l'email se compare sans casse ni espaces — pas de doublon déguisé", () => {
    /* La clé de rattachement est l'email. « Awa@X.com » et « awa@x.com »
       sont la même personne : la base de la politique membres_claim. */
    const dejaLa = [{ boutique_id: "e1", email: "  AWA@X.com " }];
    const rows = lignesManquantes({ membresBoutique: [membresBoutique[0]], entrepots: entrepotsDe("b1", boutiques).slice(0, 1), membresEntrepots: dejaLa, proprietaireId: "p1" });
    expect(rows).toEqual([]);
    expect(memeEmail("Awa@X.com ", "awa@x.com")).toBe(true);
  });

  it("une fiche sans email est ignorée (elle ne peut relier aucun compte)", () => {
    const rows = lignesManquantes({
      membresBoutique: [{ nom: "Sans email", role: "vendeur" }],
      entrepots, membresEntrepots: [], proprietaireId: "p1",
    });
    expect(rows).toEqual([]);
  });

  it("sans entrepôt ou sans employé, rien à faire", () => {
    expect(lignesManquantes({ membresBoutique, entrepots: [], membresEntrepots: [], proprietaireId: "p1" })).toEqual([]);
    expect(lignesManquantes({ membresBoutique: [], entrepots, membresEntrepots: [], proprietaireId: "p1" })).toEqual([]);
    expect(lignesManquantes({})).toEqual([]);
  });
});

describe("LA LIGNE D'ACCÈS ELLE-MÊME", () => {
  it("pointe vers l'entrepôt, porte l'email en minuscules", () => {
    const r = ligneAcces({ email: " AWA@X.com ", nom: "Awa", role: "vendeur" }, "e1", "p1");
    expect(r).toMatchObject({ boutique_id: "e1", email: "awa@x.com", proprietaire_id: "p1", role: "vendeur" });
  });
  it("sans email ou sans entrepôt, pas de ligne", () => {
    expect(ligneAcces({ nom: "x" }, "e1", "p1")).toBe(null);
    expect(ligneAcces({ email: "a@x.com" }, "", "p1")).toBe(null);
  });
});
