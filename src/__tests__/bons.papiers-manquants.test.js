/* LE PAPIER DES DEUX MOUVEMENTS QUI N'EN AVAIENT PAS — 30 déc. 2026.

   Quatrième point de la revue de cohérence. La vente a son bon, le
   transfert aussi depuis ce soir ; la SORTIE DE STOCK et le BON DE
   COMMANDE n'avaient rien.

   La sortie est le mouvement qu'il faut le plus pouvoir justifier : de
   la marchandise part sans qu'un franc entre. Et l'écran des bons de
   commande enregistrait la commande sans savoir la sortir, alors que
   l'écran Réassort, lui, envoyait les siennes. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import {
  bonDeSortie, messageSortie, bonDeCommande, messageCommande,
  bonDeTransfert, mentionDe,
} from "../bons";

const sortie = {
  article: "Pneu 275", marque: "Michelin", quantite: 3,
  motif: "Casse", note: "tombés du rayon", date: "30/12/2026", vendeur: "Awa",
};

describe("LE BON DE SORTIE", () => {
  it("il dit combien, quoi, et surtout POURQUOI", () => {
    const b = bonDeSortie(sortie);
    expect(b.titre).toBe("BON DE SORTIE");
    expect(b.labelDestinataire).toBe("MOTIF");
    expect(b.client).toBe("Casse");
    expect(b.lignes[0].qte).toBe(3);
    /* La marque fait partie du nom : « Pneu 275 » seul ne désigne rien
       quand trois marques portent ce nom. */
    expect(b.lignes[0].nom).toContain("Michelin");
  });

  it("IL CRIE QU'AUCUN ARGENT N'EST ENTRÉ", () => {
    /* Le fait qui doit sauter aux yeux. Un bon de sortie posé à côté
       d'un bon de vente se ressemblent, et on finit par les compter
       ensemble — puis la caisse ne tombe plus juste. */
    expect(bonDeSortie(sortie).mention).toMatch(/SANS VENTE/);
    expect(bonDeSortie(sortie).mention).toMatch(/aucun argent/i);
  });

  it("PAS DE PRIX — le papier passe par les mains de l'employé", () => {
    /* Même choix que le bon de transfert. La valeur de la perte est déjà
       au journal, où seul le patron la voit ; l'écrire ici l'exposerait
       à celui qui a cassé l'article. */
    const b = bonDeSortie(sortie);
    expect(b.avecPrix).toBe(false);
    expect(b.total_ttc).toBe(0);
    expect(b.lignes.every(l => l.pu === 0)).toBe(true);
  });

  it("il nomme qui a enregistré la sortie", () => {
    /* Pour que l'employé honnête ait de quoi se couvrir, et le patron
       de quoi demander. */
    expect(bonDeSortie(sortie).piedNote).toContain("Awa");
    expect(bonDeSortie({ ...sortie, vendeur: "" }).piedNote).toMatch(/justificatif/i);
  });

  it("sans article ou sans motif, il n'y a pas de bon", () => {
    /* Un justificatif sans motif ne justifie rien. */
    expect(bonDeSortie({ ...sortie, motif: "" })).toBe(null);
    expect(bonDeSortie({ ...sortie, article: "" })).toBe(null);
  });

  it("le message WhatsApp porte le motif et le dit sans vente", () => {
    const m = messageSortie({ ...sortie, boutiqueNom: "Chez Awa" });
    expect(m).toContain("Casse");
    expect(m).toContain("3x Pneu 275");
    expect(m).toContain("Chez Awa");
    expect(m).toMatch(/sans paiement|aucune vente/i);
  });
});

const cmd = {
  lignes: [{ nom: "Pneu", qte: 10, prix: 15000 }, { nom: "Chambre", qte: 4, prix: 2500 }],
  fournisseurNom: "Ets Traoré", fournisseurTel: "0700000000", date: "30/12/2026",
  numero: "abcdef1234", statut: "en_attente",
};

describe("LE BON DE COMMANDE", () => {
  it("il nomme le fournisseur et liste ce qui est commandé", () => {
    const b = bonDeCommande(cmd);
    expect(b.titre).toBe("BON DE COMMANDE");
    expect(b.labelDestinataire).toBe("FOURNISSEUR");
    expect(b.client).toBe("Ets Traoré");
    expect(b.lignes).toHaveLength(2);
  });

  it("AVEC LES PRIX — et c'est la différence avec les deux autres", () => {
    /* Un bon de commande est un engagement. Le fournisseur connaît déjà
       ses propres prix, et le patron a besoin de voir à quoi il
       s'engage. Ce sont des prix d'achat : aucune marge n'est exposée. */
    const b = bonDeCommande(cmd);
    expect(b.avecPrix).toBe(true);
    expect(b.total_ttc).toBe(10 * 15000 + 4 * 2500);
  });

  it("SANS prix renseignés, il n'affiche pas une colonne de zéros", () => {
    /* Un total à zéro ferait croire à une commande gratuite — pire que
       pas de total du tout. */
    const b = bonDeCommande({ ...cmd, lignes: [{ nom: "Pneu", qte: 10, prix: 0 }] });
    expect(b.avecPrix).toBe(false);
  });

  it("la mention suit l'état de la commande", () => {
    expect(bonDeCommande(cmd).mention).toMatch(/EN ATTENTE DE LIVRAISON/);
    expect(bonDeCommande({ ...cmd, statut: "recue" }).mention).toMatch(/REÇUE/);
    /* Une commande annulée dont le bon circule encore ferait livrer une
       deuxième fois. Le papier doit se démentir lui-même. */
    expect(bonDeCommande({ ...cmd, statut: "annulee" }).mention).toMatch(/ne vaut plus/);
  });

  it("il accepte les deux façons de nommer une ligne", () => {
    /* L'écran des bons de commande écrit `qte`/`prix`, le réassort
       `quantite`/`prix_achat`. Le document ne doit pas obliger l'un des
       deux à se renommer. */
    const b = bonDeCommande({ ...cmd, lignes: [{ nom: "Pneu", quantite: 2, prix_achat: 500 }] });
    expect(b.lignes[0].qte).toBe(2);
    expect(b.total_ttc).toBe(1000);
  });

  it("sans aucune ligne, il n'y a pas de bon", () => {
    expect(bonDeCommande({ ...cmd, lignes: [] })).toBe(null);
  });

  it("le message WhatsApp liste les articles sans les prix", () => {
    /* Le papier porte les prix, le message non : un message se
       transfère d'un téléphone à l'autre sans qu'on y pense. */
    const m = messageCommande({ ...cmd, boutiqueNom: "Chez Awa" });
    expect(m).toContain("10x Pneu");
    expect(m).toContain("Ets Traoré");
    expect(m).not.toContain("15000");
  });
});

describe("UN SEUL POINT D'ENTRÉE POUR LES TROIS BONS", () => {
  it("le bon de transfert s'importe du même endroit", () => {
    /* C'est le fond de la demande : « je veux que toute l'application
       soit au même niveau ». Trois documents dans deux fichiers sans
       rien pour les relier, c'est le désordre dont il se plaint. */
    expect(typeof bonDeTransfert).toBe("function");
    expect(typeof mentionDe).toBe("function");
  });

  it("LES TROIS BONS SE RESSEMBLENT", () => {
    /* Même forme, donc même lecture : un commerçant qui a appris à lire
       l'un sait lire les trois. */
    const trois = [
      bonDeSortie(sortie),
      bonDeCommande(cmd),
      bonDeTransfert({ statut: "en_attente", quantite: 1, produit_nom: "Pneu" }, () => "Issia"),
    ];
    for (const b of trois) {
      expect(b).toBeTruthy();
      expect(b.titre).toMatch(/^BON DE /);
      expect(b.mention, b.titre).toBeTruthy();
      expect(b.labelDestinataire, b.titre).toBeTruthy();
      expect(Array.isArray(b.lignes), b.titre).toBe(true);
    }
  });

  it("et les deux écrans les sortent vraiment", () => {
    /* Sans le bouton, le document ne sert à rien. */
    const mv = readFileSync("src/components/MouvementsStock.jsx", "utf8");
    expect(mv).toMatch(/bonDeSortie/);
    expect(mv).toMatch(/Bon de sortie/);
    const bc = readFileSync("src/components/BonsCommande.jsx", "utf8");
    expect(bc).toMatch(/bonDeCommande/);
    expect(bc).toMatch(/aria-label=\{`Sortir le bon de commande/);
  });

  it("le bouton de sortie n'apparaît qu'APRÈS la sortie enregistrée", () => {
    /* Beaucoup de sorties sont de la casse constatée seul : proposer une
       feuille avant d'avoir validé serait du bruit, et le bruit, on
       apprend à ne plus le lire. */
    const mv = readFileSync("src/components/MouvementsStock.jsx", "utf8");
    expect(mv).toMatch(/estSortie && derniereSortie/);
  });

  it("tous les boutons ajoutés portent un libellé lisible à voix haute", () => {
    /* Les douze boutons muets corrigés la semaine dernière : on ne
       recommence pas. */
    for (const f of ["src/components/MouvementsStock.jsx", "src/components/BonsCommande.jsx", "src/components/InstallPrompt.jsx"]) {
      const src = readFileSync(f, "utf8");
      // Aucun bouton dont le seul contenu est une icône, sans aria-label.
      const muets = [...src.matchAll(/<button(?![^>]*aria-label)[^>]*>\s*<Icone[^>]*\/>\s*<\/button>/g)];
      expect(muets.map(m => m[0].slice(0, 60)), f).toEqual([]);
    }
  });
});
