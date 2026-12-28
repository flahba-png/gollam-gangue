/* UN BOUTON DOIT MONTRER QUELQUE CHOSE.

   Trouvé en revérifiant tous les coins, le 18 déc. 2026. Le passage des
   emojis aux icônes a effacé le libellé de DEUX boutons sans rien mettre à
   la place — ils sont partis en production le matin même :

     · « 📦 Réceptionner » sur chaque bon de commande : un rectangle bleu vide.
     · « 🔄 C'est fait, vérifier » sur l'écran d'accueil d'un employé qui
       n'a pas encore de boutique. C'était le pire : c'est le TOUT PREMIER
       écran d'un nouvel employé, et le bouton qui le fait avancer. Vide, il
       restait bloqué là sans comprendre.

   boutons.nommes couvre les boutons MUETS pour un lecteur d'écran. Celui-ci
   couvre l'autre moitié du problème : rien à voir à l'œil. Un aria-label ne
   suffit pas ici — le commerçant regarde son écran.

   On balaie les fichiers plutôt que de monter les écrans : un écran oublié
   est précisément le cas qui nous a échappé. */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const fichiersJsx = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name);
  if (e.isDirectory()) return e.name === "__tests__" ? [] : fichiersJsx(p);
  return e.name.endsWith(".jsx") ? [p] : [];
});

// Contenu entre le « > » qui ferme la balise ouvrante et </button>.
const contenusDeBoutons = (txt) => {
  const out = [];
  for (const m of txt.matchAll(/<button\b/g)) {
    let i = m.index + 7, prof = 0, q = null;
    while (i < txt.length) {
      const c = txt[i];
      if (q) { if (c === q && txt[i - 1] !== "\\") q = null; }
      else if (c === '"' || c === "'" || c === "`") q = c;
      else if ("{[(".includes(c)) prof++;
      else if ("}])".includes(c)) prof--;
      else if (c === ">" && prof === 0) break;
      i++;
    }
    if (i >= txt.length || txt[i - 1] === "/") continue;     // auto-fermante
    const fin = txt.indexOf("</button>", i);
    if (fin < 0) continue;
    out.push({ ligne: txt.slice(0, m.index).split("\n").length, contenu: txt.slice(i + 1, fin) });
  }
  return out;
};

describe("aucun bouton ne part sans rien à l'intérieur", () => {
  it("chaque <button> montre un texte, une icône ou un symbole", () => {
    const vides = [];
    for (const f of fichiersJsx("src")) {
      const txt = fs.readFileSync(f, "utf8");
      for (const { ligne, contenu } of contenusDeBoutons(txt)) {
        // Visible = lettre, chiffre, balise, expression, ou symbole imprimable
        // (× ⋮ ✕ ＋ ‹ sont du contenu : c'est ce que l'œil voit).
        if (!/\S/.test(contenu)) vides.push(`${f}:${ligne}`);
      }
    }
    expect(vides).toEqual([]);
  });

  it("RÉGRESSION : les deux boutons effacés par le passage aux icônes sont revenus", () => {
    const bon = fs.readFileSync("src/components/BonsCommande.jsx", "utf8");
    expect(bon).toMatch(/Réceptionner/);
    const premiere = fs.readFileSync("src/components/PremiereBoutique.jsx", "utf8");
    expect(premiere).toMatch(/C'est fait, vérifier/);
  });
});

describe("aucune icône ne retombe en silence sur l'icône par défaut", () => {
  it("chaque nom passé à <Icone> ou <Pastille> existe au catalogue", () => {
    /* ICONES[nom] || Package : un nom inconnu affiche un carton sans que rien
       ne prévienne. C'est ainsi qu'une faute de frappe survit à la relecture
       ET aux tests d'écran, puisque quelque chose s'affiche. */
    const registre = fs.readFileSync("src/icones.jsx", "utf8");
    const connus = new Set([...registre.matchAll(/(\w+):\s*[A-Z]\w*/g)].map(m => m[1]));
    const manquants = [];
    for (const f of fichiersJsx("src")) {
      const txt = fs.readFileSync(f, "utf8");
      for (const m of txt.matchAll(/<(?:Icone|Pastille)\s[^>]*nom="([^"]+)"/g)) {
        if (!connus.has(m[1])) manquants.push(`${f} → "${m[1]}"`);
      }
    }
    expect(manquants).toEqual([]);
  });
});

/* LES TROIS CORRECTIONS D'App.jsx, VERROUILLÉES SUR LE CODE.

   App.jsx ne se monte pas dans un test sans toute l'application. Ces
   invariants-là sont donc gardés comme celui de l'annulation : on lit le
   source. C'est plus faible qu'un test de comportement, mais ça empêche la
   régression silencieuse, qui est exactement ce qui s'est produit ici. */
describe("App.jsx : les écritures de stock ne repartent pas en silence", () => {
  const src = () => fs.readFileSync("src/App.jsx", "utf8");

  it("le RETOUR lit l'échec de la réintégration du stock", () => {
    const i = src().indexOf("const retourRates = []");
    expect(i).toBeGreaterThan(-1);
    const bloc = src().slice(i, i + 1400);
    expect(bloc).toMatch(/const\s*\{\s*error:\s*eStock\s*\}/);
    expect(bloc).toMatch(/retourRates\.push/);
  });

  it("et le message final ne dit « stock réintégré » que si c'est vrai", () => {
    /* L'avertissement sur les dettes non réduites était posé puis ÉCRASÉ
       par le message de succès : le commerçant ne le voyait jamais. */
    const i = src().indexOf("const soucis = [");
    expect(i).toBeGreaterThan(-1);
    const bloc = src().slice(i, i + 700);
    expect(bloc).toMatch(/fichesRatees/);
    expect(bloc).toMatch(/retourRates/);
    expect(bloc).toMatch(/stock réintégré/);
    // Un seul setStatut : plus d'avertissement écrasé.
    expect(bloc.match(/setStatut\(/g) || []).toHaveLength(1);
  });

  it("la SUPPRESSION d'un mouvement nomme les articles dont le stock a résisté", () => {
    const s = src();
    const i = s.indexOf("const stockRates = []");
    expect(i).toBeGreaterThan(-1);
    /* Les quatre réajustements (transfert, vente, retour, ajout) sont
       couverts, et chacun rapporte DEUX pannes depuis le 28 déc. 2026 :
       l'échec d'écriture, comme avant, ET l'échec de LECTURE — un nom
       porté par deux articles faisait sauter la correction en silence
       (voir src/articleParNom.js). D'où huit signalements pour quatre
       sites. */
    const bloc = s.slice(i, s.indexOf("setStatut(stockRates.length"));
    expect((bloc.match(/stockRates\.push/g) || []).length).toBe(8);
    // Et plus aucun site ne se contente d'un « if (p) » muet.
    expect(bloc).not.toMatch(/maybeSingle\(\);\s*\n\s*if \(p\) \{/);
    expect((bloc.match(/raisonIntrouvable\(/g) || []).length).toBe(4);
  });

  it("l'adresse e-mail est échappée avant de réclamer une invitation", () => {
    /* « _ » est un joker d'un caractère en base : sans échappement,
       jean_dupont@… correspondait aussi à jeanXdupont@…, et cette ligne
       rattache un compte à une équipe. */
    expect(src()).toMatch(/\.ilike\("email",\s*echapperLike\(/);
  });
});

/* LES VERROUS CONTRE LE DOUBLE ENREGISTREMENT.

   Trouvés au balayage complet. Trois endroits écrivaient de l'argent ou du
   stock sans rien qui empêche un second passage pendant le premier. Gardés
   sur le source, faute de pouvoir reproduire un double appui simultané de
   façon fiable dans un test. */
describe("rien ne s'enregistre deux fois", () => {
  const lire = (f) => fs.readFileSync(f, "utf8");

  it("la synchronisation hors-ligne ne peut pas repartir sur elle-même", () => {
    /* Sur un réseau qui clignote, « enLigne » bascule plusieurs fois et
       l'effet se redéclenche. Deux passages lisaient la MÊME file — rien
       n'en est retiré tant que le premier attend — donc la même vente
       partait deux fois et la recette du jour la comptait deux fois. */
    const src = lire("src/App.jsx");
    expect(src).toMatch(/const synchroEnCours = useRef\(false\)/);
    const i = src.indexOf("const flushOutbox = useCallback");
    const bloc = src.slice(i, i + 400);
    // Le verrou existe, et il se teste AVANT de lire la file.
    const iVerrou = bloc.indexOf("synchroEnCours.current) return");
    const iFile = bloc.indexOf("lireOutbox()");
    expect(iVerrou).toBeGreaterThan(-1);
    expect(iFile).toBeGreaterThan(-1);
    expect(iVerrou).toBeLessThan(iFile);
    // Et il se lève quoi qu'il arrive.
    expect(src.slice(i, i + 2500)).toMatch(/finally\s*\{[\s\S]*?synchroEnCours\.current = false/);
  });

  it("le carnet des crédits bloque un second encaissement de la même fiche", () => {
    const src = lire("src/components/Credits.jsx");
    expect(src).toMatch(/useRef/);
    expect(src).toMatch(/encaissementsEnCours\.current\.has\(creditId\)\) return/);
    expect(src).toMatch(/finally\s*\{[\s\S]*?encaissementsEnCours\.current\.delete\(creditId\)/);
  });

  it("la fiche client bloque un second encaissement", () => {
    const src = lire("src/components/SuiviClient.jsx");
    expect(src).toMatch(/const encaissementEnCours = useRef\(false\)/);
    expect(src).toMatch(/encaissementEnCours\.current\) return/);
    expect(src).toMatch(/finally\s*\{[\s\S]*?encaissementEnCours\.current = false/);
  });

  it("deux articles ne peuvent pas porter le même nom", () => {
    /* Onze endroits retrouvent un article PAR SON NOM en exigeant une seule
       ligne. Avec un doublon, la réception crée un article fantôme au lieu
       d'ajouter au stock. */
    const src = lire("src/components/Stock.jsx");
    expect(src).toMatch(/const dejaPris = produits\.find/);
    expect(src).toMatch(/p\.id !== editId/);       // on ne se compare pas à soi-même
    expect(src).toMatch(/s'appelle déjà/);
  });
});
