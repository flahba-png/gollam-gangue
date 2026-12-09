import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

/* Un bouton qui ne montre qu'une icône doit porter un nom. Sans lui, un
   vendeur voit une petite poubelle sans savoir ce qu'elle efface, et aucune
   aide vocale ne peut l'annoncer. Trouvé le 9 déc. 2026 : sept boutons
   d'action — dont trois suppressions — n'avaient aucun mot. */

const DOSSIER = "src/components";


/* Pour savoir si un bouton montre un mot, il faut separer ses ATTRIBUTS de
   son CONTENU. Deux versions de ce test se sont trompees avant celle-ci :
     - la premiere prenait la fleche d'un « onClick={() => ...} » pour du
       texte affiche, et ne detectait donc plus rien du tout ;
     - la seconde effacait tout le JavaScript, et jetait du meme coup les
       vrais libelles « {t("equipe")} » et « {p.nom} ».
   On lit donc la balise d'ouverture en comptant les accolades, puis on ne
   regarde que ce qui vient apres : le contenu reellement affiche. */
function contenuDuBouton(ligne) {
  const debut = ligne.indexOf("<button");
  if (debut === -1) return "";
  let profondeur = 0;
  for (let i = debut; i < ligne.length; i++) {
    const c = ligne[i];
    if (c === "{") profondeur++;
    else if (c === "}") profondeur--;
    else if (c === ">" && profondeur === 0) {
      const fin = ligne.indexOf("</button>", i);
      return ligne.slice(i + 1, fin === -1 ? ligne.length : fin);
    }
  }
  return "";
}

function texteVisibleDans(ligne) {
  const contenu = contenuDuBouton(ligne).replace(/<Icone[^>]*\/>/g, "");
  // Un « {quelque chose} » dans le contenu est un libelle affiche.
  if (/\{[^{}]*[A-Za-zÀ-ÿ][^{}]*\}/.test(contenu)) return true;
  return /[A-Za-zÀ-ÿ0-9]{3,}/.test(contenu.replace(/<[^>]*>/g, " "));
}

function boutonsIconeSansNom(fichier) {
  const lignes = fs.readFileSync(fichier, "utf8").split("\n");
  const fautes = [];
  lignes.forEach((l, i) => {
    if (!l.includes("<button")) return;
    if (l.includes("aria-label") || l.includes("title=")) return;
    if (!l.includes("<Icone")) return;
    if (!texteVisibleDans(l)) fautes.push(`${path.basename(fichier)}:${i + 1}`);
  });
  return fautes;
}

describe("les boutons à icône seule portent un nom", () => {
  const fichiers = fs.readdirSync(DOSSIER).filter(f => f.endsWith(".jsx"));
  it("aucun bouton d'action muet dans l'app", () => {
    const toutes = fichiers.flatMap(f => boutonsIconeSansNom(path.join(DOSSIER, f)));
    expect(toutes, `boutons sans nom :\n${toutes.join("\n")}`).toEqual([]);
  });
});
