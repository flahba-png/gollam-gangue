import { describe, it, expect } from "vitest";
import fs from "node:fs";
import { LIBELLE_DOC } from "../documents";

/* LE MOT « FACTURE » NE DOIT JAMAIS S'IMPRIMER.

   Depuis décembre 2025 en Côte d'Ivoire, seule une Facture Normalisée
   Électronique — certifiée par la plateforme de la DGI, porteuse de son
   QR code — a valeur légale. Gollam ne s'y raccorde pas encore.

   Un document qui s'annoncerait « FACTURE » laisserait croire au
   commerçant qu'il est en règle alors qu'il ne l'est pas. D'après les
   notes du projet : 100 000 F d'amende par facture. Un commerçant qui en
   sort dix dans la semaine ne s'en relève pas.

   Le 11 déc. 2026, l'avertissement imprimé en bas de page a été retiré à
   la demande du patron — il répondait à une question que sa clientèle ne
   pose pas. CE TITRE EST DONC DEVENU LE SEUL GARDE-FOU. Il n'était
   protégé par aucun test : ces tests comblent ce trou.

   L'identifiant en base reste "facture" : le renommer casserait tous les
   documents déjà enregistrés. C'est l'AFFICHAGE qui doit mentir, pas la
   base. */

const src = fs.readFileSync("src/documents.js", "utf8");

describe("le titre imprimé protège le commerçant", () => {
  it("un document de vente s'intitule BON DE VENTE", () => {
    expect(LIBELLE_DOC.facture).toBe("BON DE VENTE");
  });

  it("aucun libellé affiché ne contient le mot « facture »", () => {
    for (const [cle, libelle] of Object.entries(LIBELLE_DOC)) {
      expect(libelle.toLowerCase(), `le libellé de « ${cle} » annonce une facture`)
        .not.toContain("facture");
    }
  });

  it("les trois types de documents ont chacun leur libellé", () => {
    // Un type sans libellé retombe sur « DOCUMENT » : un papier anonyme
    // remis à un client.
    expect(LIBELLE_DOC.devis).toBe("DEVIS");
    expect(LIBELLE_DOC.bon_livraison).toBe("BON DE LIVRAISON");
    expect(Object.keys(LIBELLE_DOC)).toHaveLength(3);
  });

  it("l'identifiant en base reste « facture », lui", () => {
    // Le renommer casserait tous les documents déjà enregistrés chez les
    // 13 commerçants.
    expect(Object.keys(LIBELLE_DOC)).toContain("facture");
  });

  it("le mot FACTURE en majuscules n'apparaît nulle part dans le document", () => {
    /* Garde-fou large : un titre, un en-tête, une étiquette de colonne
       ou un pied de page qui le réintroduirait serait attrapé ici. */
    const sansCommentaires = src
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    expect(sansCommentaires, "le mot FACTURE est réapparu dans le document imprimé")
      .not.toContain("FACTURE");
  });
});

describe("l'avertissement retiré l'est vraiment", () => {
  it("plus de mention FNE imprimée", () => {
    expect(src).not.toContain("MENTION_FNE");
  });

  it("mais la raison du choix reste écrite dans le fichier", () => {
    // Pour que personne ne réintroduise « FACTURE » en croyant bien faire.
    expect(src).toContain("BON DE VENTE");
    expect(src.toLowerCase()).toContain("amende");
  });
});
