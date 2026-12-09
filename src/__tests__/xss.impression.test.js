import { describe, it, expect } from "vitest";
import fs from "node:fs";
import { esc, escImage } from "../securite";

/* Reçus, factures, devis, rapports et dossiers bancaires sont construits en
   assemblant du HTML à la main, puis écrits dans une fenêtre d'impression —
   au même domaine que l'app, donc avec accès à la session du patron.

   Le danger n'est pas théorique : le NOM DU CLIENT est tapé par les vendeurs
   à chaque vente. C'est l'entrée la moins fiable de toute l'app. Un nom
   contenant <img src=x onerror="..."> s'exécutait dans le navigateur du
   patron dès qu'il imprimait l'état de compte de ce client.
   Trouvé le 9 déc. 2026 : SuiviClient, analytics, rapport, dossier et
   documents laissaient passer des valeurs saisies sans les échapper. */

const PIEGE = `<img src=x onerror="alert(1)">`;

describe("l'échappement fait vraiment son travail", () => {
  it("neutralise une balise, pas seulement les chevrons", () => {
    const sortie = esc(PIEGE);
    expect(sortie).not.toContain("<img");
    expect(sortie).not.toContain("onerror=\"");
    expect(sortie).toContain("&lt;img");
  });

  it("refuse une URL d'image qui n'est pas une vraie image", () => {
    expect(escImage("javascript:alert(1)")).toBe("");
    expect(escImage("data:text/html;base64,PHNjcmlwdD4=")).toBe("");
    expect(escImage("data:image/png;base64,iVBORw0KGgo=")).toBe("data:image/png;base64,iVBORw0KGgo=");
  });
});


// Ne garde que ce qui est réellement écrit dans la page : pour un ternaire,
// les deux branches, jamais la condition. On neutralise d'abord « ?. » et
// « ?? », qui ne sont pas des ternaires.
function partiesAffichees(expr) {
  const net = expr.replace(/\?\./g, "@@").replace(/\?\?/g, "##");
  const q = net.indexOf("?");
  if (q === -1) return expr;
  return net.slice(q + 1).replace(/@@/g, "?.").replace(/##/g, "??");
}

describe("aucune valeur saisie ne part dans du HTML sans échappement", () => {
  const GENERATEURS = [
    "src/receipt.js", "src/rapport.js", "src/documents.js",
    "src/dossier.js", "src/analytics.js", "src/components/SuiviClient.jsx",
  ];
  // Les champs réellement tapés par un humain, du moins fiable au plus.
  const CHAMPS = /\b(clientSel|client|boutique)\s*[?.]\.?\s*(nom|ville|siege|rccm|ncc|phone|telephone|adresse|client)\b/;

  for (const f of GENERATEURS) {
    it(`${f.split("/").pop()} échappe les champs saisis`, () => {
      const lignes = fs.readFileSync(f, "utf8").split("\n");
      const fautes = [];
      lignes.forEach((l, i) => {
        if (!l.includes("<") || !l.includes("${")) return;   // pas du HTML
        const morceaux = l.match(/\$\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/g) || [];
        for (const m of morceaux) {
          if (m.includes("esc(") || m.includes("escHtml(") || m.includes("escImage(")) continue;
          // Dans « condition ? affiché : affiché », seules les deux branches
          // arrivent dans la page. Un champ qui ne sert qu'à décider d'afficher
          // un séparateur ne sort jamais : ce n'est pas une faille.
          if (CHAMPS.test(partiesAffichees(m))) fautes.push(`${f}:${i + 1} → ${m.slice(0, 70)}`);
        }
      });
      expect(fautes, `valeur saisie insérée sans esc() :\n${fautes.join("\n")}`).toEqual([]);
    });
  }
});
