/* UN COMPOSANT UTILISÉ SANS ÊTRE IMPORTÉ FAIT PLANTER L'ÉCRAN.

   En modernisant Stats.jsx j'ai posé treize <Icone> sans ajouter l'import.
   ESLint n'a rien dit — la configuration de ce projet ne signale pas les
   composants JSX inconnus. L'écran Statistiques aurait planté à l'ouverture,
   chez les treize commerçants, et rien ne l'aurait annoncé avant.

   Les tests d'écran ne couvrent pas tous les écrans ; ce contrôle-ci les
   couvre tous d'un coup, et il coûte une lecture de fichiers. */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const fichiersJsx = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
  const p = path.join(dir, e.name);
  if (e.isDirectory()) return e.name === "__tests__" ? [] : fichiersJsx(p);
  return e.name.endsWith(".jsx") ? [p] : [];
});

describe("tout composant partagé posé dans un écran y est importé", () => {
  it("Icone est importée partout où elle est utilisée", () => {
    const fautifs = fichiersJsx("src").filter(f => {
      if (f.endsWith("icones.jsx")) return false; // c'est là qu'elle est définie
      const src = fs.readFileSync(f, "utf8");
      if (!src.includes("<Icone")) return false;
      return !/import\s*\{[^}]*\bIcone\b[^}]*\}\s*from\s*["'].*icones/.test(src);
    });
    expect(fautifs).toEqual([]);
  });

  it("Pastille est importée partout où elle est utilisée", () => {
    const fautifs = fichiersJsx("src").filter(f => {
      if (f.endsWith("icones.jsx")) return false;
      const src = fs.readFileSync(f, "utf8");
      if (!src.includes("<Pastille")) return false;
      return !/import\s*\{[^}]*\bPastille\b[^}]*\}\s*from\s*["'].*icones/.test(src);
    });
    expect(fautifs).toEqual([]);
  });
});
