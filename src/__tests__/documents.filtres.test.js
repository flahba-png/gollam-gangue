/* LE TYPE DU PAPIER, ET LA BARRE DE FILTRES — 24 décembre 2026.

   Deux demandes du patron, le même jour :

   « Je ne vois pas l'information que c'est un devis, un bon de vente ou
   un bon de livraison. »

   « Boutique, clients, état, statut, et le bouton filtrer même. » */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const S = readFileSync("src/components/Documents.jsx", "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

describe("De quel type est ce papier", () => {
  it("LE TYPE EST ÉCRIT SUR LA CARTE", () => {
    /* Il ne vivait que dans l'onglet du haut. Dans l'onglet on le sait ;
       dès qu'on imprime la carte ou qu'on regarde la vue « toutes les
       boutiques », l'information avait disparu.

       Et ce n'est pas un détail : un devis n'engage personne, un bon de
       vente réclame de l'argent, un bon de livraison dit qu'une
       marchandise est sortie. Les confondre coûte cher. */
    expect(S).toMatch(/NOM_TYPE\(d\.type, t\)/);
  });

  it("LE MOT, PAS LE PRÉFIXE DU NUMÉRO", () => {
    /* « FAC- », « BL- » se devinent quand on connaît déjà le logiciel. */
    expect(S).toMatch(/const NOM_TYPE = \(type, t\) =>/);
    expect(S).toMatch(/t\("bon_livr"\)/);
  });

  it("ON N'ÉCRIT JAMAIS « FACTURE » POUR UN BON DE VENTE", () => {
    /* « facture » est l'identifiant conservé en base ; à l'écran le
       papier s'appelle un BON DE VENTE. Gollam n'imprime pas de facture
       homologuée DGI, et l'écran ne doit pas le laisser croire. */
    expect(S).not.toMatch(/>\s*Facture\s*</);
  });

  it("LE TYPE EST EN GRIS, AVEC LA DATE", () => {
    /* 4ᵉ passe : il était coloré et posé en tête de carte, l'endroit le
       plus voyant, pour une information qu'on connaît déjà puisqu'on
       est dans l'onglet de ce type. Ce qui mérite la couleur sur une
       carte, c'est le statut. */
    expect(S).toMatch(/const ICONE_TYPE = \(type\) =>/);
    expect(S).not.toMatch(/const COULEUR_TYPE/);
  });
});

describe("La barre de filtres", () => {
  it("ON FILTRE PAR CLIENT ET PAR STATUT", () => {
    /* Les deux questions qu'on se pose devant une pile de papiers :
       « qui me doit ? » et « lesquels ne sont pas payés ? » */
    expect(S).toMatch(/filtreClient === "" \|\| d\.client === filtreClient/);
    expect(S).toMatch(/filtreStatut === "" \|\| d\.statut === filtreStatut/);
  });

  it("LE MENU DES STATUTS NE VIENT PAS DES DONNÉES", () => {
    /* MA FAUTE, corrigée le 24 déc. 2026. Je listais les statuts
       PRÉSENTS. Le patron l'a vu tout de suite : « En attente »
       manquait, parce qu'aucun de ses bons n'est dans cet état.

       C'était faux d'une manière traître. Un menu qui change de contenu
       selon les données n'apprend jamais ce que le logiciel sait faire :
       on ne découvre « En attente » que le jour où il y en a un,
       c'est-à-dire trop tard pour aller le chercher. Un filtre vide qui
       répond « aucun document » est une RÉPONSE ; un choix absent est
       un mystère. */
    /* Le 24 décembre au soir, ce menu suit le FILTRE de type et non
       plus l'onglet — et il offre l'union de tout quand on regarde
       tous les documents. La règle ne change pas d'un pouce : les
       choix viennent de la TABLE, jamais des données présentes. */
    expect(S).toMatch(/STATUTS_PAR_TYPE\[filtreType\] \|\| \[\]/);
    expect(S).not.toMatch(/vus\.add\(d\.statut\)/);
  });

  it("CHAQUE TYPE OFFRE TOUS SES STATUTS, PRÉSENTS OU NON", () => {
    expect(S).toMatch(/devis: \["en_attente", "accepte", "refuse"\]/);
    expect(S).toMatch(/facture: \["impayee", "partielle", "payee"\]/);
    expect(S).toMatch(/bon_livraison: \["a_livrer", "livre"\]/);
  });

  it("MAIS LA LISTE DES CLIENTS ET DES BOUTIQUES, SI", () => {
    /* La différence tient debout : la liste des statuts est une
       CONNAISSANCE DU LOGICIEL, la liste des clients une DONNÉE DU
       COMPTE. Proposer un client qui n'a aucun papier ne fait découvrir
       aucune possibilité, seulement une liste vide. */
    expect(S).toMatch(/for \(const d of duType\) if \(d\.client\) vus\.add\(d\.client\)/);
  });

  it("UN FILTRE NE SURVIT PAS À UN CHANGEMENT D'ONGLET", () => {
    /* Sinon on revient sur « Devis », la liste est vide, et on croit
       avoir perdu ses documents. */
    /* LES QUATRE, pas seulement deux : un filtre « boutique » oublié
       en changeant d'onglet cacherait des documents tout aussi bien. */
    expect(S).toMatch(
      /useEffect\(\(\) => \{[\s\S]{0,200}setFiltreClient\(""\); setFiltreStatut\(""\); setFiltrePeriode\(""\);[\s\S]{0,40}\}, \[filtreType\]\)/);
  });

  it("QUAND UN FILTRE CACHE TOUT, ON LE DIT", () => {
    /* « Aucun document » tout court ferait croire que les papiers ont
       disparu. */
    expect(S).toMatch(/Aucun document ne correspond à ce filtre/);
  });

  it("ET ON MONTRE COMBIEN SONT CACHÉS", () => {
    expect(S).toMatch(/filtreActif \? ` sur \$\{duType\.length\}` : ""/);
  });

  it("LA BOUTIQUE SE CHANGE ICI, ET ELLE NE FILTRE PAS", () => {
    /* J'avais refusé ce filtre. Le patron l'a redemandé, et il a
       raison : dans « toutes les boutiques », restreindre la liste à
       une seule est exactement ce qu'un superviseur veut faire.

       LA RÉSERVE TIENT TOUJOURS, elle a juste changé de forme : dans
       UNE boutique le menu ne s'affiche pas, car il n'y a rien à
       choisir. Le choix du lieu en haut de l'écran reste le vrai, celui
       qui change TOUT — stock, caisse, crédits. Celui-ci ne restreint
       que la liste qu'on regarde, et ne peut donc pas désaccorder les
       autres écrans. */
    /* MA RÉSERVE ÉTAIT BONNE, MA SOLUTION MAUVAISE. Un filtre LOCAL
       aurait montré les documents d'une boutique pendant que la caisse
       en affichait une autre — deux écrans qui se contredisent, c'est
       ainsi qu'on se trompe de caisse. Ce menu pilote donc le MÊME
       choix que le sélecteur du haut. */
    expect(S).toMatch(/onChoisirBoutique\(v === "\*" \? "\*" : boutiquesDuCompte\.find/);
    expect(S).not.toMatch(/filtreBoutique/);
  });

  it("ET IL RESTE VISIBLE SUR UNE BOUTIQUE SANS AUCUN DOCUMENT", () => {
    /* Je l'avais mis DANS la barre de filtres, qui se cache sous deux
       documents : en basculant sur une boutique vide, le menu
       disparaissait avec elle — plus moyen de revenir depuis cet écran.
       Un moyen de naviguer ne doit jamais dépendre de ce qu'il y a à
       voir une fois arrivé. */
    const avantLaBarre = S.slice(0, S.indexOf("docs.length >= 2 &&"));
    expect(avantLaBarre).toMatch(/boutiquesDuCompte\.length > 1 && onChoisirBoutique/);
  });

  it("LE TROISIÈME MENU DEMANDE QUAND, PAS UNE DEUXIÈME FOIS QUOI", () => {
    /* ══════════════════════════════════════════════════════════════
       24 décembre 2026 : « Je crois que tu as mélangé les filtres des
       statuts et les états. »

       CE QUE J'AVAIS MIS, et pourquoi je me croyais malin : le statut
       est une ÉTIQUETTE POSÉE (quelqu'un a cliqué « Payée »), l'état
       était CE QUE DISENT LES CHIFFRES (`paye` comparé au total). Les
       deux peuvent se contredire, et c'est là que l'argent se perd.

       CE N'ÉTAIT PAS FAUX. Mais sur l'onglet Bon de vente, le patron
       lisait IMPAYÉE / PARTIELLE / PAYÉE d'un côté, et Soldé /
       Partiellement payé / Rien encaissé de l'autre. Deux menus, le
       même renseignement — ma distinction était vraie dans le code et
       invisible à l'écran.

       Une subtilité que l'utilisateur ne peut pas voir n'est pas une
       subtilité, c'est un doublon. Le menu demande maintenant QUAND,
       ce qui manquait vraiment quand on a des centaines de papiers.
       ══════════════════════════════════════════════════════════════ */
    expect(S).toMatch(/aria-label="Filtrer par période"/);
    expect(S).not.toMatch(/const etatPaiement/);
    expect(S).not.toMatch(/aria-label="Filtrer par état de paiement"/);

    /* ET LES DEUX MENUS NE SE RECOUVRENT PLUS : celui du statut lit
       `d.statut`, celui de la période lit `d.date`. */
    expect(S).toMatch(/dansLaPeriode\(d\.date, filtrePeriode\)/);
  });

  it("LA DATE FRANÇAISE N'EST PAS COMPARÉE COMME DU TEXTE", () => {
    /* `d.date` est stocké « jj/mm/aaaa ». Caractère par caractère,
       « 01/12/2026 » est plus petit que « 02/01/2026 » — onze mois à
       l'envers. Il faut la découper. */
    expect(S).toMatch(/\(\\d\{2\}\)\\\/\(\\d\{2\}\)\\\/\(\\d\{4\}\)/);
  });

  it("UNE DATE ILLISIBLE EST GARDÉE, PAS JETÉE", () => {
    /* Les vieux documents peuvent porter de l'ISO, une saisie abîmée
       n'importe quoi. Filtrer sur « ce mois » ne doit pas faire
       disparaître un bon de vente en silence : on préfère en montrer
       un de trop qu'en cacher un. */
    const corps = S.slice(S.indexOf("const dansLaPeriode"), S.indexOf("const LIBELLE_PERIODE"));
    expect(corps).toMatch(/else return true;/);
  });

  it("ET « LE MOIS DERNIER » PASSE LE CHANGEMENT D'ANNÉE", () => {
    /* En janvier, le mois dernier est décembre de l'année d'avant. Un
       `mois - 1` donnerait le mois zéro de l'année en cours. */
    const corps = S.slice(S.indexOf("const dansLaPeriode"), S.indexOf("const LIBELLE_PERIODE"));
    expect(corps).toMatch(/new Date\(maintenant\.getFullYear\(\), maintenant\.getMonth\(\) - 1, 1\)/);
  });

  it("LA BARRE NE SE CACHE PLUS SOUS CINQ DOCUMENTS", () => {
    /* Je l'avais cachée sous cinq. Le patron a ouvert l'onglet Devis et
       la barre avait disparu : un outil qui apparaît et s'évanouit
       selon le nombre de lignes ne s'apprend pas. Sous deux documents
       il n'y a rien à filtrer — ça, c'est une vraie raison. */
    /* 24 décembre au soir : on compte sur TOUS les documents, pas sur
       ceux du type affiché. Sinon, en se filtrant sur un type qui n'en
       a qu'un, la barre disparaissait avec son propre menu — et on ne
       pouvait plus revenir à « tous les types ». Un filtre qui
       s'efface lui-même enferme. */
    expect(S).toMatch(/docs\.length >= 2 &&/);
  });

  it("ET PAS DE BOUTON « FILTRER »", () => {
    /* On filtre pendant qu'on choisit. Un bouton ajoute un geste et une
       attente pour un résultat qu'on peut montrer tout de suite — et
       sur un téléphone au bord de réseau, « j'ai cliqué, rien ne
       vient » est la plainte qu'on entend le plus. */
    expect(S).not.toMatch(/>\s*Filtrer\s*</);
    expect(S).toMatch(/onChange=\{e => setFiltreStatut\(e\.target\.value\)\}/);
  });
});

describe("Chaque document appartient à sa boutique", () => {
  const S = readFileSync("src/components/Documents.jsx", "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

  it("L'ŒIL EXISTE AUSSI EN VUE GLOBALE", () => {
    /* « Pourquoi quand on filtre, on n'a pas l'icône de l'œil ?
       Surtout les boutiques. »

       Je l'avais caché derrière `!estGlobal`. Or regarder un document
       est précisément ce qu'un superviseur vient faire quand il
       rassemble ses cinq boutiques. */
    const oeil = S.slice(S.indexOf("aria-haspopup=\"dialog\"") - 400, S.indexOf("aria-haspopup=\"dialog\""));
    expect(oeil).not.toMatch(/!estGlobal && \(\s*$/);
    expect(S).toMatch(/aria-label=\{`Voir le contenu de \$\{d\.numero\}`\}/);
  });

  it("ON LIT LA BOUTIQUE DU PAPIER, PAS CELLE AFFICHÉE", () => {
    /* LE VRAI DÉFAUT, et il existait AVANT la vue globale : ces
       fonctions demandaient « quelle boutique est affichée ? » au lieu
       de « à quelle boutique ce papier appartient-il ? ». Les deux
       questions ont la même réponse dans une boutique — c'est pour ça
       que personne ne l'a vu — et des réponses différentes dès qu'on
       regarde tout.

       Cacher l'œil soignait le symptôme. */
    expect(S).toMatch(/const boutiqueDe = \(d\) =>/);
    expect(S).toMatch(/\(boutiquesDuCompte \|\| \[\]\)\.find\(b => String\(b\.id\) === String\(d\?\.boutique_id\)\)/);
  });

  it("IMPRIMER SORT L'EN-TÊTE DE LA BONNE BOUTIQUE", () => {
    /* Sinon un bon de KLA s'imprimerait au nom de « Toutes les
       boutiques » — un papier remis à un client, avec un en-tête
       inventé. */
    expect(S).toMatch(/imprimerDocument\(d, boutiqueDe\(d\)/);
    expect(S).toMatch(/envoyerDocumentSMS\(docVu, boutiqueDe\(docVu\)\)/);
    expect(S).toMatch(/envoyerDocumentWhatsApp\(docVu, boutiqueDe\(docVu\)\)/);
  });

  it("CONVERTIR GARDE LE PAPIER DANS SA BOUTIQUE", () => {
    /* Un devis de KLA devient un bon de vente DE KLA. Avec
       `boutiqueActive.id`, une conversion faite depuis la vue globale
       aurait créé le document dans une boutique fabriquée. */
    expect(S).toMatch(/boutique_id: doc\.boutique_id \|\| boutiqueActive\.id, type: nouveauType/);
  });

  it("ET L'ENCAISSEMENT S'ÉCRIT DANS LA BOUTIQUE DU PAPIER", () => {
    /* La caisse, les mouvements de stock et le journal s'accrochent à
       cet identifiant : se tromper ici fausse les comptes d'une
       boutique ET de l'autre. */
    expect(S).toMatch(/boutiqueId: doc\.boutique_id \|\| boutiqueActive\.id/);
  });

  it("EN VUE GLOBALE, L'ÉCRAN DIT DE QUELLE BOUTIQUE IL SORT", () => {
    /* Cinq boutiques mélangées, un bon seul à l'écran : sans ça, plus
       rien ne dit d'où il vient. */
    const ecran = S.slice(S.indexOf("{docVu && ("));
    expect(ecran).toMatch(/estGlobal && \(/);
    expect(ecran).toMatch(/nomsBoutiques\[String\(docVu\.boutique_id\)\]/);
  });
});

describe("La colonne du type de document", () => {
  const S = readFileSync("src/components/Documents.jsx", "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

  it("ELLE EXISTE, ET ELLE SAIT DIRE « TOUS »", () => {
    /* ══════════════════════════════════════════════════════════════
       « Est-ce que tu me comprends ? J'ai dit, il faut avoir une
       colonne de filtrage par un bon de livraison, un bon de devis,
       un bon de vente. »

       Il me l'avait demandé TROIS FOIS. La première, j'ai cru qu'il
       parlait de mon filtre « état ». La deuxième, je lui ai posé une
       question dont les réponses l'écartaient de ce qu'il voulait —
       et il a choisi dans ma liste au lieu de me reprendre.

       Quand quelqu'un répète, ce n'est pas qu'il hésite : c'est que
       je n'ai pas écouté. Et proposer trois options, c'est déjà
       décider à sa place de ce qui est possible.
       ══════════════════════════════════════════════════════════════ */
    expect(S).toMatch(/aria-label="Filtrer par type de document"/);
    expect(S).toMatch(/<option value="">Tous les types<\/option>/);
  });

  it("CE QU'ON CRÉE ET CE QU'ON REGARDE SONT DEUX CHOSES", () => {
    /* LA RACINE DU MALENTENDU. `type` servait aux deux à la fois :
       tant que c'est le même état, il ne PEUT PAS exister de vue
       « tous les documents » — un onglet force à en choisir un. */
    expect(S).toMatch(/const \[type, setType\] = useState\("facture"\)/);
    expect(S).toMatch(/const \[filtreType, setFiltreType\] = useState\(""\)/);
    expect(S).toMatch(/docs\.filter\(d => filtreType === "" \|\| d\.type === filtreType\)/);
  });

  it("L'ONGLET RÈGLE LES DEUX, LE MENU PEUT ÉLARGIR", () => {
    /* Le geste de tous les jours ne doit pas en demander deux : un
       onglet dit ce qu'on regarde ET ce qu'on créera. Le menu, lui,
       sait dire « tous » — ce qu'aucun onglet ne peut exprimer. */
    expect(S).toMatch(/setType\(ty\.id\); setFiltreType\(ty\.id\); setCreation\(false\)/);
    expect(S).toMatch(/if \(v !== ""\) setType\(v\)/);
  });

  it("LE MENU DES STATUTS NE SE VIDE PAS SUR « TOUS »", () => {
    /* Les statuts dépendent du type. Sans l'union, le menu serait
       vide en regardant tout, et on le croirait cassé. */
    expect(S).toMatch(/\[\.\.\.new Set\(Object\.values\(STATUTS_PAR_TYPE\)\.flat\(\)\)\]/);
  });

  it("ET LA BARRE NE S'EFFACE PAS ELLE-MÊME", () => {
    /* Elle comptait les documents DU TYPE affiché. En se filtrant sur
       un type qui n'en a qu'un, la barre disparaissait — et on ne
       pouvait plus revenir à « tous ». Un filtre qui s'efface
       lui-même enferme. */
    expect(S).toMatch(/\{docs\.length >= 2 && \(/);
    expect(S).not.toMatch(/\{duType\.length >= 2 && \(/);
  });

  it("LE TITRE DIT CE QU'ON REGARDE", () => {
    expect(S).toMatch(/filtreType === "" \? "TOUS LES DOCUMENTS" : PLURIEL_DOC\[filtreType\]/);
  });
});
