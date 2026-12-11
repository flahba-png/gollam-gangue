import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { appliquerDevise, fmt } from "../theme";
import Paywall from "../components/Paywall";
import {
  prixMensuel, prixAnnuel, economieAnnuelle,
  prixParBoutique, plafondMensuel, tarifConnu, PRIX_PAR_DEVISE,
} from "../plans";

/* Le prix était un seul nombre, 5000, et l'affichage collait le symbole du
   pays derrière. L'app propose 22 pays et 12 devises, donc le même « 5000 »
   donnait moins d'un euro en Guinée et des centaines d'euros au Ghana.
   Soulevé par le patron le 9 déc. 2026 en demandant le Mali et le Congo. */

afterEach(() => appliquerDevise("XOF"));

describe("le prix suit la devise", () => {
  it("le franc CFA ouest-africain garde le prix de référence", () => {
    expect(prixParBoutique("XOF")).toBe(5000);
    expect(prixMensuel(1, "XOF")).toBe(5000);
    expect(prixMensuel(3, "XOF")).toBe(15000);
  });

  it("le franc CFA d'Afrique centrale a le même prix, car même parité", () => {
    // XOF (BCEAO) et XAF (BEAC) : deux monnaies distinctes, parité identique.
    expect(prixParBoutique("XAF")).toBe(5000);
    expect(prixMensuel(2, "XAF")).toBe(10000);
  });

  it("une devise sans tarif ne vaut PAS 5000", () => {
    // Le cœur du bug : 5 000 FG valait moins d'un euro, 5 000 ₵ des centaines.
    for (const devise of ["GNF", "GHS", "NGN", "CDF", "KES", "ZAR", "MAD", "EGP"]) {
      expect(prixParBoutique(devise), `${devise} ne doit pas hériter du prix CFA`).toBeNull();
      expect(prixMensuel(1, devise), `${devise}`).toBeNull();
      expect(prixAnnuel(1, devise), `${devise}`).toBeNull();
      expect(economieAnnuelle(1, devise), `${devise}`).toBeNull();
      expect(tarifConnu(devise), `${devise}`).toBe(false);
    }
  });

  it("le plafond se déduit du prix unitaire, il n'est pas écrit deux fois", () => {
    // Deux tables séparées finiraient par se contredire.
    expect(plafondMensuel("XOF")).toBe(prixParBoutique("XOF") * 5);
    expect(plafondMensuel("XAF")).toBe(prixParBoutique("XAF") * 5);
    expect(plafondMensuel("GNF")).toBeNull();
    // Le plafond est le prix de l'Entreprise, pas un barreau du Pro.
    expect(prixMensuel(50, "XOF", "entreprise")).toBe(plafondMensuel("XOF"));
  });

  it("sans argument, le prix suit la devise active de l'app", () => {
    appliquerDevise("XAF");
    expect(prixMensuel(1)).toBe(5000);
    appliquerDevise("GNF");
    expect(prixMensuel(1), "la Guinée n'a pas de tarif").toBeNull();
    expect(tarifConnu()).toBe(false);
  });

  it("la table ne contient que des devises réellement décidées", () => {
    // Si quelqu'un ajoute un pays, qu'il pose un montant pensé pour ce pays,
    // et non un 5000 recopié : le même nombre ne vaut pas la même chose.
    expect(Object.keys(PRIX_PAR_DEVISE).sort()).toEqual(["XAF", "XOF"]);
  });
});

/* ===== Ce que voit le commerçant ===== */

vi.mock("../supabase", () => ({ supabase: { from: () => ({}) } }));

const ABO = { plan: "essai", date_fin: "2020-01-01T00:00:00.000Z" };

describe("l'écran d'abonnement", () => {
  const afficher = () => {
    render(<Paywall abonnement={ABO} nomBoutique="Q" email="a@b.ci" nbBoutiques={1} />);
  };

  it("affiche le prix dans les pays où il est fixé", () => {
    appliquerDevise("XOF");
    afficher();
    expect(screen.getAllByText(/5 ?000/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Gollam arrive dans ton pays/)).toBeNull();
  });

  it("n'annonce AUCUN montant dans un pays sans tarif", () => {
    appliquerDevise("GNF");
    afficher();
    expect(screen.getByText(/Gollam arrive dans ton pays/)).toBeTruthy();
    expect(screen.getByText(/Nous écrire sur WhatsApp/)).toBeTruthy();
    // Le chiffre du bug ne doit apparaître nulle part.
    expect(screen.queryByText(/5 ?000/), "c'est le prix faux qu'on affichait").toBeNull();
  });

  it("le symbole affiché est bien celui du pays", () => {
    appliquerDevise("XAF");
    expect(fmt(5000)).toContain("FCFA");
    appliquerDevise("XOF");
    expect(fmt(5000)).toContain("F");
  });
});

/* « Le petit message 167 francs par jour, je trouve que c'est pas
   nécessaire » — le patron, 9 déc. 2026. Il a raison : sous un grand
   « 5 000 F », un second montant oblige à réconcilier les deux, découper un
   prix déjà petit revient à s'en excuser, et ça laisse croire à un paiement
   au jour qui n'existe pas. */
describe("le prix ne se découpe plus en montant quotidien", () => {
  afterEach(() => appliquerDevise("XOF"));

  it("aucun « par jour » sous le grand prix", () => {
    appliquerDevise("XOF");
    render(<Paywall abonnement={ABO} nomBoutique="Q" email="a@b.ci" nbBoutiques={1} />);
    expect(screen.queryByText(/^soit/), "la ligne « soit 167 F par jour »").toBeNull();
    expect(screen.queryByText(/167/), "le montant quotidien, nulle part").toBeNull();
  });

  it("la comparaison avec un vendeur malhonnête reste, elle", () => {
    // Elle compare à une PERTE réelle, pas à une fraction du prix lui-même.
    appliquerDevise("XOF");
    render(<Paywall abonnement={ABO} nomBoutique="Q" email="a@b.ci" nbBoutiques={1} />);
    // Dite en mois des deux côtés : 60 000 contre 5 000, l'écart saute aux yeux.
    const t = screen.getByText(/60 ?000 F par mois/).textContent.replace(/ | /g, " ");
    expect(t).toMatch(/Gollam te coûte 5 000 F\.$/);
  });
});
