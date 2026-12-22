/* LES FACTURES FOURNISSEURS.

   Les pièges, tous constatés en écrivant le code :

   1. STOCKER L'ÉTAT À CÔTÉ DES MONTANTS. Un paiement enregistré, l'état
      oublié, et la facture reste « impayée » alors qu'elle est soldée. On
      déduit donc l'état des montants : une seule source de vérité.
   2. APPELER « EN RETARD » UNE FACTURE SANS ÉCHÉANCE, ou une facture déjà
      payée en retard. Ni l'une ni l'autre n'est un problème.
   3. REFUSER UN PAIEMENT PLUS GRAND QUE LE RESTE. Un acompte sur la
      commande suivante arrive au comptoir. */
import { describe, it, expect, vi, beforeEach } from "vitest";

const ecrits = [];
let erreur = null;

vi.mock("../supabase", () => {
  const b = {
    insert: (row) => { ecrits.push(row); return Promise.resolve({ error: erreur }); },
    update: (row) => { ecrits.push(row); return { eq: () => Promise.resolve({ error: erreur }) }; },
    select: () => b, eq: () => b,
  };
  return { supabase: { from: () => b } };
});

import {
  etatDe, LIBELLE_ETAT, enRetard, resteDe, resumeFactures,
  creerFacture, payerFacture, estIndisponible, estDoublon,
} from "../facturesFournisseurs";

const T = new Date("2026-12-22T10:00:00").getTime();
const jour = (n) => new Date(T + n * 86400000).toISOString().slice(0, 10);

beforeEach(() => { ecrits.length = 0; erreur = null; });

describe("L'état d'une facture", () => {
  it("SE DÉDUIT DES MONTANTS, il n'est pas stocké", () => {
    expect(etatDe({ total: 100000, paye: 0 })).toBe("impayee");
    expect(etatDe({ total: 100000, paye: 40000 })).toBe("partielle");
    expect(etatDe({ total: 100000, paye: 100000 })).toBe("payee");
  });

  it("payer plus que dû reste « payée », pas un état bizarre", () => {
    expect(etatDe({ total: 100000, paye: 150000 })).toBe("payee");
  });

  it("et chaque état a son mot en français", () => {
    Object.keys(LIBELLE_ETAT).forEach(k => expect(LIBELLE_ETAT[k]).toBeTruthy());
  });
});

describe("Le retard", () => {
  it("UNE FACTURE SANS ÉCHÉANCE N'EST JAMAIS EN RETARD", () => {
    /* Rien ne dit quand payer : l'appeler « en retard » ferait paniquer
       pour une facture qu'on règle en fin de mois comme d'habitude. */
    expect(enRetard({ total: 100000, paye: 0 }, T)).toBe(false);
  });

  it("UNE FACTURE PAYÉE N'EST PAS EN RETARD, même si l'échéance est passée", () => {
    expect(enRetard({ total: 100000, paye: 100000, echeance: jour(-30) }, T)).toBe(false);
  });

  it("une échéance dépassée et pas soldée, oui", () => {
    expect(enRetard({ total: 100000, paye: 20000, echeance: jour(-1) }, T)).toBe(true);
  });

  it("le jour même de l'échéance n'est pas en retard", () => {
    expect(enRetard({ total: 100000, paye: 0, echeance: jour(0) }, T)).toBe(false);
  });

  it("une date illisible ne déclenche pas d'alerte", () => {
    expect(enRetard({ total: 100000, paye: 0, echeance: "pas une date" }, T)).toBe(false);
  });
});

describe("Le résumé", () => {
  const FACTURES = [
    { id: "f1", fournisseur_nom: "APSONIC", total: 500000, paye: 200000, echeance: jour(-5) },
    { id: "f2", fournisseur_nom: "apsonic", total: 300000, paye: 0, echeance: jour(10) },
    { id: "f3", fournisseur_nom: "Sanili", total: 100000, paye: 100000, echeance: jour(-20) },
  ];

  it("dit ce qu'on doit en tout", () => {
    const r = resumeFactures(FACTURES, T);
    expect(r.du).toBe(600000);   // 300 000 + 300 000 + 0
    expect(r.nbImpayees).toBe(2);
  });

  it("ET CE QUI EST EN RETARD, à part", () => {
    const r = resumeFactures(FACTURES, T);
    expect(r.retard).toBe(300000);   // seule f1
    expect(r.nbRetard).toBe(1);
  });

  it("le même fournisseur écrit différemment ne fait qu'une ligne", () => {
    const r = resumeFactures(FACTURES, T);
    const aps = r.parFournisseur.find(x => x.nom.toLowerCase() === "apsonic");
    expect(aps.du).toBe(600000);
    expect(aps.factures).toBe(2);
  });

  it("un fournisseur soldé ne figure plus dans ce qu'on doit", () => {
    const r = resumeFactures(FACTURES, T);
    expect(r.parFournisseur.some(x => x.nom === "Sanili")).toBe(false);
  });

  it("le plus gros dû en premier", () => {
    const r = resumeFactures(FACTURES, T);
    expect(r.parFournisseur[0].du).toBeGreaterThanOrEqual(r.parFournisseur.at(-1).du);
  });

  it("aucune facture ne casse rien", () => {
    const r = resumeFactures([], T);
    expect(r.du).toBe(0);
    expect(r.parFournisseur).toEqual([]);
  });
});

describe("Créer une facture", () => {
  it("enregistre le reste à payer dès la création", async () => {
    await creerFacture({ boutiqueId: "b1", fournisseurNom: "APSONIC", numero: "FA-77",
      dateISO: jour(0), total: 500000, parQui: "Amadou" });
    expect(ecrits[0].total).toBe(500000);
    expect(ecrits[0].paye).toBe(0);
    expect(ecrits[0].reste_a_payer).toBe(500000);
  });

  it("UN NUMÉRO MANQUANT EST REFUSÉ AVANT LA BASE", async () => {
    const { error } = await creerFacture({ boutiqueId: "b1", fournisseurNom: "A", numero: "  ",
      dateISO: jour(0), total: 1000 });
    expect(error).toBeTruthy();
    expect(ecrits.length).toBe(0);
  });

  it("un fournisseur manquant aussi", async () => {
    const { error } = await creerFacture({ boutiqueId: "b1", fournisseurNom: "", numero: "FA-1",
      dateISO: jour(0), total: 1000 });
    expect(error).toBeTruthy();
    expect(ecrits.length).toBe(0);
  });

  it("un montant à zéro aussi", async () => {
    const { error } = await creerFacture({ boutiqueId: "b1", fournisseurNom: "A", numero: "FA-1",
      dateISO: jour(0), total: 0 });
    expect(error).toBeTruthy();
    expect(ecrits.length).toBe(0);
  });

  it("une échéance vide devient null, pas une chaîne vide", async () => {
    await creerFacture({ boutiqueId: "b1", fournisseurNom: "A", numero: "FA-1",
      dateISO: jour(0), total: 1000, echeance: "" });
    expect(ecrits[0].echeance).toBeNull();
  });
});

describe("Payer une facture", () => {
  const F = { id: "f1", total: 500000, paye: 200000 };

  it("cumule avec ce qui est déjà payé", async () => {
    const r = await payerFacture(F, 100000);
    expect(r.apres).toBe(300000);
    expect(r.reste).toBe(200000);
    expect(r.solde).toBe(false);
    expect(ecrits[0].paye).toBe(300000);
    expect(ecrits[0].reste_a_payer).toBe(200000);
  });

  it("PAYER PLUS QUE LE RESTE EST ACCEPTÉ : l'acompte existe", async () => {
    const r = await payerFacture(F, 999999);
    expect(r.solde).toBe(true);
    expect(r.reste).toBe(0);
    expect(ecrits[0].reste_a_payer).toBe(0);
  });

  it("un montant vide n'écrit rien", async () => {
    const { error } = await payerFacture(F, 0);
    expect(error).toBeTruthy();
    expect(ecrits.length).toBe(0);
  });
});

describe("Les erreurs reconnues", () => {
  it("base pas encore migrée", () => {
    expect(estIndisponible({ code: "42P01", message: "does not exist" })).toBe(true);
    expect(estIndisponible({ message: "network" })).toBe(false);
  });

  it("DEUX FOIS LE MÊME NUMÉRO chez le même fournisseur", () => {
    /* C'est la base qui refuse (index unique de la migration 65). Sans
       ça, un double paiement passe sans que personne ne le voie. */
    expect(estDoublon({ code: "23505", message: "duplicate key" })).toBe(true);
    expect(estDoublon({ message: "network" })).toBe(false);
  });
});

describe("Le reste dû", () => {
  it("ne descend jamais sous zéro", () => {
    expect(resteDe({ total: 1000, paye: 5000 })).toBe(0);
    expect(resteDe({})).toBe(0);
  });
});
