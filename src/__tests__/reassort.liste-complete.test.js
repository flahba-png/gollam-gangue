/* LA LISTE COMPLÈTE DES ARTICLES À COMMANDER — 30 décembre 2026.

   « Moi je croyais que ça devrait pouvoir lister les articles à
   commander sur un PDF ou par message WhatsApp. »

   L'écran ne savait commander que par fournisseur enregistré. Les
   articles sans fournisseur voyaient leur bouton remplacé par une note
   grise. Le champ fournisseur n'étant saisissable à la création que
   depuis le 29 décembre, presque aucun article n'en avait — le patron
   voyait donc la liste et aucun moyen de l'envoyer.

   Ce fichier garde le comportement, pas la mise en forme du message. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import {
  listeACommander, messageACommander, quantiteACommander, SEUIL_DORMANT,
} from "../reassort";

const hier = (j) => {
  const d = new Date(); d.setDate(d.getDate() - j);
  return d.toISOString().slice(0, 10);
};
/* `dernier_mouvement` récent : sinon l'article est tenu pour dormant et
   sort du réassort, ce qui n'a rien à voir avec ce qu'on teste ici. */
const art = (nom, stock, extra = {}) => ({
  id: nom, nom, stock, seuil_alerte: 2,
  dernier_mouvement: hier(1), ...extra,
});

describe("ce que la liste contient", () => {
  it("ELLE PREND LES ARTICLES SANS FOURNISSEUR — c'est tout le sujet", () => {
    /* Le défaut signalé. Avant, ceux-là n'avaient aucun bouton. */
    const l = listeACommander([
      art("Huile", 0, { fournisseur_id: null }),
      art("Filtre", 1, { fournisseur_id: "f1" }),
    ]);
    expect(l.map(x => x.nom).sort()).toEqual(["Filtre", "Huile"]);
  });

  it("et elle laisse de côté ce qui n'est pas à racheter", () => {
    const l = listeACommander([art("Huile", 0), art("Plein", 50)]);
    expect(l.map(x => x.nom)).toEqual(["Huile"]);
  });

  it("un article qui dort n'entre pas dans la liste", () => {
    /* Même règle que la pastille : un article à zéro qui n'a pas bougé
       depuis des mois est une référence qu'on ne tient plus, pas une
       urgence. Deux règles différentes donneraient une pastille à 14 et
       une liste de 611. */
    const l = listeACommander([
      art("Vivant", 0),
      art("Dort", 0, { dernier_mouvement: hier(SEUIL_DORMANT + 5) }),
    ]);
    expect(l.map(x => x.nom)).toEqual(["Vivant"]);
  });
});

describe("l'ordre de la liste", () => {
  it("LES RUPTURES D'ABORD", () => {
    /* Un article à zéro ne rapporte plus rien aujourd'hui ; un article
       à deux unités se vend encore. */
    const l = listeACommander([art("Bbb", 2), art("Aaa", 1), art("Zzz", 0)]);
    expect(l[0].nom).toBe("Zzz");
  });

  it("puis l'ordre alphabétique, pour qu'on retrouve la même liste", () => {
    /* Deux envois successifs doivent se ressembler : on la coche au
       marché, et un ordre instable rend ce pointage impossible. */
    const produits = [art("Citron", 1), art("Banane", 1), art("Ananas", 0), art("Datte", 0)];
    const a = listeACommander(produits).map(x => x.nom);
    const b = listeACommander([...produits].reverse()).map(x => x.nom);
    expect(a).toEqual(["Ananas", "Datte", "Banane", "Citron"]);
    expect(b).toEqual(a);
  });
});

describe("les quantités", () => {
  it("par défaut, de quoi repasser au-dessus du seuil", () => {
    expect(quantiteACommander(art("X", 0, { seuil_alerte: 5 }))).toBe(10);
  });

  it("jamais zéro, même sans seuil renseigné", () => {
    /* Une ligne « 0x Huile » dans un message ne veut rien dire, et le
       fournisseur ne livrerait rien. */
    expect(quantiteACommander({ id: "x", stock: 0, seuil_alerte: 0 })).toBe(1);
    expect(quantiteACommander({ id: "x", stock: 0 })).toBe(4);
  });

  it("LA CORRECTION DU COMMERÇANT EST RESPECTÉE", () => {
    const l = listeACommander([art("Huile", 0, { seuil_alerte: 5 })], { Huile: "3" });
    expect(l[0].quantite).toBe(3);
  });

  it("une saisie vide ou absurde retombe sur le défaut", () => {
    const p = [art("Huile", 0, { seuil_alerte: 5 })];
    expect(listeACommander(p, { Huile: "" })[0].quantite).toBe(10);
    expect(listeACommander(p, { Huile: "0" })[0].quantite).toBe(10);
    expect(listeACommander(p, { Huile: "abc" })[0].quantite).toBe(10);
  });
});

describe("le message envoyé", () => {
  const lignes = () => listeACommander([
    art("Huile", 0, { marque: "Total" }),
    art("Filtre", 1),
  ]);

  it("LES RUPTURES SONT MARQUÉES", () => {
    /* Sans ça, celui qui reçoit la liste livre dans l'ordre qui
       l'arrange, et la boutique reste sans son article qui part le
       mieux. */
    const m = messageACommander(lignes(), "Ma Boutique", "30/12/2026");
    expect(m).toMatch(/Huile \(Total\) — RUPTURE/);
    expect(m).not.toMatch(/Filtre.*RUPTURE/);
  });

  it("LA MARQUE SUIT LE NOM", () => {
    /* Deux articles peuvent porter le même nom sous des marques
       différentes — c'est déjà arrivé en caisse. Sans elle, le
       fournisseur livre l'autre. */
    expect(messageACommander(lignes(), "B", "d")).toMatch(/Huile \(Total\)/);
  });

  it("la quantité précède l'article", () => {
    expect(messageACommander(lignes(), "B", "d")).toMatch(/• 4x Huile/);
  });

  it("le nom de la boutique et la date y sont", () => {
    const m = messageACommander(lignes(), "Ma Boutique", "30/12/2026");
    expect(m).toMatch(/Ma Boutique/);
    expect(m).toMatch(/30\/12\/2026/);
  });

  it("le compte des ruptures est annoncé", () => {
    expect(messageACommander(lignes(), "B", "d")).toMatch(/2 article\(s\), dont 1 en rupture/);
  });

  it("une liste vide ne produit pas de message", () => {
    /* Envoyer « à commander : rien » à un fournisseur le ferait douter. */
    expect(messageACommander([], "B", "d")).toBe("");
    expect(listeACommander([])).toEqual([]);
    expect(listeACommander()).toEqual([]);
  });
});

describe("CE N'EST PAS UNE COMMANDE", () => {
  it("l'envoi de la liste n'écrit rien dans `commandes`", () => {
    /* Le point qui protège le stock. Une commande sans fournisseur
       viendrait s'asseoir dans « Commandes en cours » et demanderait
       qu'on la marque reçue — ce qui entrerait du stock que personne
       n'a livré. */
    const src = readFileSync("src/components/Fournisseurs.jsx", "utf8");
    const i = src.indexOf("const envoyerLaListe");
    const j = src.indexOf("const commander", i);
    expect(i).toBeGreaterThan(-1);
    const corps = src.slice(i, j);
    expect(corps).not.toMatch(/from\("commandes"\)/);
    expect(corps).not.toMatch(/\.insert\(/);
  });

  it("et elle part sans numéro, pour aller à qui le patron veut", () => {
    const src = readFileSync("src/components/Fournisseurs.jsx", "utf8");
    const i = src.indexOf("const envoyerLaListe");
    const corps = src.slice(i, src.indexOf("const commander", i));
    expect(corps).toMatch(/envoyerWhatsApp\(""/);
  });

  it("le bouton prend toute la liste, pas un groupe de fournisseur", () => {
    const src = readFileSync("src/components/Fournisseurs.jsx", "utf8");
    expect(src).toMatch(/onClick=\{envoyerLaListe\}/);
    expect(src).toMatch(/listeACommander\(produits, qtes\)/);
  });
});
