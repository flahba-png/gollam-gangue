/* QUELLE DETTE RETIRER QUAND ON ANNULE UNE VENTE À CRÉDIT.

   Signalé par le patron le 18 déc. 2026 en cherchant comment corriger un
   crédit : « la personne avait pris 4 articles, pas 3 ». En regardant
   l'annulation, un défaut plus grave est apparu.

   Elle supprimait « même client, même article » sans viser de fiche précise,
   donc TOUTES celles qui collaient. Un client ayant pris deux fois la même
   batterie à crédit, deux jours différents, perdait ses DEUX dettes quand on
   annulait une seule des deux ventes — de l'argent effacé du carnet sans que
   personne ne l'ait payé, et rien à l'écran pour le dire.

   Ces tests gardent les deux dangers : en effacer trop, et effacer celle sur
   laquelle le client a déjà versé. */
import { describe, it, expect } from "vitest";
import { choisirCreditAAnnuler } from "../operations";

const fiche = (id, avance, jour) => ({
  id, avance, reste_a_payer: 10000 - avance,
  created_at: `2026-12-${jour}T10:00:00Z`,
});

describe("Annuler une vente à crédit : une seule dette retirée", () => {
  it("RÉGRESSION : ne désigne QU'UNE fiche, même quand deux se ressemblent", () => {
    /* Le cas réel : deux fois la même batterie, deux jours différents, même
       client, même montant. Rien ne les distingue à part leur date. */
    const cible = choisirCreditAAnnuler([fiche("a", 0, "01"), fiche("b", 0, "05")]);
    expect(cible).toBeTruthy();
    expect(cible.id).toBe("b"); // la plus récente des non entamées
    // Et surtout : UNE seule, donc l'autre dette survit.
    expect(["a", "b"]).toContain(cible.id);
  });

  it("préfère une fiche NON ENTAMÉE à une fiche déjà payée en partie", () => {
    // Retirer celle où de l'argent est entré effacerait une dette que des
    // versements concernent encore.
    const cible = choisirCreditAAnnuler([fiche("payee", 4000, "05"), fiche("vierge", 0, "01")]);
    expect(cible.id).toBe("vierge");
  });

  it("prend la plus récente quand toutes ont reçu un versement", () => {
    const cible = choisirCreditAAnnuler([fiche("vieille", 2000, "01"), fiche("recente", 3000, "09")]);
    expect(cible.id).toBe("recente");
  });

  it("signale son choix pour que l'appelant puisse prévenir", () => {
    // L'appelant lit `avance` sur la fiche rendue : c'est ce qui déclenche le
    // message « cette dette avait déjà reçu un versement ».
    const cible = choisirCreditAAnnuler([fiche("payee", 4000, "05")]);
    expect(cible.avance).toBe(4000);
  });

  it("ne désigne rien quand il n'y a aucune fiche", () => {
    // On ne devine pas : mieux vaut ne rien retirer que retirer au hasard.
    expect(choisirCreditAAnnuler([])).toBeNull();
    expect(choisirCreditAAnnuler(null)).toBeNull();
    expect(choisirCreditAAnnuler(undefined)).toBeNull();
  });

  it("ne plante pas sur une liste trouée", () => {
    const cible = choisirCreditAAnnuler([null, fiche("a", 0, "03"), undefined]);
    expect(cible.id).toBe("a");
  });

  it("supporte une fiche sans date", () => {
    // Les vieilles fiches n'ont pas toutes created_at : elles ne doivent pas
    // faire gagner le tri par accident.
    const cible = choisirCreditAAnnuler([
      { id: "sans_date", avance: 0 },
      fiche("datee", 0, "07"),
    ]);
    expect(cible.id).toBe("datee");
  });
});
