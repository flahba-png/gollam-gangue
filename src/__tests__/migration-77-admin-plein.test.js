/* Le verrou base « email admin = tout ou rien » — migration 77.
   Garde surtout que les clés posées en base == PERMS_TOUT (pas de
   dérive le jour où on ajoute une permission côté JS). */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { TOUTES_PERMS } from "../permissions";

const SQL = readFileSync("SUPABASE_MIGRATION_77.sql", "utf8");

describe("migration 77", () => {
  it("expose la fonction de repérage pour l'écran", () => {
    expect(SQL).toMatch(/create or replace function gollam_emails_admin_parmi/);
  });
  it("pose un trigger SÉPARÉ, avant insert ET update", () => {
    expect(SQL).toMatch(/create or replace function gollam_membre_admin_plein/);
    expect(SQL).toMatch(/create trigger gollam_membre_admin_plein/);
    expect(SQL).toMatch(/before insert or update on membres/);
    // On ne touche pas au trigger existant.
    expect(SQL).not.toMatch(/create or replace function gollam_membre_protege/);
  });
  it("force le rôle gérant", () => {
    expect(SQL).toMatch(/new\.role := 'gerant'/);
  });
  it("pose EXACTEMENT les mêmes permissions que PERMS_TOUT", () => {
    const clesSql = [...SQL.matchAll(/'([a-z_]+)',\s*true/g)].map((m) => m[1]);
    expect(new Set(clesSql)).toEqual(new Set(TOUTES_PERMS));
  });
});
