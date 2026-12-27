// -*- coding: utf-8 -*-
import { describe, it, expect } from "vitest";
import { cleLigne, deltaStock, recalculer, verifierModif, resumeModif } from "../modifVente";

const L = (nom, qte, pu, produitId = null) => ({ nom, qte, pu, produitId });

describe("reconnaître le même article des deux côtés", () => {
  it("l'identifiant produit fait foi", () => {
    expect(cleLigne(L("Capot", 1, 100, 7))).toBe(cleLigne(L("Capot renommé", 3, 200, 7)));
  });
  it("sans identifiant, le nom sert de repli, casse et espaces ignorés", () => {
    expect(cleLigne(L("  Capot   batterie ", 1, 100))).toBe(cleLigne(L("capot batterie", 1, 100)));
  });
  it("deux articles différents restent différents", () => {
    expect(cleLigne(L("Capot", 1, 100))).not.toBe(cleLigne(L("Cylindre", 1, 100)));
  });
});

describe("l'écart de stock ne touche que ce qui a bougé", () => {
  it("un article inchangé n'apparaît pas", () => {
    expect(deltaStock([L("Capot", 2, 500)], [L("Capot", 2, 500)])).toEqual([]);
  });

  it("ajouter une pièce la fait sortir du stock", () => {
    const d = deltaStock([L("Capot", 2, 500)], [L("Capot", 3, 500)]);
    expect(d).toHaveLength(1);
    expect(d[0].sortir).toBe(1);
  });

  it("retirer une pièce la rend au stock", () => {
    const d = deltaStock([L("Capot", 3, 500)], [L("Capot", 1, 500)]);
    expect(d[0].sortir).toBe(-2);
  });

  it("un article ajouté à la vente sort entièrement", () => {
    const d = deltaStock([L("Capot", 1, 500)], [L("Capot", 1, 500), L("Cylindre", 4, 900)]);
    expect(d).toHaveLength(1);
    expect(d[0].nom).toBe("Cylindre");
    expect(d[0].sortir).toBe(4);
  });

  it("un article supprimé de la vente revient entièrement", () => {
    const d = deltaStock([L("Capot", 1, 500), L("Cylindre", 4, 900)], [L("Capot", 1, 500)]);
    expect(d[0].nom).toBe("Cylindre");
    expect(d[0].sortir).toBe(-4);
  });

  it("changer le prix seul ne touche pas au stock", () => {
    expect(deltaStock([L("Capot", 2, 500)], [L("Capot", 2, 800)])).toEqual([]);
  });
});

describe("les totaux se recalculent comme à la vente", () => {
  it("le total suit les lignes", () => {
    expect(recalculer({ lignes: [L("A", 2, 500), L("B", 1, 1000)] }).total).toBe(2000);
  });

  it("la remise sort de la marge, pas du total brut", () => {
    const r = recalculer({ lignes: [L("A", 2, 500)], remise: 200, couts: { "nom:a": 300 } });
    expect(r.totalBrut).toBe(1000);
    expect(r.total).toBe(800);
    expect(r.gain).toBe(400 - 200); // (500-300)*2 - 200
  });

  it("une remise négative est ramenée à zéro", () => {
    expect(recalculer({ lignes: [L("A", 1, 500)], remise: -300 }).remise).toBe(0);
  });

  it("une remise plus grande que le brut est plafonnée", () => {
    expect(recalculer({ lignes: [L("A", 1, 500)], remise: 9000 }).total).toBe(0);
  });

  it("l'avance ne peut pas dépasser le total : pas de dette négative", () => {
    const r = recalculer({ lignes: [L("A", 1, 500)], avance: 9000 });
    expect(r.avance).toBe(500);
    expect(r.reste).toBe(0);
  });

  it("une avance négative est ramenée à zéro", () => {
    expect(recalculer({ lignes: [L("A", 1, 500)], avance: -200 }).avance).toBe(0);
  });

  it("une ligne à zéro disparaît du panier", () => {
    const r = recalculer({ lignes: [L("A", 2, 500), L("B", 0, 900)] });
    expect(r.nbArticles).toBe(1);
    expect(r.resume).toBe("2x A");
  });

  it("un coût inconnu compte pour zéro, jamais à l'envers", () => {
    expect(recalculer({ lignes: [L("A", 1, 500)] }).gain).toBe(500);
  });
});

describe("ce qui empêche d'enregistrer", () => {
  it("rien à signaler quand le stock suffit", () => {
    expect(verifierModif({ ecarts: [{ cle: "nom:a", nom: "A", sortir: 2 }], stockDispo: { "nom:a": 5 }, total: 1000 })).toEqual([]);
  });

  it("on refuse quand il n'y a pas assez en stock, en disant les chiffres", () => {
    const r = verifierModif({ ecarts: [{ cle: "nom:a", nom: "A", sortir: 7 }], stockDispo: { "nom:a": 2 }, total: 1000 });
    expect(r).toHaveLength(1);
    expect(r[0]).toMatch(/7 de plus/);
    expect(r[0]).toMatch(/reste que 2/);
  });

  it("rendre du stock ne demande aucune disponibilité", () => {
    expect(verifierModif({ ecarts: [{ cle: "nom:a", nom: "A", sortir: -3 }], stockDispo: {}, total: 1000 })).toEqual([]);
  });

  it("un article introuvable est signalé", () => {
    const r = verifierModif({ ecarts: [{ cle: "nom:z", nom: "Z", sortir: 1 }], stockDispo: {}, total: 100 });
    expect(r[0]).toMatch(/introuvable/);
  });

  it("une vente ne peut pas rétrécir sous ce que le client a déjà versé", () => {
    const r = verifierModif({ ecarts: [], stockDispo: {}, total: 5000, dejaVerse: 8000 });
    expect(r).toHaveLength(1);
    expect(r[0]).toMatch(/déjà versé plus/);
  });

  it("verser exactement le nouveau total passe", () => {
    expect(verifierModif({ ecarts: [], stockDispo: {}, total: 5000, dejaVerse: 5000 })).toEqual([]);
  });
});

describe("le résumé dit ce qui change, avant de valider", () => {
  it("il nomme les pièces ajoutées et retirées", () => {
    const r = resumeModif(
      { lignes: [L("Capot", 2, 500)], total: 1000 },
      { lignes: [L("Capot", 3, 500)], total: 1500 });
    expect(r).toContain("+1 Capot");
    expect(r).toContain("total : 1000 → 1500");
  });

  it("il annonce le passage au crédit", () => {
    expect(resumeModif({ credit: false }, { credit: true })).toContain("passe à CRÉDIT");
  });

  it("il annonce le changement de client", () => {
    expect(resumeModif({ client: "Ali" }, { client: "Moussa" })).toContain("client : Ali → Moussa");
  });

  it("rien n'a bougé : le résumé est vide", () => {
    const v = { lignes: [L("A", 1, 100)], total: 100, client: "Ali", credit: false };
    expect(resumeModif(v, v)).toEqual([]);
  });
});
