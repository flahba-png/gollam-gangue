/* LE GRAND ÉCRAN POUR CHOISIR SES ARTICLES.

   Demandé par le patron le 18 décembre 2026 : « si on clique dessus, ça
   ouvre un écran où tous les articles sont, en même temps on peut choisir
   et on peut rechercher », avec cette consigne — « il faut faire tout pour
   que les photos soient lisibles ».

   L'enjeu n'est pas décoratif. Le petit menu sous le champ est bridé en
   hauteur : pour y montrer plus d'articles, il fallait serrer les photos.
   Or ces photos existent POUR LE COMMERÇANT QUI NE LIT PAS. En plein
   écran on ne tranche plus entre grandes photos et nombre d'articles.

   Ce fichier vérifie trois choses : que la recherche trouve vraiment, que
   choisir plusieurs articles de suite compte juste, et que cet écran
   n'enregistre jamais rien lui-même. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import CatalogueArticles from "../components/CatalogueArticles";
import { grouperProduits, filtrerGroupes, vignetteDeGroupe } from "../catalogue";

const ARTICLES = [
  { id: 1, nom: "Chaîne de transmission", stock: 40, prix_vente: 3500 },
  { id: 2, nom: "Clé à bougie", stock: 7, prix_vente: 2000 },
  { id: 3, nom: "Démarreur", stock: 0, prix_vente: 18000 },
  { id: 4, nom: "Pneu 17", stock: 12, prix_vente: 8000, reference_oem: "MX-4410" },
];

/* Le haut-parleur n'apparaît que si le téléphone sait parler. On lui en
   donne un faux, sinon le bouton n'existe pas et le test ne prouve rien. */
beforeEach(() => {
  window.speechSynthesis = { speak: () => {}, cancel: () => {} };
  window.SpeechSynthesisUtterance = function (t) { this.text = t; this.lang = ""; this.rate = 1; };
});
afterEach(() => { delete window.speechSynthesis; delete window.SpeechSynthesisUtterance; });

const poser = (props = {}) => {
  const onAjouter = vi.fn();
  const onFermer = vi.fn();
  render(<CatalogueArticles produits={ARTICLES} vignettes={{}} panier={[]}
    onAjouter={onAjouter} onFermer={onFermer} {...props} />);
  return { onAjouter, onFermer, user: userEvent.setup() };
};

describe("la recherche ne doit pas buter sur les accents", () => {
  it("TAPER SANS ACCENT TROUVE QUAND MÊME", async () => {
    /* Le défaut trouvé en construisant l'écran, et il existait avant lui :
       « chaine » ne trouvait pas « Chaîne ». Sur un clavier de téléphone,
       en français, c'est fatal — personne ne tape les accents. */
    const g = grouperProduits(ARTICLES);
    expect(filtrerGroupes(g, "chaine").map(x => x.nom)).toEqual(["Chaîne de transmission"]);
    expect(filtrerGroupes(g, "cle").map(x => x.nom)).toEqual(["Clé à bougie"]);
    expect(filtrerGroupes(g, "demarreur").map(x => x.nom)).toEqual(["Démarreur"]);
  });

  it("ET TAPER AVEC ACCENT TROUVE AUSSI", () => {
    /* L'inverse compte autant : un commerçant a pu saisir ses articles
       sans accents, un autre en met en cherchant. */
    const g = grouperProduits([{ id: 9, nom: "Chaine simple", stock: 1, prix_vente: 10 }]);
    expect(filtrerGroupes(g, "chaîne").map(x => x.nom)).toEqual(["Chaine simple"]);
  });

  it("cherche aussi par référence constructeur", () => {
    // Le client arrive souvent avec une référence, pas avec un nom.
    const g = grouperProduits(ARTICLES);
    expect(filtrerGroupes(g, "mx-44").map(x => x.nom)).toEqual(["Pneu 17"]);
  });

  it("rassemble les lignes de stock du même nom et additionne", () => {
    const g = grouperProduits([
      { id: 1, nom: "Pneu 17", stock: 4, prix_vente: 8000 },
      { id: 2, nom: "pneu 17", stock: 6, prix_vente: 8000 },
    ]);
    expect(g).toHaveLength(1);
    expect(g[0].stockTotal).toBe(10);
    expect(g[0].ids).toEqual([1, 2]);
  });

  it("la vignette du groupe est celle du premier article qui en a une", () => {
    const g = { ids: [7, 8], id: 7 };
    expect(vignetteDeGroupe(g, { 8: "photo8" })).toBe("photo8");
    expect(vignetteDeGroupe(g, {})).toBe("");
  });

  it("LA VOIX EFFACE LA FRAPPE : un seul filtre à la fois", () => {
    /* Sinon le patron devrait deviner lequel des deux s'applique. */
    const g = grouperProduits(ARTICLES);
    const r = filtrerGroupes(g, "pneu", ["Démarreur"]);
    expect(r.map(x => x.nom)).toEqual(["Démarreur"]);
  });
});

describe("choisir plusieurs articles de suite", () => {
  it("toucher un article le désigne, sans rien enregistrer", async () => {
    const { onAjouter, user } = poser();
    await user.click(screen.getByLabelText("Ajouter Clé à bougie"));
    expect(onAjouter).toHaveBeenCalledTimes(1);
    expect(onAjouter.mock.calls[0][0].nom).toBe("Clé à bougie");
  });

  it("COMPTE CE QUI EST DÉJÀ PRIS, sinon on perd le fil", async () => {
    /* En touchant plusieurs articles de suite, sans ce compte on ne sait
       plus ce qu'on a mis. */
    poser({ panier: [{ produitId: 2, qte: 3, pu: 2000 }] });
    expect(screen.getByText("3")).toBeTruthy();
  });

  it("la barre du bas additionne le panier", () => {
    poser({ panier: [
      { produitId: 2, qte: 3, pu: 2000 },
      { produitId: 1, qte: 1, pu: 3500 },
    ] });
    expect(screen.getByText(/4 articles choisis/)).toBeTruthy();
    expect(screen.getByText(/9 500/)).toBeTruthy();
  });

  it("pas de barre du bas quand rien n'est choisi", () => {
    poser({ panier: [] });
    expect(screen.queryByText("Terminé")).toBeNull();
  });

  it("dit quand rien ne correspond, au lieu d'un écran vide", async () => {
    const { user } = poser();
    await user.type(screen.getByLabelText("Rechercher un article"), "zzzz");
    expect(screen.getByText(/Aucun article ne correspond/)).toBeTruthy();
  });
});

describe("cet écran ne sait qu'une chose : désigner un article", () => {
  it("IL N'ENREGISTRE RIEN ET NE TOUCHE À AUCUNE TABLE", () => {
    /* Le prix négocié, la remise, la quantité, le mode de paiement et
       l'enregistrement restent au panier de l'écran de saisie, qui est
       seul à savoir écrire une vente. Si ce fichier se met un jour à
       parler à la base, deux chemins pourront enregistrer une vente — et
       ils divergeront. */
    const s = readFileSync("src/components/CatalogueArticles.jsx", "utf8");
    expect(s).not.toMatch(/supabase/i);
    // Les vrais motifs d'écriture en base, pas des mots de commentaire.
    expect(s).not.toMatch(/\.from\(["'`]/);
    expect(s).not.toMatch(/\.(insert|update|upsert|delete)\(/);
  });

  it("le haut-parleur reste : l'écran est fait pour qui ne lit pas", () => {
    const s = readFileSync("src/components/CatalogueArticles.jsx", "utf8");
    expect(s).toMatch(/aUneVoix\(g\)/);
    expect(s).toMatch(/Écouter le nom de/);
  });

  it("ÉCOUTER N'AJOUTE PAS L'ARTICLE AU PANIER", async () => {
    /* Le haut-parleur est posé SUR la carte, qui est elle-même le bouton
       d'ajout. Sans arrêter la propagation, vouloir entendre le nom
       ajouterait l'article — exactement à celui qui s'en sert le plus.

       CE TEST TOUCHE LE BOUTON POUR DE VRAI. Une première version se
       contentait de chercher « stopPropagation » dans le fichier : elle
       le trouvait dans le gestionnaire clavier d'à côté et laissait
       passer la panne. Un garde qu'on peut tromper ne garde rien. */
    const { onAjouter, user } = poser();
    await user.click(screen.getByLabelText("Écouter le nom de Clé à bougie"));
    expect(onAjouter).not.toHaveBeenCalled();
  });

  it("LES DEUX ÉCRANS CHERCHENT PAREIL : une seule vérité", () => {
    /* Deux copies du tri et du filtre dériveraient, et le même mot ne
       donnerait plus les mêmes articles d'un écran à l'autre. */
    const cat = readFileSync("src/components/CatalogueArticles.jsx", "utf8");
    const sel = readFileSync("src/components/ProduitSelect.jsx", "utf8");
    for (const s of [cat, sel]) {
      expect(s).toMatch(/from "\.\.\/catalogue"/);
      // Plus de copie locale du regroupement.
      expect(s).not.toMatch(/g\.stockTotal \+= p\.stock/);
    }
  });

  it("VALIDER FERME, ET NE TOUCHE PAS À L'HISTORIQUE", async () => {
    /* Le défaut du 19 déc. 2026, signalé par le patron : « on clique sur
       terminer et puis c'est fini, ça revient dans l'accueil ». La vente
       entière disparaissait, panier compris.

       La cause : cet écran empilait sa propre entrée d'historique puis
       reculait d'un cran. Or Gollam tient déjà un compteur unique des
       panneaux ouverts (retour.js) qui pose les entrées lui-même. Reculer
       dans son dos lui faisait voir la couche « onglet » comme la plus
       haute, et il faisait ce qu'on lui demande alors : revenir à l'écran
       précédent, l'accueil.

       Le catalogue ne doit donc PLUS JAMAIS toucher à l'historique. On le
       vérifie en comportement, pas en lisant le texte du fichier : un appel
       ailleurs dans le code passerait sous un garde textuel. */
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    const avant = vi.spyOn(window.history, "pushState").mockImplementation(() => {});
    const go = vi.spyOn(window.history, "go").mockImplementation(() => {});
    try {
      const { onFermer, user } = poser({ panier: [{ produitId: 2, qte: 1, pu: 2000 }] });
      await user.click(screen.getByRole("button", { name: /^valider$/i }));
      /* Le mot compte : « Terminé » se lisait comme « je m'en vais », et
         sortir peut vouloir dire annuler pour qui lit mal. */
      expect(onFermer).toHaveBeenCalled();
      expect(back).not.toHaveBeenCalled();
      expect(avant).not.toHaveBeenCalled();
      expect(go).not.toHaveBeenCalled();
    } finally { back.mockRestore(); avant.mockRestore(); go.mockRestore(); }
  });

  it("la flèche de retour ferme aussi, sans toucher à l'historique", async () => {
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    const avant = vi.spyOn(window.history, "pushState").mockImplementation(() => {});
    try {
      const { onFermer, user } = poser();
      await user.click(screen.getByLabelText("Revenir à la saisie"));
      expect(onFermer).toHaveBeenCalled();
      expect(back).not.toHaveBeenCalled();
      expect(avant).not.toHaveBeenCalled();
    } finally { back.mockRestore(); avant.mockRestore(); }
  });

  it("UN SEUL GARDIEN DE L'HISTORIQUE DANS TOUTE L'APPLICATION", () => {
    /* retour.js est le seul endroit qui a le droit d'empiler ou de dépiler.
       Deux autorités sur l'historique, c'est la garantie qu'il devienne
       faux — c'est exactement ce qui est arrivé. */
    const cat = readFileSync("src/components/CatalogueArticles.jsx", "utf8");
    expect(cat).not.toMatch(/history/);
  });

  it("le catalogue s'inscrit lui-même comme couche", () => {
    /* Première réparation : l'écran de vente déclarait le catalogue à sa
       place. Ça marchait, mais il fallait y penser dans CHAQUE écran qui
       ouvre le catalogue — et c'est précisément l'oubli qui a causé le
       défaut. Il s'inscrit donc depuis son propre fichier : la vente et la
       réception de stock sont couvertes d'un coup. Le détail du mécanisme
       est tenu par couches.test.jsx. */
    const cat = readFileSync("src/components/CatalogueArticles.jsx", "utf8");
    expect(cat).toMatch(/useCouche\(/);
    const app = readFileSync("src/App.jsx", "utf8");
    expect(app).toMatch(/usePileCouches\(\)/);
    expect(app).toMatch(/ContexteCouches\.Provider/);
  });

  it("l'écran de saisie ouvre bien le catalogue", () => {
    const s = readFileSync("src/components/SaisieForm.jsx", "utf8");
    expect(s).toMatch(/import CatalogueArticles from "\.\/CatalogueArticles"/);
    expect(s).toMatch(/setCatalogueOuvert\(true\)/);
    /* L'article choisi part bien au panier — et le comportement, lui, est
       vérifié en vrai dans saisie.test.jsx. Ici on tient seulement le
       câblage. */
    expect(s).toMatch(/ajouterAuPanier\(p, 1\)/);
    // La confirmation reste lisible après la fermeture du catalogue.
    expect(s).toMatch(/msgOk\(`\$\{p\.nom\} ajouté`\)/);
  });
});

describe("détrompeurs : rendre l'erreur visible avant qu'elle coûte", () => {
  it("LES FAMILLES RÉDUISENT LE CATALOGUE SANS ÉCRIRE UN MOT", async () => {
    /* C'est le point pour celui qui lit mal : un seul toucher, pas de
       clavier. Repris de GESTA+, qui le fait bien. */
    const { user } = poser({ produits: [
      { id: 1, nom: "Huile Shell 1L", stock: 9, prix_vente: 4500, categorie: "Huile" },
      { id: 2, nom: "Huile Raas 1L", stock: 5, prix_vente: 2000, categorie: "Huile" },
      { id: 3, nom: "Piston CD110", stock: 3, prix_vente: 20000, categorie: "Moteur" },
    ] });
    await user.click(screen.getByRole("button", { name: /^Moteur/ }));
    expect(screen.getByLabelText("Ajouter Piston CD110")).toBeTruthy();
    expect(screen.queryByLabelText("Ajouter Huile Raas 1L")).toBeNull();
  });

  it("le nombre d'articles est écrit sur chaque famille", () => {
    poser({ produits: [
      { id: 1, nom: "Huile A", stock: 1, prix_vente: 1, categorie: "Huile" },
      { id: 2, nom: "Huile B", stock: 1, prix_vente: 1, categorie: "Huile" },
      { id: 3, nom: "Piston", stock: 1, prix_vente: 1, categorie: "Moteur" },
    ] });
    expect(screen.getByRole("button", { name: /^Huile 2$/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Tous 3$/ })).toBeTruthy();
  });

  it("AUCUNE FAMILLE REMPLIE : PAS DE RANGÉE MORTE", async () => {
    /* Ce qui rend la chose sans risque pour les treize commerçants
       actuels : celui qui n'a jamais rempli la catégorie ne voit
       strictement aucun changement. */
    poser({ produits: [{ id: 1, nom: "Pneu", stock: 2, prix_vente: 8000 }] });
    expect(screen.queryByRole("button", { name: /^Tous/ })).toBeNull();
  });

  it("PARLER ROUVRE TOUT LE CATALOGUE", () => {
    /* Celui qui dit le nom d'un article le veut, où qu'il soit rangé.
       Le laisser dans une famille ouverte lui répondrait « rien trouvé »
       alors que l'article existe. */
    const s = readFileSync("src/components/CatalogueArticles.jsx", "utf8");
    const i = s.indexOf("const entendu =");
    expect(s.slice(i, i + 900)).toMatch(/setFamille\(""\)/);
  });

  it("un prix à 0 F est signalé, mais n'empêche pas d'enregistrer", () => {
    /* On prévient, on ne bloque pas : donner un article ou casser un prix
       sont de vraies décisions de commerçant. Choix du patron. */
    const s = readFileSync("src/components/SaisieForm.jsx", "utf8");
    expect(s).toMatch(/panier\.some\(l => \(l\.pu \|\| 0\) === 0\)/);
    expect(s).toMatch(/Tu peux quand même enregistrer/);
    /* Et le message dit la vérité : quand le total entier vaut 0,
       l'application refuse déjà la vente — l'annoncer évite au
       commerçant de chercher un bouton qui restera gris. */
    expect(s).toMatch(/Tant que le total vaut 0, l'enregistrement reste impossible/);
    expect(s).toMatch(/totalPanier > 0\s*\n?\s*\? "Tu peux quand même enregistrer\."/);
    // Le bouton d'enregistrement ne doit pas dépendre du prix.
    const i = s.indexOf("const off =");
    expect(s.slice(i, i + 300)).not.toMatch(/pu \|\| 0\) === 0/);
  });

  it("LE MÊME ARTICLE DEUX FOIS NE FAIT QU'UNE LIGNE", () => {
    /* GESTA+ laisse la même huile apparaître deux fois dans un ticket.
       Gollam fusionne et additionne la quantité — comportement qui
       existait sans test, on le verrouille. */
    const s = readFileSync("src/components/SaisieForm.jsx", "utf8");
    /* ON LIT TOUTE LA FONCTION, PAS 900 CARACTÈRES.

       Première version : une tranche de longueur fixe depuis le début de
       la fonction. Le 22 déc. 2026, un commentaire ajouté en tête a poussé
       la ligne cherchée hors de la fenêtre, et le test a échoué alors que
       le code était juste. Un garde qui saute sur un commentaire fait
       perdre du temps et apprend à ignorer les échecs. On borne donc sur
       la fonction suivante. */
    const i = s.indexOf("const ajouterAuPanier");
    const fin = s.indexOf("const retirerLigne", i);
    expect(i).toBeGreaterThan(-1);
    expect(fin).toBeGreaterThan(i);
    const corps = s.slice(i, fin);
    expect(corps).toMatch(/findIndex\(l => l\.produitId === p\.id\)/);
    expect(corps).toMatch(/qte: copie\[i\]\.qte \+ q/);
  });
});

/* ========================================================================
   LES BARRES DU TÉLÉPHONE

   Un écran en `fixed inset: 0` commence derrière l'heure, la batterie et le
   réseau, et finit derrière les boutons d'Android. Tout le reste de l'app
   s'en protège depuis le 7 déc. 2026 avec --marge-haut / --marge-bas ; ce
   nouvel écran, lui, avait été écrit sans — vu sur le téléphone du patron le
   19 déc. 2026. Le garde est au niveau du fichier : jsdom n'applique pas
   env(safe-area-inset-*), donc aucun rendu ne pourrait l'attraper.
   ======================================================================== */
describe("Le catalogue reste à l'écart des barres du téléphone", () => {
  const src = readFileSync("src/components/CatalogueArticles.jsx", "utf8");

  it("laisse la place de la barre de statut au-dessus de la recherche", () => {
    expect(src).toMatch(/paddingTop:\s*"calc\([^"]*var\(--marge-haut\)\)"/);
  });

  it("laisse la place des boutons du téléphone en bas", () => {
    expect(src).toMatch(/var\(--marge-bas\)/);
  });
});

describe("LA GRILLE S'ADAPTE À LA LARGEUR DE L'ÉCRAN", () => {
  /* Signalé par le patron le 22 déc. 2026 : « dans l'ordinateur, la
     manière dont les articles s'affichent, c'est vilain, parce que la
     photo des articles, trop grande ».

     La grille était figée à deux colonnes. Sur un téléphone c'est le bon
     choix. Sur un écran d'ordinateur, chaque carte prenait la moitié de
     la fenêtre et la photo, carrée, suivait. */

  it("ELLE N'EST PLUS FIGÉE À DEUX COLONNES", () => {
    const s = readFileSync("src/components/CatalogueArticles.jsx", "utf8");
    expect(s).toMatch(/gridTemplateColumns: "repeat\(auto-fill, minmax\(\d+px, 1fr\)\)"/);
    expect(s).not.toMatch(/gridTemplateColumns: "1fr 1fr"/);
  });

  it("ET LE MINIMUM GARDE DEUX COLONNES SUR UN TÉLÉPHONE", () => {
    /* 342 px utiles sur un écran de 375 px. Une seule colonne doublerait
       la longueur du catalogue ; trois rétréciraient le NOM, et c'est le
       nom qui évite de vendre le mauvais article. */
    const s = readFileSync("src/components/CatalogueArticles.jsx", "utf8");
    const min = Number(s.match(/minmax\((\d+)px, 1fr\)/)[1]);
    const gap = Number(s.match(/minmax\(\d+px, 1fr\)\)", gap: (\d+)/)[1]);
    expect(Math.floor((342 + gap) / (min + gap))).toBe(2);
  });
});

describe("LA PHOTO RÉTRÉCIT, PAS LA CARTE", () => {
  /* Le patron, le 22 déc. 2026, après une première tentative à trois
     colonnes étroites : « je parle des cartes plus petites, mais pas
     plus petites au niveau que tu crois ».

     Il avait raison. Rétrécir la carte rétrécit le nom, et ses articles
     s'appellent « BATTERIE PLAQUE CONAR 12V » : sur une colonne étroite,
     deux voisins deviennent indistinguables et on vend le mauvais.
     C'est la photo qui faisait les deux tiers de la carte. */

  const SRC = () => readFileSync("src/components/CatalogueArticles.jsx", "utf8");

  it("LA VIGNETTE A UNE TAILLE FIXE, elle ne prend plus toute la largeur", () => {
    const s = SRC();
    expect(s).toMatch(/width: 52, height: 52, objectFit: "cover"/);
    expect(s).not.toMatch(/width: "100%", aspectRatio: "1 \/ 1"/);
  });

  it("ET ELLE NE S'ÉCRASE PAS quand le nom est long", () => {
    /* Sans flexShrink: 0, un nom de trois lignes comprime la photo en
       un trait illisible — et c'est la photo qui sert au vendeur qui
       lit mal. */
    const s = SRC();
    /* Les DEUX cas : la photo, et le carré gris de l'article sans photo. */
    expect(s).toMatch(/width: 52, height: 52, objectFit: "cover", borderRadius: 7,\s*display: "block", flexShrink: 0/);
    expect(s).toMatch(/width: 52, height: 52, borderRadius: 7, background: C\.surface2, flexShrink: 0/);
  });

  it("LE NOM GARDE SA TAILLE ET GAGNE UNE LIGNE", () => {
    /* La règle de lisibilité interdit moins de 11 px ; on ne descend pas
       le nom pour gagner de la place, on prend celle de la photo. */
    const s = SRC();
    expect(s).toMatch(/color: C\.text, fontSize: 13, lineHeight: 1\.22/);
    expect(s).toMatch(/WebkitLineClamp: 3/);
  });

  it("le prix et le stock restent lisibles", () => {
    const s = SRC();
    expect(s).toMatch(/fontSize: 14, fontWeight: "bold", color: C\.green/);
    expect(s).toMatch(/\{rupture \? "rupture" : `stock \$\{g\.stockTotal\}`\}/);
  });

  it("et la pastille « déjà pris » reste visible sur la carte raccourcie", () => {
    /* Elle était posée sur la grande photo ; sans la déplacer, elle
       serait tombée dans le vide. */
    const s = SRC();
    expect(s).toMatch(/position: "absolute", top: 7, right: 7/);
  });
});

describe("AGRANDIR LA PHOTO D'UN ARTICLE", () => {
  /* Le patron, le 23 déc. 2026, après le passage à la vignette de 52 px :
     « comme ça, on doit pouvoir visualiser l'article ou bien ».

     La question était juste. Une liste compacte où l'on n'identifie plus
     rien ne vaut pas mieux qu'une liste trop longue — on aurait échangé
     un défaut contre un autre. */

  /* Les articles de la suite n'ont pas de photo : sans vignette, il n'y
     a pas de bouton d'agrandissement, et le test ne prouverait rien. */
  const PHOTO = "data:image/png;base64,iVBORw0KGgo=";
  const avecPhoto = (props = {}) => poser({ vignettes: { 1: PHOTO }, ...props });
  const toucherPhoto = (user) => user.click(screen.getByLabelText(/Agrandir la photo de/));

  it("TOUCHER LA PHOTO L'AGRANDIT", async () => {
    const { user } = avecPhoto();
    await toucherPhoto(user);
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("ET N'AJOUTE PAS L'ARTICLE AU PANIER", async () => {
    /* Hésiter sur un article ne doit pas l'acheter. C'est un geste
       séparé, comme le haut-parleur juste à côté. */
    const { onAjouter, user } = avecPhoto();
    await toucherPhoto(user);
    expect(onAjouter).not.toHaveBeenCalled();
  });

  it("l'écran nomme l'article, son prix et son stock", async () => {
    const { user } = avecPhoto();
    const bouton = screen.getByLabelText(/Agrandir la photo de/);
    const nom = bouton.getAttribute("aria-label").replace(/^Agrandir la photo de /, "");
    await user.click(bouton);
    const boite = screen.getByRole("dialog");
    expect(boite.textContent).toContain(nom);
    expect(boite.textContent).toMatch(/stock|rupture/i);
  });

  it("ON PEUT AJOUTER DEPUIS L'AGRANDISSEMENT", async () => {
    /* Sinon il faudrait fermer, retrouver la carte dans la grille et
       toucher à nouveau — trois gestes pour un seul besoin. */
    const { onAjouter, user } = avecPhoto();
    await toucherPhoto(user);
    const boite = screen.getByRole("dialog");
    await user.click(within(boite).getByText("Ajouter"));
    expect(onAjouter).toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("et « Fermer » ne met rien au panier", async () => {
    const { onAjouter, user } = avecPhoto();
    await toucherPhoto(user);
    await user.click(within(screen.getByRole("dialog")).getByText("Fermer"));
    expect(onAjouter).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("ON AGRANDIT LA VIGNETTE, SANS ALLER CHERCHER LA PHOTO PLEINE", () => {
    /* Une requête et quelques centaines de kilo-octets à chaque
       hésitation, sur une connexion qui se paie au mégaoctet et qui
       tombe. La vignette fait 320 px : à 300 px à l'écran elle suffit,
       et l'agrandissement marche hors ligne. */
    const s = readFileSync("src/components/CatalogueArticles.jsx", "utf8");
    expect(s).toMatch(/src=\{vignetteDeGroupe\(agrandi, vignettes\)\}/);
    expect(s).not.toMatch(/from\("produits"\)/);
  });
});
