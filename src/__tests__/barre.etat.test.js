import { describe, it, expect } from "vitest";
import fs from "node:fs";

/* L'app est dessinée bord à bord (viewport-fit=cover). Tout écran qui se pose
   par-dessus les autres (position: fixed, inset: 0) doit donc réserver la
   hauteur de la barre d'état du téléphone, sinon son titre s'imprime SOUS
   l'heure et la batterie — c'est ce que montrait la photo de l'écran
   « Réglages » du 9 déc. 2026, où « Réglages » et « 09:07 » se chevauchaient.
   La variable --marge-haut existe et est éprouvée ; ces écrans l'ignoraient. */

const ECRANS = [
  "src/components/Compte.jsx",          // Réglages — celui de la photo
  "src/components/ImportStock.jsx",
  "src/components/RechercheGlobale.jsx",
  "src/components/Surveillance.jsx",
  "src/components/Onboarding.jsx",
  "src/components/Scanner.jsx",
  "src/components/Verrou.jsx",
];

describe("les écrans par-dessus réservent la barre d'état", () => {
  for (const f of ECRANS) {
    it(`${f.split("/").pop()} utilise --marge-haut`, () => {
      const src = fs.readFileSync(f, "utf8");
      expect(src.includes("position: \"fixed\", inset: 0")).toBe(true);
      expect(src, `${f} se pose en plein écran sans réserver la barre d'état`)
        .toContain("var(--marge-haut)");
    });
  }
});
