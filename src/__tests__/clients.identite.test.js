/* L'identité d'un client : c'est le numéro qui fait foi.

   Décision prise sur le terrain, contre la prudence théorique. Un
   commerçant note le surnom, le prénom, parfois le quartier — mais il
   compose toujours le même numéro. « Ahmad » et « Flaba » étaient le même
   client, et rien dans les deux noms ne permettait de le deviner.

   Ce fichier garde surtout les deux pièges : les numéros écrits
   différemment doivent se rejoindre, et les clients SANS numéro ne doivent
   surtout pas se retrouver réunis parce qu'ils n'en ont ni l'un ni l'autre. */
import { describe, it, expect } from "vitest";
import { normNom, chiffresTel, cleClient } from "../clients";

describe("Le numéro, écrit comme on veut", () => {
  it("rapproche les écritures d'un même numéro", () => {
    const attendu = chiffresTel("0700000001");
    expect(chiffresTel("+225 07 00 00 00 01")).toBe(attendu);
    expect(chiffresTel("07-00-00-00-01")).toBe(attendu);
    expect(chiffresTel(" 0700000001 ")).toBe(attendu);
  });
  it("ne confond pas deux numéros différents", () => {
    expect(chiffresTel("0700000001")).not.toBe(chiffresTel("0700000002"));
  });
  it("ne plante pas sur du vide", () => {
    expect(chiffresTel(null)).toBe("");
    expect(chiffresTel("")).toBe("");
    expect(chiffresTel("pas un numéro")).toBe("");
  });
});

describe("La clé d'un client", () => {
  it("réunit deux noms sans rapport sous le même numéro", () => {
    // Le cas réel : « Ahmad » et « Flaba », un seul client.
    expect(cleClient("Ahmad", "0700000001")).toBe(cleClient("Flaba", "+225 07 00 00 00 01"));
  });

  it("sépare deux personnes à des numéros différents", () => {
    expect(cleClient("Amadou", "0700000001")).not.toBe(cleClient("Amadou", "0700000002"));
  });

  it("PIÈGE : deux clients sans numéro ne sont PAS la même personne", () => {
    /* Il serait facile de les ranger sous une clé vide — ils deviendraient
       un seul contact parce qu'aucun des deux n'a de téléphone, et leurs
       dettes s'additionneraient. Sans numéro, seul le nom reconnaît. */
    expect(cleClient("Amadou", "")).not.toBe(cleClient("Fatou", ""));
    expect(cleClient("Amadou", null)).not.toBe(cleClient("Fatou", undefined));
  });

  it("mais la même personne sans numéro reste une seule fiche", () => {
    expect(cleClient("Amadou", "")).toBe(cleClient("  AMADOU  ", null));
  });

  it("supporte un client sans nom ni numéro", () => {
    expect(cleClient("", "")).toBe(cleClient(null, null));
  });

  it("normalise le nom : casse et espaces ne séparent pas", () => {
    expect(normNom("  AMADOU ")).toBe("amadou");
    expect(normNom(null)).toBe("");
  });
});
