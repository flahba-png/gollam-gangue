import { describe, it, expect } from "vitest";
import fs from "node:fs";

/* Le bouton flottant « Nouvelle vente » recouvrait la zone d'écriture des
   messages : il s'affichait sur tous les écrans sauf la saisie. Signalé par
   le patron le 9 déc. 2026.

   La règle est maintenant une liste d'écrans AUTORISÉS, pas une liste
   d'interdits — sans quoi chaque écran ajouté plus tard hériterait du bouton
   par défaut et le problème reviendrait tout seul. Ce test garde ce choix. */

const src = fs.readFileSync("src/App.jsx", "utf8");

describe("le bouton flottant « Nouvelle vente »", () => {
  it("est défini par une liste d'écrans autorisés, pas par des exclusions", () => {
    expect(src, "la liste blanche doit exister").toContain("ECRANS_AVEC_BOUTON_VENTE");
    const ligne = src.split("\n").find(l => l.includes("const fabVente"));
    expect(ligne).toContain("ECRANS_AVEC_BOUTON_VENTE.includes(onglet)");
    expect(ligne, "plus d'exclusion « sauf la saisie » : c'était la règle fautive")
      .not.toContain('onglet !== "saisie"');
  });

  it("ne sort pas sur les écrans où l'on écrit", () => {
    const liste = src.match(/ECRANS_AVEC_BOUTON_VENTE\s*=\s*\[([^\]]*)\]/)[1];
    const autorises = liste.match(/"[a-z_]+"/g).map(s => s.replace(/"/g, ""));
    // Le chat a son champ de message collé en bas : c'est le cas signalé.
    for (const interdit of ["chat", "saisie", "inventaire", "caisse", "documents", "bons_commande", "transferts", "fournisseurs"]) {
      expect(autorises, `${interdit} ne doit pas porter le bouton flottant`).not.toContain(interdit);
    }
  });

  it("reste sur les écrans de consultation, où il fait gagner un geste", () => {
    const liste = src.match(/ECRANS_AVEC_BOUTON_VENTE\s*=\s*\[([^\]]*)\]/)[1];
    const autorises = liste.match(/"[a-z_]+"/g).map(s => s.replace(/"/g, ""));
    expect(autorises).toContain("dashboard");
    expect(autorises).toContain("stock");
    expect(autorises).toContain("credits");
  });

  it("chaque écran autorisé existe vraiment", () => {
    const liste = src.match(/ECRANS_AVEC_BOUTON_VENTE\s*=\s*\[([^\]]*)\]/)[1];
    const autorises = liste.match(/"[a-z_]+"/g).map(s => s.replace(/"/g, ""));
    const idsReels = [...src.matchAll(/\{ id: "([a-z_]+)"/g)].map(m => m[1]);
    for (const e of autorises) {
      expect(idsReels, `« ${e} » n'est l'identifiant d'aucun onglet — comme "accueil", qui n'a jamais existé`).toContain(e);
    }
  });
});

describe("la forme des deux boutons flottants", () => {
  const bloc = (apres) => src.slice(src.indexOf(apres), src.indexOf(apres) + 900);

  it("le bouton de vente est un petit cercle, pas une pastille large", () => {
    const b = bloc('onClick={() => setOnglet("saisie")} aria-label="Nouvelle vente"');
    expect(b, "cercle de 52px : il recouvre ce qu'il survole, donc il reste petit")
      .toMatch(/width: 52, height: 52, borderRadius: 999/);
    expect(b, "plus de libellé écrit : l'icône seule suffit et cache moins")
      .not.toContain("Nouvelle vente<");
  });

  it("le bouton de vente garde un nom, puisqu'il n'a plus de texte visible", () => {
    const b = bloc('onClick={() => setOnglet("saisie")}');
    expect(b).toContain('aria-label="Nouvelle vente"');
    expect(b).toContain('title="Nouvelle vente"');
  });

  it("le bouton du chat vise l'identifiant réel de l'accueil", () => {
    const ligne = src.split(String.fromCharCode(10)).find(l => l.includes("const fabChat"));
    expect(ligne, "« accueil » est le titre affiché, pas l'identifiant : ce bouton n'a jamais pu sortir")
      .not.toContain('onglet === "accueil"');
    expect(ligne).toContain('onglet === "dashboard"');
  });

  it("les deux cercles ne se posent pas au même endroit", () => {
    const vente = bloc('aria-label="Nouvelle vente"');
    const chat = bloc('onClick={() => setOnglet("chat")}');
    expect(vente, "le bouton de vente est centré").toContain('left: "50%"');
    expect(chat, "celui du chat tient le coin droit").toContain("right: 16");
  });
});
