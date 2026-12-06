import { describe, it, expect } from "vitest";
import {
  apercuCitation, peutSupprimer, lecteursDe, dejaLu, aMarquerLus,
  etatLecture, messageCite, TEXTE_SUPPRIME,
} from "../chat";

const MOI = "moi", LUI = "lui", ELLE = "elle";

describe("apercu de la citation", () => {
  it("montre le texte", () => {
    expect(apercuCitation({ texte: "Passe a la boutique" })).toBe("Passe a la boutique");
  });

  it("coupe un texte long pour ne pas ecraser la reponse", () => {
    const a = apercuCitation({ texte: "a".repeat(200) });
    expect(a.length).toBeLessThanOrEqual(70);
    expect(a.endsWith("\u2026")).toBe(true);
  });

  it("nomme le media quand il n'y a pas de texte", () => {
    expect(apercuCitation({ media_url: "x", media_type: "image" })).toBe("Photo");
    expect(apercuCitation({ media_url: "x", media_type: "audio" })).toBe("Note vocale");
    expect(apercuCitation({ media_url: "x", media_type: "pdf" })).toBe("Fichier");
  });

  it("ne ressuscite pas un message supprime", () => {
    expect(apercuCitation({ texte: "le prix est 5000", supprime: true })).toBe(TEXTE_SUPPRIME);
  });

  it("supporte l'absence de message", () => {
    expect(apercuCitation(null)).toBe("");
    expect(apercuCitation({})).toBe("");
  });
});

describe("droit de supprimer", () => {
  it("autorise sur mon propre message", () => {
    expect(peutSupprimer({ expediteur_id: MOI }, MOI)).toBe(true);
  });

  it("refuse sur le message d'un autre", () => {
    // Le vrai garde-fou est la policy RLS ; ceci evite d'afficher un bouton
    // qui echouerait, ce qui ferait croire a un bug.
    expect(peutSupprimer({ expediteur_id: LUI }, MOI)).toBe(false);
  });

  it("refuse deux fois sur le meme message", () => {
    expect(peutSupprimer({ expediteur_id: MOI, supprime: true }, MOI)).toBe(false);
  });
});

describe("qui a lu", () => {
  const msg = { expediteur_id: MOI, lu_par: { [LUI]: "2026-12-06T10:00:00Z", [ELLE]: "2026-12-06T11:00:00Z" } };

  it("liste les lecteurs sans compter l'auteur", () => {
    const m = { expediteur_id: MOI, lu_par: { [MOI]: "x", [LUI]: "y" } };
    expect(lecteursDe(m)).toEqual([LUI]);
  });

  it("ne casse pas quand lu_par est absent ou malforme", () => {
    expect(lecteursDe({})).toEqual([]);
    expect(lecteursDe({ lu_par: null })).toEqual([]);
    expect(lecteursDe({ lu_par: ["a"] })).toEqual([]);
    expect(lecteursDe(null)).toEqual([]);
  });

  it("sait si j'ai deja lu", () => {
    expect(dejaLu({ expediteur_id: LUI, lu_par: { [MOI]: "x" } }, MOI)).toBe(true);
    expect(dejaLu({ expediteur_id: LUI, lu_par: {} }, MOI)).toBe(false);
  });

  it("ne marque que les messages des autres, pas encore lus", () => {
    const liste = [
      { id: 1, expediteur_id: MOI, lu_par: {} },                 // le mien
      { id: 2, expediteur_id: LUI, lu_par: { [MOI]: "x" } },     // deja lu
      { id: 3, expediteur_id: LUI, lu_par: {} },                 // a marquer
    ];
    expect(aMarquerLus(liste, MOI).map(m => m.id)).toEqual([3]);
  });

  it("ne renvoie rien sur une liste vide", () => {
    expect(aMarquerLus([], MOI)).toEqual([]);
    expect(aMarquerLus(undefined, MOI)).toEqual([]);
  });
});

describe("etat de lecture sous mon message", () => {
  it("dit Envoye tant que personne n'a lu", () => {
    expect(etatLecture({ expediteur_id: MOI, lu_par: {} }, MOI, true))
      .toEqual({ lu: false, texte: "Envoyé" });
  });

  it("dit Lu en prive", () => {
    expect(etatLecture({ expediteur_id: MOI, lu_par: { [LUI]: "x" } }, MOI, false).texte).toBe("Lu");
  });

  it("compte les lecteurs dans le groupe", () => {
    // "Lu" par un seul vendeur sur quatre ne veut pas dire que la consigne
    // est passee : le patron doit voir le nombre.
    const m = { expediteur_id: MOI, lu_par: { [LUI]: "x", [ELLE]: "y" } };
    expect(etatLecture(m, MOI, true).texte).toBe("Lu par 2");
  });

  it("ne dit rien sous le message d'un autre", () => {
    expect(etatLecture({ expediteur_id: LUI, lu_par: {} }, MOI, true)).toBeNull();
  });

  it("ne dit rien sous un message supprime", () => {
    expect(etatLecture({ expediteur_id: MOI, supprime: true, lu_par: { [LUI]: "x" } }, MOI, true)).toBeNull();
  });
});

describe("message cite", () => {
  const liste = [{ id: "a", texte: "Bonjour" }, { id: "b", texte: "Salut", repond_a: "a" }];

  it("retrouve l'original", () => {
    expect(messageCite(liste[1], liste).texte).toBe("Bonjour");
  });

  it("ne cite rien quand il n'y a pas de reponse", () => {
    expect(messageCite(liste[0], liste)).toBeNull();
  });

  it("n'invente pas une citation quand l'original a disparu", () => {
    expect(messageCite({ repond_a: "zzz" }, liste)).toBeNull();
  });
});

import { referenceDe, resoudreJoint, resumeJoint } from "../chat";

const DONNEES = {
  produits: [{ id: 7, nom: "Sac de riz 25kg", stock: 12, prix_vente: 18000 },
             { id: 8, nom: "Bougie", stock: 0, prix_vente: 200 }],
  credits:  [{ id: 3, client: "KAOU", reste_a_payer: 3000 },
             { id: 4, client: "Mohamed", reste_a_payer: 0 }],
  historique: [{ id: 99, montant: 45000, date_iso: "2026-12-05", details_facture: { client: "Ets Dia" } }],
};

describe("reference d'une piece jointe", () => {
  it("retient le type, l'identifiant et un libelle de repli", () => {
    expect(referenceDe("produit", DONNEES.produits[0]))
      .toEqual({ type: "produit", id: 7, libelle: "Sac de riz 25kg" });
  });

  it("refuse un type inconnu ou un objet sans identifiant", () => {
    expect(referenceDe("facture", DONNEES.produits[0])).toBeNull();
    expect(referenceDe("produit", { nom: "x" })).toBeNull();
    expect(referenceDe("produit", null)).toBeNull();
  });

  it("coupe un libelle trop long", () => {
    const r = referenceDe("produit", { id: 1, nom: "a".repeat(200) });
    expect(r.libelle.length).toBe(80);
  });
});

describe("resume d'une piece jointe", () => {
  it("montre le stock VIVANT, pas celui de l'envoi", () => {
    // Le coeur de la fonctionnalite : le vendeur demande a 8h, le patron lit
    // a midi. Entre les deux on a vendu. C'est le stock de midi qui compte.
    const pj = { type: "produit", id: 7, libelle: "ancien nom" };
    const apresVente = { ...DONNEES, produits: [{ id: 7, nom: "Sac de riz 25kg", stock: 2, prix_vente: 18000 }] };
    expect(resumeJoint(pj, apresVente).lignes[0]).toBe("2 en stock");
  });

  it("signale une rupture", () => {
    const r = resumeJoint({ type: "produit", id: 8 }, DONNEES);
    expect(r.lignes[0]).toBe("Rupture de stock");
    expect(r.alerte).toBe(true);
  });

  it("montre ce qui reste du sur un credit", () => {
    expect(resumeJoint({ type: "credit", id: 3 }, DONNEES).lignes[0]).toBe("Reste 3000 F");
    expect(resumeJoint({ type: "credit", id: 4 }, DONNEES).alerte).toBe(false);
  });

  it("retrouve le client d'une vente", () => {
    expect(resumeJoint({ type: "vente", id: 99 }, DONNEES).titre).toBe("Ets Dia");
  });

  it("garde le libelle quand l'element a ete supprime depuis", () => {
    const r = resumeJoint({ type: "produit", id: 404, libelle: "Savon" }, DONNEES);
    expect(r.titre).toBe("Savon");
    expect(r.perdu).toBe(true);
  });

  it("ne casse pas sans piece jointe ni donnees", () => {
    expect(resumeJoint(null, DONNEES)).toBeNull();
    expect(resumeJoint({ type: "produit", id: 7 }, undefined).perdu).toBe(true);
  });

  it("compare les identifiants sans se soucier du type", () => {
    // Supabase renvoie parfois un nombre, le jsonb une chaine.
    expect(resoudreJoint({ type: "produit", id: "7" }, DONNEES).nom).toBe("Sac de riz 25kg");
  });
});

describe("citation d'un message qui ne porte qu'une fiche", () => {
  it("nomme la fiche au lieu de rester vide", () => {
    // Une fiche sans commentaire est un message complet : la citation doit
    // dire a quoi on repond, sinon elle apparait comme une barre grise vide.
    expect(apercuCitation({ texte: "", piece_jointe: { type: "produit", id: 7, libelle: "Sac de riz 25kg" } }))
      .toBe("Sac de riz 25kg");
  });

  it("retombe sur le type quand le libelle manque", () => {
    expect(apercuCitation({ piece_jointe: { type: "credit", id: 3 } })).toBe("Crédit");
  });

  it("laisse le texte gagner quand il y en a un", () => {
    expect(apercuCitation({ texte: "Il en reste 12", piece_jointe: { type: "produit", id: 7, libelle: "Riz" } }))
      .toBe("Il en reste 12");
  });
});
