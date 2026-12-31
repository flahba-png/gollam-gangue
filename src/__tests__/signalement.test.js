/* SIGNALER UN PROBLÈME — 31 décembre 2026.

   Il a un utilisateur qui se sert vraiment de Gollam et qui signale des
   défauts : la pastille des crédits, la liste à commander. Deux vrais
   écarts que ni les tests ni une revue de code n'auraient trouvés,
   parce que ce ne sont pas des bugs mais des écarts entre ce que
   l'application fait et ce qu'un commerçant attend.

   Ce qui manquait n'était pas un canal — son numéro est dans l'écran
   Compte depuis le début. C'était le CONTEXTE. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import {
  messageSignalement, nomEcran, versionServie, modeAffichage, idCourt,
} from "../signalement";

const lire = (f) => readFileSync(f, "utf8");

describe("LE MESSAGE PRÉ-REMPLI", () => {
  const base = { ecran: "transferts", boutiqueId: "a1b2c3d4-5678-90ab-cdef", version: "index-Bs7aGsqM", mode: "installée" };

  it("il porte les quatre faits qu'on devait demander au téléphone", () => {
    const m = messageSignalement(base);
    expect(m).toContain("Transferts");
    expect(m).toContain("index-Bs7aGsqM");
    expect(m).toContain("installée");
    expect(m).toContain("a1b2c3d4");
  });

  it("LA VERSION EST LÀ — c'est le fait le plus coûteux à ne pas avoir", () => {
    /* La PWA télécharge à la première ouverture et sert à la deuxième.
       Un commerçant qui n'a pas rouvert deux fois signale un défaut DÉJÀ
       CORRIGÉ, et on part chercher un bug qui n'existe plus. */
    expect(messageSignalement(base)).toMatch(/Version : index-/);
  });

  it("l'invitation à écrire est la DERNIÈRE ligne", () => {
    /* Pour qu'il tape juste à la suite, sans défiler ni se placer au
       milieu d'un texte déjà écrit. Sur un téléphone, un curseur à
       replacer suffit à faire abandonner. */
    const lignes = messageSignalement(base).split("\n");
    expect(lignes[lignes.length - 1]).toMatch(/Décris ici/);
  });

  it("et quand il a déjà écrit, l'invitation cède la place", () => {
    const m = messageSignalement({ ...base, description: "le stock ne descend pas" });
    expect(m).toContain("le stock ne descend pas");
    expect(m).not.toMatch(/Décris ici/);
  });
});

describe("CE QUI NE DOIT JAMAIS PARTIR", () => {
  /* Un message WhatsApp se transfère d'un téléphone à l'autre sans
     qu'on y pense, et il y a 21 boutiques dont les données ne regardent
     personne. */
  const complet = messageSignalement({
    ecran: "credits",
    boutiqueId: "a1b2c3d4-5678-90ab-cdef-111122223333",
    version: "index-X", mode: "navigateur",
  });

  it("L'IDENTIFIANT EST COUPÉ À 8 CARACTÈRES", () => {
    /* Assez pour retrouver la boutique dans l'écran Contrôle, et rien
       de plus. Même règle que les requêtes d'administration. */
    expect(complet).toContain("a1b2c3d4");
    expect(complet).not.toContain("5678-90ab");
    expect(idCourt("a1b2c3d4-5678")).toBe("a1b2c3d4");
  });

  it("aucun montant, aucun nom de client, aucun article", () => {
    expect(complet).not.toMatch(/FCFA|XOF|[0-9]{4,}/);
  });

  it("et l'écran l'annonce au commerçant avant qu'il envoie", () => {
    /* Il doit pouvoir savoir ce qui part sans avoir à lire le message.
       Et il le relit quand même : rien n'est envoyé sans son geste. */
    const src = lire("src/components/Compte.jsx");
    expect(src).toMatch(/Ce qui part/);
    expect(src).toMatch(/8 premiers caractères/);
    expect(src).toMatch(/Jamais/);
    expect(src).toMatch(/relis le message avant de l'envoyer/);
  });

  it("RIEN N'EST ENVOYÉ DANS SON DOS", () => {
    /* Le bouton ouvre WhatsApp avec le texte prêt. C'est le commerçant
       qui appuie sur envoyer. Aucune écriture en base, aucun appel
       réseau automatique. */
    const sig = lire("src/signalement.js");
    expect(sig).not.toMatch(/supabase|fetch\(|navigator\.sendBeacon/);
    const src = lire("src/components/Compte.jsx")
      .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    const i = src.indexOf("const signalerUnProbleme");
    expect(i).toBeGreaterThan(-1);
    expect(src.slice(i, i + 400)).toMatch(/envoyerWhatsApp\(ADMIN_WHATSAPP/);
  });
});

describe("LES NOMS QUE LE COMMERÇANT RECONNAÎT", () => {
  it("l'écran est nommé comme il le voit, pas comme le code l'appelle", () => {
    /* « bons_commande » dans un message ne lui dit rien, et il ne pourra
       pas confirmer que c'est bien là qu'il était. */
    expect(nomEcran("bons_commande")).toBe("Bons de commande");
    expect(nomEcran("dettes_fourn")).toBe("Dettes fournisseurs");
    expect(nomEcran("historique")).toBe("Rapports");
  });

  it("un écran inconnu ne fait pas disparaître le signalement", () => {
    /* Mieux vaut un identifiant brut qu'un message sans écran : le jour
       où un onglet est ajouté sans toucher à cette table, le
       signalement doit quand même partir. */
    expect(nomEcran("un_nouvel_ecran")).toBe("un_nouvel_ecran");
    expect(nomEcran(null)).toBe("—");
  });

  it("TOUS LES ONGLETS DE L'APPLICATION SONT NOMMÉS", () => {
    /* Sinon le commerçant reçoit un identifiant technique là où ses
       voisins reçoivent un nom. */
    const app = lire("src/App.jsx");
    const ids = [...app.matchAll(/ids: \[([^\]]+)\]/g)]
      .flatMap(m => [...m[1].matchAll(/"([a-z_]+)"/g)].map(x => x[1]));
    expect(ids.length).toBeGreaterThan(10);
    const sansNom = ids.filter(id => nomEcran(id) === id);
    expect(sansNom, `écrans sans nom lisible : ${sansNom.join(", ")}`).toEqual([]);
  });
});

describe("LA VERSION SE LIT SUR LA PAGE, PAS DANS UN NUMÉRO À LA MAIN", () => {
  const faire = (src) => ({ querySelector: () => (src ? { getAttribute: () => src } : null) });

  it("elle vient de l'empreinte du build", () => {
    /* Un numéro de version qu'on oublie d'incrémenter ment ; une
       empreinte de build ne ment jamais. Et c'est exactement ce qu'on
       compare au build local pour vérifier un déploiement. */
    expect(versionServie(faire("/assets/index-Bs7aGsqM.js"))).toBe("index-Bs7aGsqM");
  });

  it("et si on ne la trouve pas, le signalement part quand même", () => {
    /* Un contexte incomplet vaut mieux qu'un bouton qui plante. */
    expect(versionServie(faire(null))).toBe("inconnue");
    expect(versionServie(faire("/assets/autre-chose.js"))).toBe("inconnue");
    expect(() => versionServie({ querySelector: () => { throw new Error("x"); } })).not.toThrow();
  });

  it("installée ou dans le navigateur : la différence explique les « ça ne se met pas à jour »", () => {
    expect(modeAffichage({ navigator: { standalone: true } })).toBe("installée");
    expect(modeAffichage({ navigator: {}, matchMedia: () => ({ matches: true }) })).toBe("installée");
    expect(modeAffichage({ navigator: {}, matchMedia: () => ({ matches: false }) })).toBe("navigateur");
    expect(modeAffichage({})).toBe("navigateur");
  });
});

describe("LE BOUTON EST BRANCHÉ POUR DE VRAI", () => {
  it("l'écran du DESSOUS est rapporté, pas « Mon profil »", () => {
    /* Compte est un panneau par-dessus l'onglet, pas un onglet : sans
       ça, chaque signalement dirait « Mon profil » et le contexte ne
       servirait à rien. */
    expect(lire("src/App.jsx")).toMatch(/ecranActuel=\{onglet\}/);
    expect(lire("src/components/Compte.jsx")).toMatch(/ecranActuel = ""/);
  });

  it("et le bouton porte un libellé lisible à voix haute", () => {
    expect(lire("src/components/Compte.jsx")).toMatch(/aria-label="Signaler un problème par WhatsApp/);
  });
});
