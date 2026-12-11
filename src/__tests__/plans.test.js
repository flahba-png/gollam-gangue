import { describe, it, expect } from "vitest";
import {
  planEffectif, planAutorise, prixMensuel, prixAnnuel, economieAnnuelle,
  limitesDuPlan, debutHistoriqueVisible, depasseLesLimites,
  PRIX_PAR_BOUTIQUE, PLAFOND_MENSUEL, planRequis,
} from "../plans";

describe("prix à la boutique", () => {
  it("compte 5 000 F par boutique", () => {
    expect(prixMensuel(1)).toBe(5000);
    expect(prixMensuel(2)).toBe(10000);
    expect(prixMensuel(3)).toBe(15000);
    expect(prixMensuel(4)).toBe(20000);
  });

  it("le Pro s'arrête à 4 boutiques : au-delà, ce n'est plus son plan", () => {
    /* Le plafond de 25 000 F n'est PAS le dernier barreau de l'échelle
       Pro : c'est le prix de l'Entreprise. LIMITES.pro.boutiques vaut 4,
       donc un Pro ne dépasse jamais 20 000 F. Compter 25 000 F « en
       Pro » annonçait au client un prix sans plan derrière. */
    expect(prixMensuel(5, undefined, "pro")).toBe(20000);
    expect(prixMensuel(40, undefined, "pro")).toBe(20000);
    expect(planRequis(5)).toBe("entreprise");
    expect(planRequis(4)).toBe("pro");
  });

  it("l'Entreprise est un forfait : le même prix à 1 ou 40 boutiques", () => {
    expect(prixMensuel(1, undefined, "entreprise")).toBe(PLAFOND_MENSUEL);
    expect(prixMensuel(40, undefined, "entreprise")).toBe(PLAFOND_MENSUEL);
  });

  it("une boutique en Entreprise coûte cinq fois une boutique en Pro", () => {
    /* C'était LE défaut : ce commerçant-là lisait 5 000 F sur son écran
       et s'entendait annoncer 25 000 F au téléphone. */
    expect(prixMensuel(1, undefined, "pro")).toBe(5000);
    expect(prixMensuel(1, undefined, "entreprise")).toBe(25000);
  });

  it("ne descend jamais sous une boutique", () => {
    expect(prixMensuel(0)).toBe(PRIX_PAR_BOUTIQUE);
    expect(prixMensuel(null)).toBe(PRIX_PAR_BOUTIQUE);
    expect(prixMensuel("deux")).toBe(PRIX_PAR_BOUTIQUE);
  });

  it("offre deux mois sur l'année", () => {
    expect(prixAnnuel(1)).toBe(50000);
    expect(economieAnnuelle(1)).toBe(10000);
    expect(prixAnnuel(3)).toBe(150000);
  });

});

describe("plan effectif", () => {
  it("fait goûter au Pro pendant l'essai", () => {
    // L'essai donne tout : c'est le seul moment où on peut prouver qu'on
    // remplace un logiciel payé 3 millions.
    expect(planEffectif({ plan: "essai" })).toBe("entreprise");
  });

  it("bascule en gratuit à l'expiration, pas dans le vide", () => {
    expect(planEffectif({ plan: "expire" })).toBe("gratuit");
  });

  it("retombe sur gratuit si le plan est absent ou inconnu", () => {
    expect(planEffectif(null)).toBe("gratuit");
    expect(planEffectif({})).toBe("gratuit");
    expect(planEffectif({ plan: "premium_or" })).toBe("gratuit");
  });

  it("respecte un plan valide", () => {
    expect(planEffectif({ plan: "pro" })).toBe("pro");
    expect(planEffectif({ plan: "entreprise" })).toBe("entreprise");
  });
});

describe("ce que chaque plan ouvre", () => {
  it("laisse la saisie et le stock libres partout", () => {
    for (const f of ["saisie", "stock", "credits", "export"]) {
      expect(planAutorise("gratuit", f)).toBe(true);
    }
  });

  it("garde les bénéfices et les stats derrière le mur", () => {
    expect(planAutorise("gratuit", "benefices")).toBe(false);
    expect(planAutorise("gratuit", "statistiques")).toBe(false);
    expect(planAutorise("pro", "benefices")).toBe(true);
  });

  it("réserve le contrôle à Entreprise", () => {
    for (const f of ["journal", "surveillance", "permissions", "transferts", "import_stock"]) {
      expect(planAutorise("pro", f)).toBe(false);
      expect(planAutorise("entreprise", f)).toBe(true);
    }
  });

  it("ouvre tout au plan Entreprise", () => {
    expect(planAutorise("entreprise", "documents")).toBe(true);
    expect(planAutorise("entreprise", "benefices")).toBe(true);
  });
});

describe("limites", () => {
  it("coupe l'historique gratuit à 30 jours", () => {
    const le10 = new Date("2026-03-31T12:00:00Z");
    expect(debutHistoriqueVisible("gratuit", le10)).toBe("2026-03-01");
    expect(debutHistoriqueVisible("pro", le10)).toBeNull();
    expect(debutHistoriqueVisible("entreprise", le10)).toBeNull();
  });

  it("limite le gratuit à une boutique et un utilisateur", () => {
    expect(limitesDuPlan("gratuit")).toMatchObject({ boutiques: 1, utilisateurs: 1 });
    expect(limitesDuPlan("entreprise")).toMatchObject({ boutiques: null, utilisateurs: null });
  });

  it("signale un dépassement sans rien effacer", () => {
    expect(depasseLesLimites("gratuit", { boutiques: 2, utilisateurs: 1 }).boutiques).toBe(true);
    expect(depasseLesLimites("gratuit", { boutiques: 1, utilisateurs: 3 }).utilisateurs).toBe(true);
    expect(depasseLesLimites("entreprise", { boutiques: 40, utilisateurs: 90 }))
      .toEqual({ boutiques: false, utilisateurs: false });
  });
});
