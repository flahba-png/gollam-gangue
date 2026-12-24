/* LES DOCUMENTS EN CARTES COLORÉES — 24 décembre 2026.

   Le patron, après avoir comparé au logiciel qu'il veut remplacer :
   « leur liste de factures en carte avec le logo de l'entreprise
   tamponné sur chacune, avec les informations — si c'est livré, si c'est
   en attente », puis « leurs cartes sont un peu plus petites et c'est
   plus moderne. Et le statut du document, c'est par couleur DE LA CARTE.
   Si c'est un devis, blanc ; si c'est impayé, rouge. »

   CE N'EST PAS QUE DU STYLE. La première question devant un document
   n'est jamais « quel numéro ? », c'est « est-ce que c'est payé ? ». Un
   fond coloré répond sans qu'on lise. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/* Sans les commentaires : un garde qui les lit punit le fait
   d'expliquer — leçon apprise trois fois ce mois-ci. */
const S = readFileSync("src/components/Documents.jsx", "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

describe("La couleur porte le statut", () => {
  it("LA CARTE ENTIÈRE EST TEINTÉE, pas seulement un liseré", () => {
    expect(S).toMatch(/background: teinteStatut\(d\.statut\)/);
  });

  it("UN DEVIS EN ATTENTE RESTE NEUTRE", () => {
    /* L'exemple du patron. Et il a raison au-delà du goût : colorer ce
       qui ne demande aucune action habitue l'œil à ignorer les
       couleurs, et le jour où une facture passe en rouge elle se noie
       dans un écran déjà bariolé. */
    expect(S).toMatch(/s === "en_attente" \? C\.surface2/);
  });

  it("UNE TEINTE, PAS UN APLAT", () => {
    /* 8 % d'opacité. Un aplat saturé obligerait à écrire en blanc, et
       le montant deviendrait moins lisible qu'avant : on aurait embelli
       en abîmant. */
    expect(S).toMatch(/\.c \+ "14"/);
  });

  it("ET LE MOT RESTE ÉCRIT", () => {
    /* La couleur ne porte JAMAIS l'information toute seule. Un homme
       sur douze confond le rouge et le vert. */
    expect(S).toMatch(/badgeStatut\(d\.statut\)/);
  });
});

describe("Le tampon", () => {
  it("C'EST LE LOGO DE SA BOUTIQUE, JAMAIS CELUI DE GOLLAM", () => {
    /* Le document appartient à son entreprise. Même règle que
       receipt.js, où un commerçant sans logo voyait la marque de son
       logiciel s'imprimer à la place de la sienne. */
    expect(S).toMatch(/escImage\(boutique\?\.logo\)/);
    expect(S).not.toMatch(/gollam/i);
  });

  it("IL N'AVALE PAS LES CLICS", () => {
    /* Sans ça, il recouvrirait les boutons PDF et WhatsApp : la carte
       serait jolie et inutilisable. */
    expect(S).toMatch(/pointerEvents: "none"/);
  });

  it("IL EST À DROITE, LÀ OÙ LE TEXTE NE VA PAS", () => {
    /* Centré derrière le texte, il fallait le descendre à 10 % pour
       qu'il ne gêne pas — on le voyait à peine. Le concurrent le pose à
       DROITE : il peut donc être franc. Le problème n'était pas
       l'opacité, c'était la place. */
    /* 24 décembre : ce garde épinglait `width: "46%"` et
       `opacity: 0.22` au caractère près. Le patron a demandé un logo
       plus grand, et le test est tombé sur un réglage parfaitement
       légitime. Un garde qui punit le réglage finit par être supprimé,
       et on perd l'intention avec lui.

       Alors on vérifie l'intention, pas le chiffre : ancré À DROITE,
       il laisse la gauche au texte, et il reste un filigrane. */
    expect(S).toMatch(/position: "absolute", top: 0, right: 0,/);

    const largeur = Number(S.match(/right: 0,[^}]*?width: "(\d+)%"/)[1]);
    expect(largeur).toBeGreaterThanOrEqual(40);
    expect(largeur).toBeLessThanOrEqual(70);   // au-delà, il passe sous le texte

    const opacite = Number(S.match(/pointerEvents: "none", opacity: ([\d.]+)/)[1]);
    expect(opacite).toBeGreaterThan(0.15);     // en dessous, on ne le voit pas
    expect(opacite).toBeLessThan(0.40);        // au-dessus, il gêne la lecture
  });

  it("EN VUE GLOBALE, IL DIT LA BOUTIQUE DE LA LIGNE", () => {
    /* Sinon chaque carte portait « TOU » — le repli sur l'objet
       fabriqué « Toutes les boutiques ». Un tampon identique partout
       n'apprend rien. */
    expect(S).toMatch(/estGlobal \? nomsBoutiques\[String\(d\.boutique_id\)\] : boutique\?\.nom/);
  });

  it("il est invisible pour un lecteur d'écran", () => {
    expect(S).toMatch(/aria-hidden="true"/);
  });
});

describe("La mise en page, d'après le concurrent", () => {
  it("LE CLIENT EST LE PLUS GROS TEXTE DE LA CARTE", () => {
    /* 4ᵉ passe. Le patron m'a demandé de reconnaître que la carte du
       concurrent est plus propre et de travailler avec. Elle l'est :
       chez eux le NOM DU CLIENT domine, le numéro est pâle au-dessus.
       On cherche un papier par son client, pas par son numéro.

       Moi j'avais mis l'étiquette du TYPE en couleur tout en haut —
       l'endroit le plus voyant — pour une information qu'on connaît
       déjà, puisqu'on est dans l'onglet de ce type. */
    expect(S).toMatch(/fontSize: TAILLES\.texte \+ 2, fontWeight: 800[\s\S]{0,160}\{d\.client\}/);
  });

  it("UNE PASTILLE COLLE AU MONTANT", () => {
    /* L'œil attrape le chiffre et son état d'un seul coup. Décorative :
       le mot est écrit plus bas, un lecteur d'écran l'ignore. */
    expect(S).toMatch(/ICONE_STATUT\(d\.statut\)/);
  });

  it("LE MONTANT EST À DROITE, EN GROS", () => {
    /* L'œil descend une colonne de montants alignés à droite sans lire
       le reste. Avant, le montant était noyé au milieu du texte, à la
       même taille que le nom du client. */
    /* L'ÉTIQUETTE DU TYPE à gauche, le montant à droite, même rangée.
       Le numéro était là au départ ; serré entre les deux il se faisait
       couper (« FAC-202… »), et c'est par lui qu'on retrouve un papier
       quand un client appelle. Il a sa propre ligne maintenant. */
    expect(S).toMatch(
      /justifyContent: "space-between"[\s\S]{0,300}\{d\.numero\}[\s\S]{0,400}fmt\(d\.total_ttc\)/);
  });

  it("ET IL PREND LA COULEUR DU STATUT", () => {
    /* L'information et le chiffre au même endroit : plus d'aller-retour
       entre le badge et la somme. */
    expect(S).toMatch(/color: COULEUR_STATUT\(d\.statut\), fontSize: TAILLES\.moyen/);
  });

  it("CHAQUE LIGNE PORTE SON ICÔNE", () => {
    /* Quatre lignes de gris identique se confondent ; une icône en tête
       dit de quoi parle la ligne avant qu'on la lise. */
    expect(S).toMatch(/nom="date"[\s\S]{0,120}\{d\.date\}/);
    expect(S).toMatch(/nom=\{ICONE_TYPE\(d\.type\)\}/);
  });

  it("LE VENDEUR NE S'AFFICHE QUE S'IL EXISTE", () => {
    /* J'avais répondu que le champ n'existait pas, et je me suis arrêté
       là. Le patron est revenu dessus — « je ne vois pas le vendeur
       ici » — et il avait raison : quand un bon pose question (remise
       étrange, client mécontent), la première chose qu'on cherche est
       QUI l'a établi. D'où la migration 68.

       MAIS ON NE L'INVENTE TOUJOURS PAS : les 14 documents déjà en base
       n'ont pas ce champ, et une ligne vide sur un papier remis au
       client ferait croire à une erreur. */
    expect(S).toMatch(/\{d\.vendeur && \(/);
  });
});

describe("Des cartes plus petites", () => {
  it("LA GRILLE S'ADAPTE, UNE SEULE COLONNE SUR TÉLÉPHONE", () => {
    /* Deux cartes côte à côte sur 375 px tasseraient le texte sous la
       limite de 11 px qu'on s'impose partout. */
    /* On vérifie la LIMITE, pas le chiffre exact : au-delà de 260 px
       deux cartes ne tiennent plus côte à côte sur un téléphone, et
       en dessous de 170 le texte passe sous nos 11 px. Entre les
       deux, c'est un réglage, et un réglage ne casse pas un test. */
    const mini = Number(S.match(/repeat\(auto-fill, minmax\((\d+)px, 1fr\)\)/)[1]);
    expect(mini).toBeGreaterThanOrEqual(170);
    expect(mini).toBeLessThanOrEqual(260);
  });

  it("L'ŒIL OUVRE UN ÉCRAN, IL NE DÉPLIE PAS LA CARTE", () => {
    /* « Tu dois ouvrir un autre écran avec le petit œil là. »

       Première version : un panneau se dépliait SOUS la carte. Mais
       déplier n'est pas visionner — la carte s'allongeait, poussait
       ses voisines, et on lisait un document par le trou d'une
       vignette de 220 px. Une porte donne sur une pièce. */
    expect(S).toMatch(/role="dialog" aria-modal="true" aria-label=\{`Document \$\{docVu\.numero\}`\}/);
    expect(S).toMatch(/aria-haspopup="dialog"/);
    expect(S).not.toMatch(/actionsDe === d\.id && \(/);
  });

  it("ON PEUT EN SORTIR DE TROIS FAÇONS", () => {
    /* Le fond noir, la croix, et le bouton retour du téléphone. Sans
       le troisième, le retour quitterait Gollam en croyant fermer une
       fiche — c'est `useCouche` qui s'en charge. */
    expect(S).toMatch(/useCouche\("document", !!docVu, \(\) => setActionsDe\(null\)\)/);
    expect(S).toMatch(/aria-label="Fermer"/);
  });

  it("L'ÉCRAN MONTRE CE QU'IL Y A DANS LE PAPIER", () => {
    /* Mon erreur de départ : l'œil n'ouvrait que des boutons, et on
       ne savait toujours pas ce que contenait le document. C'est
       pourtant la raison même d'ouvrir. */
    expect(S).toMatch(/\(docVu\.lignes \|\| \[\]\)\.map/);
    expect(S).toMatch(/\{l\.qte\} × \{fmt\(l\.pu\)\}/);
    expect(S).toMatch(/TOTAL/);
  });

  it("ET IL RELIT LE DOCUMENT, IL NE LE RECOPIE PAS", () => {
    /* On garde l'identifiant, pas l'objet : après un encaissement la
       liste se recharge, et une copie figée afficherait encore
       l'ancien reste à payer. */
    expect(S).toMatch(/docs\.find\(x => x\.id === actionsDe\)/);
  });

  it("TOUTES LES ACTIONS SONT DANS L'ÉCRAN, AUCUNE SUR LA CARTE", () => {
    /* « Pas devant et arrière. » Un demi-rangement serait pire que pas
       de rangement : on chercherait à deux endroits. */
    const carte = S.slice(S.indexOf("const docsFiltres"), S.indexOf("{docVu && ("));
    for (const geste of [/setAEncaisser\(/, /changerStatut\(/, /envoyerDocumentSMS/, /partagerDocumentImage/, /supprimer\(/]) {
      expect(carte).not.toMatch(geste);
    }
    const ecran = S.slice(S.indexOf("{docVu && ("));
    for (const geste of [/setAEncaisser\(docVu\)/, /changerStatut\(docVu, "livre"\)/, /envoyerDocumentSMS\(docVu/, /supprimer\(docVu\)/]) {
      expect(ecran).toMatch(geste);
    }
  });

  it("ENCAISSER ET LIVRER GARDENT LEURS CONDITIONS", () => {
    /* Ce garde vérifiait que ces deux boutons étaient AVANT le
       dépliage. Le patron les a fait rentrer dans l'œil — « pas devant
       et arrière » — donc la position a changé.

       CE QUI NE CHANGE PAS, et c'est tout l'intérêt de ce garde : ON
       VÉRIFIE LA CONDITION, PAS LA POSITION. Première version, le 24
       décembre : il cherchait `setAEncaisser(d)` avant le bloc déplié.
       Remplacer la condition par `false` laissait le code au même
       endroit — le test passait sur un bouton qui ne s'affichait plus
       jamais. Un garde qui mesure où est le code, et pas ce qu'il
       fait, ne garde rien.

       On n'encaisse donc QUE ce qui est impayé ou partiel, et on ne
       marque livré QUE ce qui est à livrer. */
    expect(S).toMatch(
      /docVu\.type === "facture" && \(docVu\.statut === "impayee" \|\| docVu\.statut === "partielle"\)[\s\S]{0,320}setAEncaisser\(docVu\)/);
    expect(S).toMatch(
      /docVu\.type === "bon_livraison" && docVu\.statut === "a_livrer"[\s\S]{0,320}changerStatut\(docVu, "livre"\)/);
  });

  it("ET SUPPRIMER GARDE SON NOM ÉCRIT", () => {
    /* Réduire les boutons à des icônes aurait été plus court, et faux :
       on a déjà appris dans l'écran Crédits qu'un bouton sans son nom
       ne se devine pas derrière un comptoir. */
    expect(S).toMatch(/>Supprimer\s*</);
  });
});
