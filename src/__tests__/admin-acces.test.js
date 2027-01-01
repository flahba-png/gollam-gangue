/* La logique « tout ou rien » pour l'email admin — 1er janvier 2027. */
import { describe, it, expect, vi } from "vitest";
import { aTousLesAcces, emailsAdminParmi, accesAdminSuspendu } from "../adminAcces";
import { PERMS_TOUT } from "../permissions";

describe("aTousLesAcces", () => {
  it("vrai seulement pour un gérant qui a tout", () => {
    expect(aTousLesAcces({ role: "gerant", permissions: PERMS_TOUT })).toBe(true);
  });
  it("faux pour un vendeur, même avec toutes les cases", () => {
    expect(aTousLesAcces({ role: "vendeur", permissions: PERMS_TOUT })).toBe(false);
  });
  it("faux si une seule permission manque", () => {
    expect(aTousLesAcces({ role: "gerant", permissions: { ...PERMS_TOUT, benefice_voir: false } })).toBe(false);
  });
  it("faux pour un gérant ordinaire (pas le journal)", () => {
    expect(aTousLesAcces({ role: "gerant", permissions: null })).toBe(false);
  });
});

describe("emailsAdminParmi", () => {
  const faux = (reponse) => ({ rpc: vi.fn().mockResolvedValue(reponse) });
  it("rend les emails admin de la liste, en minuscules", async () => {
    const sb = faux({ data: ["admin@gollam.ci"], error: null });
    const r = await emailsAdminParmi(sb, ["  Admin@Gollam.ci ", "vendeur@x.ci"]);
    expect(r).toEqual(["admin@gollam.ci"]);
    expect(sb.rpc).toHaveBeenCalledWith("gollam_emails_admin_parmi", { p_emails: ["admin@gollam.ci", "vendeur@x.ci"] });
  });
  it("liste vide → aucune requête", async () => {
    const sb = faux({ data: [], error: null });
    expect(await emailsAdminParmi(sb, ["", "  "])).toEqual([]);
    expect(sb.rpc).not.toHaveBeenCalled();
  });
  it("erreur réseau → liste vide, pas de plantage", async () => {
    expect(await emailsAdminParmi(faux({ data: null, error: { message: "x" } }), ["a@x.ci"])).toEqual([]);
    expect(await emailsAdminParmi({ rpc: () => Promise.reject(new Error("boom")) }, ["a@x.ci"])).toEqual([]);
  });
});

describe("accesAdminSuspendu", () => {
  const plein = { role: "gerant", permissions: Object.fromEntries(
    ["stock_modifier","prix_achat_voir","credit_accorder","vente_modifier","documents_emettre","clients_modifier","journal_voir","boutiques_toutes_voir","benefice_voir","caisse_voir"].map((k) => [k, true])) };
  const partiel = { role: "vendeur", permissions: null };
  it("suspend l'admin membre d'une boutique d'autrui sans tout", () => {
    expect(accesAdminSuspendu({ estAdmin: true, estOwner: false, vueGlobale: false, monMembre: partiel })).toBe(true);
  });
  it("ne suspend pas si l'admin a déjà tout", () => {
    expect(accesAdminSuspendu({ estAdmin: true, estOwner: false, vueGlobale: false, monMembre: plein })).toBe(false);
  });
  it("ne suspend jamais le propriétaire, ni en vue globale, ni un non-admin, ni sans fiche", () => {
    expect(accesAdminSuspendu({ estAdmin: true, estOwner: true, vueGlobale: false, monMembre: partiel })).toBe(false);
    expect(accesAdminSuspendu({ estAdmin: true, estOwner: false, vueGlobale: true, monMembre: partiel })).toBe(false);
    expect(accesAdminSuspendu({ estAdmin: false, estOwner: false, vueGlobale: false, monMembre: partiel })).toBe(false);
    expect(accesAdminSuspendu({ estAdmin: true, estOwner: false, vueGlobale: false, monMembre: null })).toBe(false);
  });
});
