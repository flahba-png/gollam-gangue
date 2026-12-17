import { describe, it, expect } from "vitest";
import fs from "node:fs";

/* LES EN-TÊTES DE SÉCURITÉ.

   Fichier public/_headers, lu par Cloudflare. Rien ne le protégeait : un
   fichier de configuration qu'aucun test ne regarde finit par être vidé
   lors d'un dépannage, et personne ne s'en aperçoit avant l'incident.

   La règle de contenu (CSP) a été ajoutée le 11 déc. 2026 après
   vérification dans un navigateur sur l'application construite : la page
   s'affiche, les scripts se chargent, les styles s'appliquent, le logo
   s'affiche, et l'appel à Supabase sort bien. Le seul échec observé — le
   service worker — se produit À L'IDENTIQUE sans la règle : il vient du
   serveur de test, pas d'elle. Témoin exécuté pour le prouver. */

const fichier = fs.readFileSync("public/_headers", "utf8");
const directive = (nom) => {
  const m = fichier.match(new RegExp(`^\\s*${nom}:\\s*(.+)$`, "m"));
  return m ? m[1].trim() : null;
};
const csp = directive("Content-Security-Policy") || "";
const regle = (nom) => {
  const m = csp.match(new RegExp(`(?:^|;)\\s*${nom}\\s+([^;]+)`));
  return m ? m[1].trim() : null;
};

describe("les cinq en-têtes d'origine sont toujours là", () => {
  it("HTTPS forcé, pour un commerçant sur un wifi de maquis", () => {
    expect(directive("Strict-Transport-Security")).toMatch(/max-age=\d{7,}/);
  });

  it("le navigateur ne devine pas les types", () => {
    expect(directive("X-Content-Type-Options")).toBe("nosniff");
  });

  it("Gollam ne peut pas être enfermé dans un cadre invisible", () => {
    // Sans cela, on affiche une page piège par-dessus et on fait cliquer
    // un commerçant connecté sans qu'il voie quoi.
    expect(directive("X-Frame-Options")).toBe("DENY");
    expect(regle("frame-ancestors")).toBe("'none'");
  });

  it("l'adresse des pages ne fuit pas vers les sites tiers", () => {
    expect(directive("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
  });

  it("caméra et micro pour Gollam seul, jamais la position", () => {
    const p = directive("Permissions-Policy") || "";
    expect(p).toContain("camera=(self)");
    expect(p).toContain("microphone=(self)");
    expect(p).toContain("geolocation=()");
  });
});

describe("la règle de contenu", () => {
  it("AUCUN script venu d'ailleurs ne s'exécute", () => {
    /* C'est le gain principal : la défense contre l'injection de code.
       Si une faille laissait passer du texte piégé dans un nom de
       produit ou un message, le navigateur refuserait de l'exécuter. */
    expect(regle("script-src")).toBe("'self'");
  });

  it("et surtout pas de 'unsafe-inline' sur les scripts", () => {
    // Ce seul mot annulerait toute la protection ci-dessus. La page
    // construite ne contient aucun script en ligne : c'est vérifiable.
    expect(regle("script-src")).not.toContain("unsafe-inline");
    expect(regle("script-src")).not.toContain("unsafe-eval");
  });

  it("la page construite n'a effectivement aucun script en ligne", () => {
    // Si un jour un script en ligne apparaît, la page casserait en
    // production. Mieux vaut l'apprendre ici.
    const html = fs.existsSync("dist/index.html") ? fs.readFileSync("dist/index.html", "utf8") : null;
    if (!html) return;  // pas de build sous la main : rien à vérifier
    const enLigne = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)]
      .filter(m => m[1].trim().length > 0);
    expect(enLigne, "un script en ligne casserait la page avec script-src 'self'").toHaveLength(0);
  });

  it("trois vieilles portes restent fermées", () => {
    expect(regle("object-src")).toBe("'none'");     // greffons
    expect(regle("base-uri")).toBe("'self'");       // détournement de l'adresse de base
    expect(regle("form-action")).toBe("'self'");    // formulaire renvoyé ailleurs
  });

  it("les styles en ligne restent permis, sinon l'app s'affiche nue", () => {
    // React pose ses styles en attribut sur chaque élément.
    expect(regle("style-src")).toContain("'unsafe-inline'");
  });

  it("les logos en data: et les images fabriquées en blob: passent", () => {
    const img = regle("img-src") || "";
    expect(img).toContain("data:");    // logos de boutique
    expect(img).toContain("blob:");    // image de document avant partage
  });

  it("le service worker de l'app hors-ligne est autorisé", () => {
    const w = regle("worker-src") || "";
    expect(w).toContain("'self'");
    expect(w).toContain("blob:");
  });

  it("la portée limitée est écrite noir sur blanc dans le fichier", () => {
    /* connect-src et media-src acceptent n'importe quelle adresse https,
       parce que l'écran Surveillance laisse le commerçant SAISIR
       lui-même l'adresse de sa caméra. Une règle qui casse une
       fonctionnalité finit retirée en urgence. Que ce soit documenté
       évite qu'on croie la protection plus large qu'elle n'est. */
    expect(regle("connect-src")).toContain("https:");
    expect(fichier.toLowerCase()).toContain("surveillance");
  });
});

/* LE CACHE DES FICHIERS.

   Trouvé le 17 déc. 2026 en vérifiant le site livré : Cloudflare renvoyait
   « max-age=0, must-revalidate » pour TOUT, faute de règle. Les fichiers dont
   le nom porte une empreinte (index-CiXk1-oR.js) étaient donc redemandés à
   chaque ouverture, alors qu'ils ne changent jamais — une modification produit
   un nouveau nom. De l'attente et des données achetées pour rien, payées sur
   un réseau de brousse.

   Les deux sens comptent, et le second est le plus dangereux : figer
   index.html ou sw.js bloquerait des commerçants sur une ancienne version,
   qu'on ne peut pas dépanner à distance. Ces tests gardent les deux. */
describe("Cache : figé là où c'est sûr, jamais là où ça bloque", () => {
  const blocDe = (chemin) => {
    const lignes = fichier.split("\n");
    const i = lignes.findIndex(l => l.trim() === chemin);
    if (i === -1) return null;
    /* On traverse les lignes VIDES : le bloc général sépare ses directives
       par des blancs, et s'arrêter au premier faisait lire un bout du bloc
       seulement — une règle ajoutée à la fin serait passée inaperçue.
       On s'arrête au chemin suivant, c'est-à-dire à la première ligne non
       vide qui ne commence pas par une espace. */
    const bloc = [];
    for (let j = i + 1; j < lignes.length; j++) {
      const l = lignes[j];
      if (l.trim() === "") continue;
      if (!l.startsWith(" ")) break;
      bloc.push(l.trim());
    }
    return bloc.join("\n");
  };

  it("les fichiers empreintés sont gardés un an", () => {
    const b = blocDe("/assets/*");
    expect(b, "aucune règle /assets/* dans public/_headers").toBeTruthy();
    expect(b).toMatch(/max-age=31536000/);
    expect(b).toMatch(/immutable/);
  });

  it("GARDE-FOU : index.html n'est jamais figé", () => {
    // C'est lui qui désigne les fichiers à charger. Figé, l'application
    // reste sur l'ancienne version pour toujours.
    const b = blocDe("/index.html") || "";
    expect(b).toMatch(/max-age=0/);
    expect(b).not.toMatch(/immutable/);
  });

  it("GARDE-FOU : le service worker n'est jamais figé", () => {
    // C'est lui qui commande le mode hors-ligne.
    const b = blocDe("/sw.js") || "";
    expect(b).toMatch(/max-age=0/);
    expect(b).not.toMatch(/immutable/);
  });

  it("GARDE-FOU : aucune règle générale ne fige tout le site", () => {
    /* Le piège qu'on peut tomber en voulant bien faire : poser le cache
       long sur /* au lieu de /assets/*. Tout serait figé, index.html
       compris, et plus aucune mise à jour n'atteindrait personne. */
    // On ne lit QUE les lignes Cache-Control : le bloc général contient
    // aussi Strict-Transport-Security, dont le max-age d'un an est voulu.
    const cache = (blocDe("/*") || "").split("\n")
      .filter(l => /^cache-control:/i.test(l)).join(" ");
    expect(cache).not.toMatch(/immutable/);
    expect(cache).not.toMatch(/max-age=(?!0\b)\d+/);
  });
});
