import { describe, it, expect } from "vitest";
import fs from "node:fs";
import { LIBELLE_DOC, PLURIEL_DOC, imprimerDocument } from "../documents";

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

describe("les totaux ne se répètent plus sur le papier", () => {
  /* Photo d'un bon de vente imprimé chez ETS N'DIAYE & FILS :
     « Sous-total 8 496 F · Total HT 8 496 F · TOTAL 8 496 F » — trois
     fois le même nombre. Sans remise, un sous-total ne dit rien de plus
     que le total ; sans TVA, un « total HT » n'a pas de sens, et il est
     contradictoire sur un document qui ne peut pas justifier de
     déduction de TVA.

     On lit le HTML réellement écrit dans la fenêtre : une assertion sur
     le code source ne dirait pas ce que le client reçoit. */

  const imprimer = (doc) => {
    let html = "";
    const faux = {
      document: { write: (h) => { html += h; }, close: () => {}, getElementById: () => null },
      focus: () => {}, print: () => {},
    };
    const ouvrir = globalThis.window?.open;
    globalThis.window.open = () => faux;
    try {
      imprimerDocument(doc, { nom: "Ets Démo" });
    } finally {
      globalThis.window.open = ouvrir;
    }
    return html;
  };

  const SIMPLE = {
    type: "facture", numero: "FAC-0002", date: "11/12/2026", client: "Client",
    lignes: [{ nom: "BOUGIE", qte: 1, pu: 496 }, { nom: "PNEU", qte: 1, pu: 8000 }],
    total_ht: 8496, total_ttc: 8496,
  };

  it("sans remise ni TVA : le TOTAL seul", () => {
    const html = imprimer(SIMPLE);
    expect(html).toContain("TOTAL");
    expect(html, "le sous-total répète le total").not.toContain("Sous-total");
    expect(html, "un « total HT » sans TVA ne veut rien dire").not.toContain("Total HT");
  });

  it("avec une remise, le sous-total reprend son sens", () => {
    const html = imprimer({ ...SIMPLE, remise: 1000 });
    expect(html).toContain("Sous-total");
    expect(html).toContain("Remise");
  });

  it("avec de la TVA, le total HT reprend le sien", () => {
    const html = imprimer({ ...SIMPLE, taux_tva: 18, total_ttc: 10025 });
    expect(html).toContain("Total HT");
    expect(html).toContain("TVA (18%)");
    expect(html).toContain("TOTAL TTC");
  });

  it("le papier et l'image montrent la même chose au même client", () => {
    // Les deux règles vivent dans deux fichiers : elles doivent rester
    // alignées, sinon le client reçoit deux documents différents.
    const image = fs.readFileSync("src/imageDocument.js", "utf8");
    expect(src).toMatch(/doc\.remise > 0 \?/);
    expect(image).toMatch(/if \(remise > 0\)/);
    expect(src).toMatch(/doc\.taux_tva > 0 \?/);
    expect(image).toMatch(/if \(tva > 0\)/);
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

  /* LE PLURIEL S'ÉCRIT, IL NE SE FABRIQUE PAS.

     Le titre de la liste collait un « S » à la fin du libellé. L'écran
     affichait « DEVISS », « BON DE VENTES » et « BON DE LIVRAISONS ». En
     français le S va sur « bons », et « devis » ne bouge pas.

     Ce n'est pas qu'une faute de frappe : c'est le titre que le commerçant a
     sous les yeux quand il tourne son téléphone vers un client. */
  it("les pluriels sont écrits, pas fabriqués avec un S", () => {
    expect(PLURIEL_DOC.devis).toBe("DEVIS");
    expect(PLURIEL_DOC.facture).toBe("BONS DE VENTE");
    expect(PLURIEL_DOC.bon_livraison).toBe("BONS DE LIVRAISON");
  });

  it("aucun pluriel n'est le libellé suivi d'un S", () => {
    for (const cle of Object.keys(LIBELLE_DOC)) {
      expect(PLURIEL_DOC[cle]).not.toBe(LIBELLE_DOC[cle] + "S");
    }
  });

  it("l'écran n'ajoute plus de S au libellé", () => {
    const src = fs.readFileSync("src/components/Documents.jsx", "utf8");
    expect(src).not.toContain("LIBELLE_DOC[type]}S");
  });
});
