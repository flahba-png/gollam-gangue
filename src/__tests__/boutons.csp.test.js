/* AUCUN BOUTON NE PORTE SON CODE DANS SON ATTRIBUT.
   28 décembre 2026.

   L'en-tête de sécurité posé le 11 décembre contient `script-src
   'self'` sans 'unsafe-inline' — c'est lui qui empêche un script
   étranger de s'exécuter chez les 21 commerçants, et on n'y touche pas.
   Conséquence : un gestionnaire écrit dans l'attribut (onclick="…") est
   du script en ligne, donc bloqué.

   Les fenêtres d'impression sont ouvertes par window.open("", "_blank"),
   donc en about:blank, et une page about:blank HÉRITE de la politique de
   celle qui l'ouvre. Douze boutons dans cinq fichiers sont restés morts
   dix-sept jours : la fenêtre s'ouvrait, le reçu s'affichait, et
   « Retour », « WhatsApp » et « Imprimer » ne répondaient pas.

   Rien ne pouvait le montrer en développement — le serveur de Vite ne
   pose pas cet en-tête. D'où ce test, qui relit le code source : c'est
   le seul endroit où le défaut est visible sans un vrai navigateur
   derrière un vrai en-tête. */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const racine = process.cwd();
const lire = (f) => fs.readFileSync(path.join(racine, f), "utf8");

const fichiersSources = () => {
  const sortie = [];
  const parcourir = (rel) => {
    for (const e of fs.readdirSync(path.join(racine, rel), { withFileTypes: true })) {
      const sous = `${rel}/${e.name}`;
      if (e.isDirectory()) {
        if (e.name === "__tests__" || e.name === "node_modules") continue;
        parcourir(sous);
      } else if (/\.(js|jsx)$/.test(e.name)) {
        sortie.push(sous);
      }
    }
  };
  parcourir("src");
  return sortie;
};

/* On enlève les commentaires AVANT de chercher : le code qui explique le
   défaut en cite forcément la forme fautive, et un garde-fou qui se
   déclenche sur sa propre explication finit par être désactivé. */
const sansCommentaires = (src) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("le script en ligne est banni du code", () => {
  const sources = fichiersSources();

  it("trouve bien les fichiers à surveiller", () => {
    // Si le parcours casse, le test passerait en ne regardant rien.
    expect(sources.length).toBeGreaterThan(50);
    expect(sources).toContain("src/impression.js");
    expect(sources).toContain("src/receipt.js");
  });

  it("aucun gestionnaire dans un attribut, nulle part", () => {
    const coupables = [];
    for (const f of sources) {
      const code = sansCommentaires(lire(f));
      // on<quelque chose>= suivi d'un guillemet : la forme bloquée.
      const m = code.match(/\son[a-z]+\s*=\s*["'][^"']*["']/gi);
      if (m) coupables.push(`${f} → ${m.join(", ")}`);
    }
    expect(coupables).toEqual([]);
  });

  it("les cinq fenêtres d'impression branchent leur barre", () => {
    /* Sans ce test, retirer les onclick suffirait à faire passer le
       précédent — et les boutons seraient muets au lieu d'être bloqués.
       Le défaut serait le même pour le commerçant. */
    for (const f of ["src/impression.js", "src/documents.js", "src/dossier.js",
                     "src/rapport.js", "src/receipt.js"]) {
      expect(lire(f), `${f} ne branche pas sa barre`).toMatch(/brancherBarre\(/);
    }
  });

  it("une fenêtre refusée ne fait planter aucune des cinq", () => {
    // Le téléphone refuse souvent les fenêtres surgissantes. La ligne
    // qui suit window.open ne doit jamais s'exécuter dans ce cas.
    for (const f of ["src/impression.js", "src/documents.js", "src/dossier.js",
                     "src/rapport.js", "src/receipt.js", "src/analytics.js"]) {
      expect(lire(f), `${f} ne vérifie pas que la fenêtre s'est ouverte`)
        .toMatch(/if \(!w \|\| !w\.document.*\) return BLOQUEE;/);
    }
  });
});
