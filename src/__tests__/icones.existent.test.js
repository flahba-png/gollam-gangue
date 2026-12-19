/* DÉTROMPEUR : UNE ICÔNE QUI N'EXISTE PAS NE DOIT PAS POUVOIR ÊTRE ÉCRITE.

   Principe demandé par le patron le 19 décembre 2026 : rendre l'erreur
   impossible, ou visible tout de suite, plutôt que de compter sur
   l'attention de celui qui travaille.

   Ce fichier est né d'une vraie bévue. En écrivant le grand écran de
   choix d'articles, deux noms d'icônes ont été inventés — « son » et
   « sonOn » — qui n'existent nulle part. Rien n'a protesté : ni le
   compilateur, ni l'analyse du code, ni les tests. Le bouton serait
   simplement resté vide sur le téléphone des commerçants, et il aurait
   fallu le voir à l'œil pour s'en apercevoir.

   Maintenant, un nom inventé fait sauter ce test. */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const fichiers = (dir) => readdirSync(dir).flatMap(f => {
  const p = join(dir, f);
  if (statSync(p).isDirectory()) return f === "__tests__" ? [] : fichiers(p);
  return /\.jsx?$/.test(f) ? [p] : [];
});

describe("détrompeur : les icônes écrites existent vraiment", () => {
  it("AUCUN NOM D'ICÔNE INVENTÉ DANS TOUT LE CODE", () => {
    const source = readFileSync("src/icones.jsx", "utf8");

    /* Les icônes sont déclarées dans une table « nom: Composant ». On en
       relève les clés, puis on compare à tout ce que le code écrit. */
    const connues = new Set(
      [...source.matchAll(/(?:^|[{,\s])([a-zA-Z][a-zA-Z0-9_]*)\s*:\s*[A-Z]/g)]
        .map(m => m[1]));
    expect(connues.size).toBeGreaterThan(20); // le relevé a bien marché

    const inventes = [];
    for (const f of fichiers("src")) {
      const s = readFileSync(f, "utf8");
      /* On ne juge que les noms ÉCRITS EN TOUTES LETTRES. Un nom calculé
         (nom={x ? "a" : "b"}) donne deux littéraux, tous deux attrapés ;
         un nom venant d'une variable échappe, et c'est assumé. */
      for (const m of s.matchAll(/\bnom=\{?"([a-zA-Z][a-zA-Z0-9_]*)"/g)) {
        if (!connues.has(m[1])) inventes.push(`${f} → « ${m[1]} »`);
      }
    }

    expect(inventes, `Icônes inexistantes :\n${inventes.join("\n")}`).toEqual([]);
  });
});
