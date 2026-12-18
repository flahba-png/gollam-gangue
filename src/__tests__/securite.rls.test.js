import { describe, it, expect } from "vitest";
import fs from "node:fs";

/* Audit de sécurité demandé par le patron le 10 déc. 2026.

   Ces tests ne peuvent pas interroger la base : ils gardent les
   invariants côté code et côté migrations. Les règles elles-mêmes se
   vérifient dans Supabase, et la preuve finale se fait depuis l'app
   connectée en vendeur — c'est écrit dans la migration 53.

   Ce qu'ils empêchent : qu'une modification future rouvre une porte
   refermée, sans que personne ne s'en aperçoive. */

const lire = (f) => fs.readFileSync(f, "utf8");

describe("la récupération de fiche employé reste minimale", () => {
  it("l'app n'écrit QUE user_id quand un employé récupère sa fiche", () => {
    /* La policy membres_claim laisse l'employé modifier sa propre ligne,
       reconnue par son email. Le déclencheur de la migration 53 borne ce
       qui peut changer, mais l'app ne doit de toute façon rien demander
       d'autre : si elle le faisait, ce serait le signe qu'on a oublié
       pourquoi cette porte existe. */
    const src = lire("src/App.jsx");
    const i = src.indexOf('from("membres").update(');
    expect(i, "la récupération de fiche a disparu ?").toBeGreaterThan(-1);
    const appel = src.slice(i, i + 160);
    expect(appel).toContain("user_id");
    for (const interdit of ["role", "permissions", "boutique_id", "proprietaire_id"]) {
      expect(appel, `${interdit} ne doit jamais partir d'ici`).not.toContain(interdit);
    }
  });
});

describe("les verrous posés en base restent en place", () => {
  const m52 = lire("SUPABASE_MIGRATION_52.sql");
  const m53 = lire("SUPABASE_MIGRATION_53.sql");

  it("un commerçant ne peut pas s'offrir un abonnement", () => {
    // La policy abonnement_self est "for all" : sans ce déclencheur,
    // n'importe qui s'offrait Entreprise jusqu'en 2099.
    expect(m52).toContain("gollam_abonnement_protege");
    for (const colonne of ["new.plan := old.plan", "new.date_fin := old.date_fin", "new.montant := old.montant"]) {
      expect(m52, `${colonne} doit être remis en place`).toContain(colonne);
    }
  });

  it("l'essai est accordé par la base, pas par l'app", () => {
    // Sinon il suffisait d'insérer sa ligne avec une date lointaine.
    expect(m52).toMatch(/new\.date_fin := now\(\) \+ interval '30 days'/);
  });

  it("un vendeur ne peut pas se promouvoir gérant", () => {
    expect(m53).toContain("gollam_membre_protege");
    // Espaces d'alignement du SQL retirés avant comparaison.
    const serre = m53.replace(/[ 	]+/g, " ");
    for (const col of ["role", "permissions", "boutique_id", "email"]) {
      expect(serre, `${col} doit être remis en place`)
        .toContain(`new.${col} := old.${col}`);
    }
  });

  it("personne ne s'invite dans la boutique d'un autre", () => {
    /* membres_owner se fiait à proprietaire_id — une colonne écrite par
       le client. Un ancien employé, qui connaît l'identifiant de la
       boutique, pouvait se réinscrire après avoir été retiré. */
    const bloc = m53.slice(m53.indexOf('create policy "membres_owner"'), m53.indexOf('membres_self'));
    expect(bloc, "l'appartenance doit découler d'une boutique réellement possédée")
      .toContain("boutique_id in (select id from boutiques where proprietaire_id = auth.uid())");
    expect(bloc.match(/proprietaire_id = auth\.uid\(\)/g) || []).toHaveLength(2); // les deux du sous-select
  });

  it("le code d'activation ne s'utilise qu'une fois", () => {
    // Atomique : deux tentatives simultanées ne peuvent pas gagner.
    expect(m52).toMatch(/where code = v_propre\s+and utilise_le is null/);
  });

  it("la table des codes n'est ouverte qu'à l'admin", () => {
    const bloc = m52.slice(m52.indexOf('create policy "codes_admin"'), m52.indexOf("codes_tentatives"));
    expect(bloc).toContain("flahba@icloud.com");
    expect(m52, "aucune policy ne doit ouvrir les codes aux clients")
      .not.toMatch(/on codes_activation for .*\n?\s*using \(true\)/);
  });
});

describe("rien de secret ne part dans l'application", () => {
  it("aucune clé de service dans le code livré", () => {
    // La clé service_role contourne toutes les règles : dans l'app, elle
    // donnerait à chaque visiteur les droits d'administration complets.
    const fichiers = fs.readdirSync("src", { recursive: true })
      .filter(f => typeof f === "string" && /\.(js|jsx)$/.test(f) && !f.includes("__tests__"));
    for (const f of fichiers) {
      expect(lire(`src/${f}`), `${f}`).not.toMatch(/service_role|SERVICE_ROLE/);
    }
  });

  it("le fichier .env n'est pas suivi par git", () => {
    const suivis = fs.readFileSync(".gitignore", "utf8");
    expect(suivis).toMatch(/^\.env$/m);
  });
});

/* MIGRATION 63 : L'ADMINISTRATION NE DÉPEND PLUS D'UNE ADRESSE E-MAIL.

   Six endroits comparaient l'adresse du patron, écrite en dur dans la base.
   Changer d'adresse — ou se la faire fermer — lui faisait perdre l'accès à
   ses propres codes d'activation, aux abonnements et au journal des
   erreurs, sans aucun moyen de se le redonner depuis l'application.

   Ces tests gardent surtout ce qui ne doit PAS avoir bougé en chemin : la
   table des administrateurs reste inaccessible depuis l'application, et le
   garde-fou des abonnements conserve exactement son comportement. */
describe("migration 63 : l'admin tient à un identifiant, plus à un email", () => {
  const m63 = fs.readFileSync("SUPABASE_MIGRATION_63.sql", "utf8");

  it("plus aucune adresse en dur", () => {
    expect(m63).not.toMatch(/@[a-z]+\.(com|fr|ci|ml)/i);
  });

  it("est_admin() lit la table, et rien d'autre", () => {
    expect(m63).toMatch(/select exists \(select 1 from admins where user_id = auth\.uid\(\)\)/);
  });

  it("elle reste fermée au public et aux visiteurs anonymes", () => {
    expect(m63).toMatch(/revoke all on function est_admin\(\) from public, anon/);
    expect(m63).toMatch(/grant execute on function est_admin\(\) to authenticated/);
  });

  it("PERSONNE NE PEUT S'AJOUTER ADMINISTRATEUR : sécurité activée, aucune règle", () => {
    /* Le point qui tient tout. Une seule policy permissive sur cette table,
       et n'importe quel commerçant s'y inscrirait, puis lirait les codes
       d'activation non utilisés. */
    expect(m63).toMatch(/alter table admins enable row level security/);
    expect(m63).not.toMatch(/create policy .* on admins/);
  });

  it("les trois règles passent par est_admin()", () => {
    for (const nom of ["abonnement_admin", "erreurs_admin", "codes_admin"]) {
      const i = m63.indexOf(`create policy "${nom}"`);
      expect(i, `règle ${nom} absente`).toBeGreaterThan(-1);
      expect(m63.slice(i, i + 220)).toMatch(/using \(est_admin\(\)\)/);
    }
  });

  it("LE GARDE-FOU DES ABONNEMENTS N'A PAS PERDU SON DRAPEAU", () => {
    /* C'est utiliser_code() qui pose « gollam.activation ». Le retirer en
       réécrivant la fonction aurait fait échouer TOUTE activation par code,
       sans qu'aucun test d'écran ne le voie. */
    expect(m63).toMatch(/current_setting\('gollam\.activation', true\)/);
  });

  it("et il accorde toujours le même essai qu'avant", () => {
    expect(m63).toMatch(/new\.plan := 'essai'/);
    expect(m63).toMatch(/new\.montant := 0/);
    expect(m63).toMatch(/interval '30 days'/);
  });

  it("le commerçant ne peut toujours pas s'allonger son abonnement", () => {
    expect(m63).toMatch(/new\.plan := old\.plan/);
    expect(m63).toMatch(/new\.date_fin := old\.date_fin/);
    expect(m63).toMatch(/new\.montant := old\.montant/);
  });

  it("la variable locale ne masque plus la fonction du même nom", () => {
    // « est_admin boolean := » aurait rendu l'appel est_admin() impossible.
    expect(m63).not.toMatch(/est_admin boolean :=/);
    expect(m63).toMatch(/v_admin boolean := est_admin\(\)/);
  });
});
