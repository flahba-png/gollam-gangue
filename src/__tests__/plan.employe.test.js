import { describe, it, expect } from "vitest";
import { planEffectif, planAutorise } from "../plans";
import fs from "node:fs";

/* Défaut signalé par le patron le 10 déc. 2026 : « l'abonnement d'une
   entreprise ne prend pas pour tous les employés ».

   La cause était d'une ligne : l'abonnement n'était chargé que pour un
   propriétaire, donc un employé arrivait avec abonnement = null, et
   planEffectif(null) renvoie 'gratuit'. Un patron qui paie Entreprise
   avait des vendeurs en gratuit. */

const src = fs.readFileSync("src/App.jsx", "utf8");
const sql = fs.readFileSync("SUPABASE_MIGRATION_56.sql", "utf8");

describe("le défaut lui-même", () => {
  it("sans abonnement, on tombe en gratuit — c'était ça le défaut", () => {
    expect(planEffectif(null)).toBe("gratuit");
    expect(planAutorise("gratuit", "transferts")).toBe(false);
  });

  it("le plan suit le propriétaire de la boutique ouverte, pas le visiteur", () => {
    const ligne = src.split("\n").find(l => l.includes("const plan = planEffectif("));
    expect(ligne, "la ligne de calcul du plan a disparu ?").toBeTruthy();
    // Un employé (!estProprio) ou quelqu'un sur la boutique d'un autre
    // doit recevoir le plan hérité, pas le sien.
    expect(ligne).toContain("planBoutique");
    expect(ligne).toMatch(/surBoutiqueDunAutre|estProprio/);
  });

  it("l'app va chercher ce plan par la fonction en base", () => {
    expect(src).toContain('supabase.rpc("gollam_plan_boutique"');
  });
});

describe("ce que l'employé hérite", () => {
  it("patron en essai → l'employé travaille en entreprise", () => {
    expect(planEffectif({ plan: "essai" })).toBe("entreprise");
  });

  it("patron en Pro → l'employé retrouve ses outils de travail", () => {
    expect(planEffectif({ plan: "pro" })).toBe("pro");
    // Ce que le plan gratuit lui refusait alors que son patron payait.
    for (const f of ["scanner", "inventaire", "documents", "fournisseurs", "statistiques"]) {
      expect(planAutorise("pro", f), f).toBe(true);
      expect(planAutorise("gratuit", f), `${f} était fermé — c'était le défaut`).toBe(false);
    }
  });

  it("patron Entreprise → le journal d'audit s'ouvre à l'employé", () => {
    expect(planAutorise(planEffectif({ plan: "entreprise" }), "journal")).toBe(true);
  });
});

describe("le patron arrête de payer", () => {
  it("la base neutralise un abonnement dont la date est passée", () => {
    // Sinon un patron qui ne paie plus laisserait ses vendeurs profiter
    // des fonctions payantes sans fin.
    expect(sql.replace(/\s+/g, " "))
      .toContain("case when a.date_fin > now() then a.plan else 'expire' end");
  });

  it("et 'expire' retombe bien en gratuit", () => {
    expect(planEffectif({ plan: "expire" })).toBe("gratuit");
    expect(planAutorise("gratuit", "journal")).toBe(false);
  });
});

describe("ce que la fonction ne doit pas laisser fuir", () => {
  it("elle ne rend que le plan et la date, jamais l'email ni le montant", () => {
    const corps = sql.slice(sql.indexOf("returns table"), sql.indexOf("$$;"));
    expect(corps).toContain("returns table (plan_actif text, fin timestamptz)");
    for (const secret of ["a.email", "a.montant", "a.nom", "select *", "a.*"]) {
      expect(corps, `${secret} ne doit pas sortir d'ici`).not.toContain(secret);
    }
  });

  it("elle ne répond qu'au propriétaire ou à un membre de la boutique", () => {
    const corps = sql.slice(sql.indexOf("returns table"), sql.indexOf("$$;"));
    expect(corps).toContain("b.proprietaire_id = auth.uid()");
    expect(corps).toContain("m.boutique_id = b.id and m.user_id = auth.uid()");
    expect(corps).toContain("auth.uid() is not null");
  });

  it("elle est fermée aux visiteurs non connectés", () => {
    expect(sql).toMatch(/revoke all on function gollam_plan_boutique\(uuid\) from public, anon/);
    expect(sql).toMatch(/grant execute on function gollam_plan_boutique\(uuid\) to authenticated/);
  });
});

describe("si la migration n'est pas encore appliquée", () => {
  it("l'app retombe sur le dernier plan connu, sans écran blanc", () => {
    const debut = src.indexOf("Plan hérité du propriétaire");
    expect(debut, "l'effet a disparu ?").toBeGreaterThan(-1);
    const effet = src.slice(debut, src.indexOf("}, [session, boutiqueActive?.id]);", debut));
    expect(effet, "l'appel doit être protégé").toContain("catch");
    expect(effet, "repli sur le cache pour le mode hors-ligne").toContain("lireCache");
  });
});
