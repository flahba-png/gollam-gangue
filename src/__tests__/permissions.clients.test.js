/* DEUX PERMISSIONS AJOUTÉES LE 23 DÉC. 2026.

   Le patron a demandé si l'équipe devait se limiter à « vendeur » et
   « gérant ». La réponse était non — mais pas par manque de RÔLES : par
   manque de CLÉS. Deux gestes n'étaient encadrés par rien.

   1. MODIFIER OU SUPPRIMER UN CLIENT. Renommer un client réécrit son nom
      dans les crédits, les documents, les notes et tout l'historique.
      Qui peut renommer peut changer QUI DOIT DE L'ARGENT. Aucune
      permission ne l'encadrait : tout vendeur pouvait le faire.

   2. ÉMETTRE ET ENCAISSER UN DOCUMENT. L'écran était ouvert à tous les
      vendeurs, et depuis l'encaissement en plusieurs fois, un vendeur
      peut marquer de l'argent comme reçu.

   CRÉER un client reste libre : c'est le geste de tous les jours, il
   n'efface rien, et le bloquer gênerait la boutique sans rien protéger. */
import { describe, it, expect } from "vitest";
import {
  permsDe, PERMS_VENDEUR, PERMS_GERANT, TOUTES_PERMS, CATEGORIES_PERMS,
} from "../permissions";

describe("Les deux nouvelles clés existent", () => {
  it("et sont proposées dans le formulaire d'employé", () => {
    /* Une permission absente du formulaire est une permission que le
       patron ne peut pas donner : elle resterait fermée pour toujours. */
    expect(TOUTES_PERMS).toContain("clients_modifier");
    expect(TOUTES_PERMS).toContain("documents_emettre");
    const labels = CATEGORIES_PERMS.flatMap(c => c.perms.map(p => p.label)).join(" | ");
    expect(labels).toMatch(/Modifier ou supprimer un client/);
    expect(labels).toMatch(/Émettre et encaisser/);
  });

  it("le gérant les a toutes les deux", () => {
    expect(PERMS_GERANT.clients_modifier).toBe(true);
    expect(PERMS_GERANT.documents_emettre).toBe(true);
  });
});

describe("Ce que le vendeur a par défaut", () => {
  it("IL NE PEUT PLUS MODIFIER UN CLIENT — et c'est un changement", () => {
    /* Il le pouvait avant, sans qu'aucune clé ne l'encadre. C'est le
       seul comportement que cette journée retire à quelqu'un, et c'est
       voulu : le carnet de crédits ne se réécrit pas à la volée. */
    expect(PERMS_VENDEUR.clients_modifier).toBe(false);
  });

  it("MAIS IL ÉMET TOUJOURS DES BONS", () => {
    /* Mettre cette clé à faux leur retirerait d'un coup, au
       déploiement, une capacité dont la boutique dépend tous les jours.
       Le patron la décoche personne par personne s'il le veut. */
    expect(PERMS_VENDEUR.documents_emettre).toBe(true);
  });
});

describe("Les permissions sur mesure continuent de primer", () => {
  it("le patron peut rendre la clé des clients à qui il veut", () => {
    const p = permsDe({ role: "vendeur", permissions: { clients_modifier: true } });
    expect(p.clients_modifier).toBe(true);
    expect(p.prix_achat_voir).toBe(false);   // le reste du modèle tient
  });

  it("et retirer l'émission de bons à un vendeur", () => {
    const p = permsDe({ role: "vendeur", permissions: { documents_emettre: false } });
    expect(p.documents_emettre).toBe(false);
  });

  it("UN EMPLOYÉ ENREGISTRÉ AVANT CE JOUR N'A PAS LES NOUVELLES CLÉS EN BASE", () => {
    /* Son objet `permissions` ne contient pas les nouveaux identifiants.
       Le modèle de rôle doit alors décider — sinon la clé vaudrait
       `undefined`, donc faux, et les vendeurs perdraient l'émission de
       bons sans que personne l'ait voulu. */
    const ancien = permsDe({
      role: "vendeur",
      permissions: { stock_modifier: true, credit_accorder: true },
    });
    expect(ancien.documents_emettre).toBe(true);
    expect(ancien.clients_modifier).toBe(false);
    expect(ancien.stock_modifier).toBe(true);
  });

  it("le propriétaire a tout, quoi qu'il arrive", () => {
    const p = permsDe({ estOwner: true, role: "vendeur", permissions: { clients_modifier: false } });
    expect(p.clients_modifier).toBe(true);
  });
});
