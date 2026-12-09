import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

// Taille minimale acceptable à l'écran. En dessous de 11 px, un commerçant
// de 50 ans ne lit plus rien sur un téléphone, surtout dehors au soleil.
const MINIMUM = 11;

const fichiers = [];
const parcourir = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== "__tests__") parcourir(p); }
    else if (/\.jsx?$/.test(e.name)) fichiers.push(p);
  }
};
parcourir("src");

describe("Rien d'écrit ne doit descendre sous 11 px", () => {
  it("aucun fontSize trop petit dans le code de l'application", () => {
    const fautifs = [];
    for (const f of fichiers) {
      const lignes = fs.readFileSync(f, "utf8").split("\n");
      lignes.forEach((l, i) => {
        const m = [...l.matchAll(/fontSize:\s*(\d+)\b/g)];
        for (const x of m) {
          if (Number(x[1]) < MINIMUM) fautifs.push(`${f}:${i + 1} → ${x[1]}px`);
        }
      });
    }
    expect(fautifs).toEqual([]);
  });
});
