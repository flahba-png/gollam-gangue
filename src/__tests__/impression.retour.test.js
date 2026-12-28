import { describe, it, expect, vi, afterEach } from "vitest";
import fs from "node:fs";
import { ouvrirImpression, barreRetour, stylesBarre, BLOQUEE, brancherBarre } from "../impression";

/* « Dans le suivi client, quand je tape sur l'état, ça donne un fichier
   PDF, mais il n'y a pas un bouton de retour. » — 11 déc. 2026.

   Ces écrans s'ouvrent dans une NOUVELLE FENÊTRE. Sur un téléphone, elle
   n'a pas de barre de navigation : sans bouton dedans, le commerçant est
   enfermé et doit fermer l'application pour en sortir. En pleine vente,
   c'est inacceptable. */

afterEach(() => vi.restoreAllMocks());

const fausseFenetre = () => {
  const ecrit = [];
  return {
    ecrit,
    doc: { write: (s) => ecrit.push(s), close: vi.fn() },
    get html() { return ecrit.join(""); },
  };
};
const brancher = (f) => {
  const w = { document: f.doc, focus: vi.fn(), print: vi.fn(), close: vi.fn() };
  vi.spyOn(window, "open").mockReturnValue(w);
  return w;
};

describe("la barre de retour", () => {
  it("contient un bouton qui ferme la fenêtre", () => {
    expect(barreRetour("Titre")).toContain('id="btn-retour"');
    expect(barreRetour("Titre")).toContain("← Retour");
  });

  it("propose aussi d'imprimer — c'est le commerçant qui décide", () => {
    expect(barreRetour("Titre")).toContain('id="btn-imprimer"');
  });

  it("NE MET AUCUN GESTIONNAIRE DANS L'ATTRIBUT", () => {
    /* LE DÉFAUT DU 28 DÉCEMBRE 2026, retourné en garde-fou.

       Ces boutons portaient onclick="window.print()". L'en-tête de
       sécurité du 11 décembre pose `script-src 'self'` SANS
       'unsafe-inline' ; une fenêtre about:blank hérite de cette
       politique ; le navigateur bloquait donc chaque gestionnaire. La
       fenêtre s'ouvrait, le reçu s'affichait, et plus rien ne
       répondait — douze boutons, cinq fichiers, dix-sept jours.

       Ce test échouait AVANT le correctif en exigeant l'inverse : il
       protégeait le défaut. Il le verrouille désormais. */
    const barre = barreRetour("Titre", true);
    expect(barre).not.toMatch(/onclick=/);
    expect(barre).not.toMatch(/on[a-z]+\s*=\s*["']/i);
    // Et les boutons ne soumettent aucun formulaire au passage.
    expect(barre).toContain('type="button"');
  });

  it("branche les trois boutons sur la vraie fenêtre", () => {
    /* Le remède : les gestionnaires sont attachés DEPUIS l'application,
       qui est du script autorisé, une fois la page écrite. */
    const clics = {};
    const faux = {
      close: vi.fn(), print: vi.fn(), focus: vi.fn(),
      document: {
        getElementById: (id) => ({
          addEventListener: (_e, fn) => { clics[id] = fn; },
          set disabled(_v) {}, set textContent(_v) {},
        }),
      },
    };
    expect(brancherBarre(faux)).toBe(true);
    clics["btn-retour"]();
    expect(faux.close).toHaveBeenCalled();
    clics["btn-imprimer"]();
    expect(faux.print).toHaveBeenCalled();
  });

  it("ne fait pas planter l'ouverture si la fenêtre est bizarre", () => {
    // Perdre la barre d'outils est fâcheux ; perdre le reçu entier
    // parce qu'on a voulu la brancher serait pire.
    expect(brancherBarre(null)).toBe(false);
    expect(brancherBarre({})).toBe(false);
    expect(brancherBarre({ document: {} })).toBe(false);
  });

  it("ne salit pas la feuille donnée au client", () => {
    expect(barreRetour("Titre")).toContain("noprint");
    expect(stylesBarre).toContain("@media print{.noprint{display:none!important}}");
  });

  it("reste visible quand on fait défiler", () => {
    expect(stylesBarre).toContain("position:sticky");
  });
});

describe("l'ouverture d'une page à imprimer", () => {
  it("écrit la barre AVANT le contenu", () => {
    const f = fausseFenetre(); brancher(f);
    ouvrirImpression({ titre: "État", corps: "<p>MON CONTENU</p>" });
    expect(f.html.indexOf("← Retour")).toBeLessThan(f.html.indexOf("MON CONTENU"));
  });

  it("n'imprime PAS toute seule", () => {
    /* L'état de compte lançait print() après 400 ms : sur téléphone, la
       boîte d'impression s'ouvrait par-dessus une fenêtre dont on ne
       pouvait pas sortir. Deux pièges l'un sur l'autre. */
    const f = fausseFenetre(); const w = brancher(f);
    ouvrirImpression({ titre: "État", corps: "x" });
    expect(w.print).not.toHaveBeenCalled();
  });

  it("s'adapte à un écran de téléphone", () => {
    const f = fausseFenetre(); brancher(f);
    ouvrirImpression({ titre: "État", corps: "x" });
    expect(f.html).toContain('name="viewport"');
  });

  it("si le navigateur bloque la fenêtre, on le dit au lieu de planter", () => {
    vi.spyOn(window, "open").mockReturnValue(null);
    expect(ouvrirImpression({ titre: "x", corps: "y" })).toBe(BLOQUEE);
  });

  it("une fenêtre sans document ne fait pas planter non plus", () => {
    vi.spyOn(window, "open").mockReturnValue({});
    expect(ouvrirImpression({ titre: "x", corps: "y" })).toBe(BLOQUEE);
  });
});

describe("AUCUN écran ne doit enfermer le commerçant", () => {
  /* Le vrai garde-fou : il interdit qu'un SEPTIÈME écran d'impression
     apparaisse un jour sans bouton de retour. C'est exactement comme ça
     que celui de l'état de compte était passé. */
  const fichiers = [
    "src/documents.js", "src/dossier.js", "src/rapport.js",
    "src/receipt.js", "src/analytics.js", "src/components/SuiviClient.jsx",
  ];

  for (const f of fichiers) {
    it(`${f.split("/").pop()} laisse sortir`, () => {
      const src = fs.readFileSync(f, "utf8");
      const sort = src.includes("window.close()") || src.includes("barreRetour") || src.includes("ouvrirImpression");
      expect(sort, `${f} ouvre une fenêtre sans moyen d'en sortir`).toBe(true);
    });
  }

  it("on n'a pas oublié un fichier dans cette liste", () => {
    // Si quelqu'un ajoute un window.open ailleurs, ce test le réclame ici.
    const tous = [];
    const parcourir = (d) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = `${d}/${e.name}`;
        if (e.isDirectory()) { if (e.name !== "__tests__") parcourir(p); }
        else if (/\.jsx?$/.test(e.name) && /window\.open\(\s*""/.test(fs.readFileSync(p, "utf8"))) tous.push(p);
      }
    };
    parcourir("src");
    const manquants = tous.filter(f => !fichiers.includes(f) && f !== "src/impression.js");
    expect(manquants, `écrans d'impression non surveillés : ${manquants.join(", ")}`).toEqual([]);
  });
});
