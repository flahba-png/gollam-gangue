/* LE BON DE TRANSFERT — 30 décembre 2026.

   « Dans l'écran des transferts, on doit pouvoir imprimer un mouvement
   de transfert. Vrai ou faux ? »

   Vrai : c'était le seul mouvement de marchandise de l'application sans
   papier. La vente a son bon de vente, la commande son bon de commande,
   et des cartons qui partent d'une boutique pour une autre n'avaient
   rien — personne ne signait au départ, donc rien ne disait ce qui
   avait été confié.

   CE QUE CE FICHIER GARDE AVANT TOUT : qu'un bon de départ ne puisse
   jamais passer pour une preuve de livraison. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import {
  bonDeTransfert, messageTransfert, mentionDe, MENTIONS, PIED,
} from "../bonTransfert";

const tr = (extra = {}) => ({
  id: "abcdef12-3456", source_id: "s1", dest_id: "d1",
  produit_nom: "Huile moteur", quantite: 3, prix_achat: 4000,
  prix_vente: 6000, statut: "en_attente", date_envoi: "30/12/2026", ...extra,
});
const lieu = (id) => ({ s1: "Issia", d1: "Duékoué" }[id] || "?");

describe("LE BON NE MENT JAMAIS SUR CE QU'IL PROUVE", () => {
  it("en attente, il dit qu'il atteste le DÉPART, pas l'arrivée", () => {
    /* Le point le plus important du fichier. Sans cette mention, le
       papier du départ se présenterait comme un reçu, et on chercherait
       une marchandise que personne n'a jamais validée. */
    const b = bonDeTransfert(tr(), lieu);
    expect(b.mention).toMatch(/EN ATTENTE DE RÉCEPTION/);
    expect(b.mention).toMatch(/parti/);
    expect(b.mention).toMatch(/pas ce qui est arrivé/);
  });

  it("reçu, il le dit clairement", () => {
    expect(bonDeTransfert(tr({ statut: "recu" }), lieu).mention)
      .toMatch(/RÉCEPTION VALIDÉE/);
  });

  it("REFUSÉ OU ANNULÉ, IL ANNONCE QU'IL NE VAUT PLUS RIEN", () => {
    /* Un bon réimprimé après coup circulerait comme s'il était valide.
       On ne se tait pas sur un transfert mort. */
    expect(bonDeTransfert(tr({ statut: "refuse" }), lieu).mention)
      .toMatch(/REFUSÉ.*ne vaut plus/);
    expect(bonDeTransfert(tr({ statut: "annule" }), lieu).mention)
      .toMatch(/ANNULÉ.*ne vaut plus/);
  });

  it("un état inconnu retombe sur la mention la plus prudente", () => {
    /* Si un statut nouveau apparaît un jour, le bon doit se taire sur la
       livraison plutôt que de l'affirmer. */
    expect(mentionDe("quelque_chose_de_neuf")).toBe(MENTIONS.en_attente);
    expect(mentionDe(undefined)).toBe(MENTIONS.en_attente);
  });

  it("chaque état a sa mention, et aucune ne parle de livraison acquise", () => {
    for (const [etat, texte] of Object.entries(MENTIONS)) {
      expect(texte.length, etat).toBeGreaterThan(20);
      if (etat !== "recu") expect(texte, etat).not.toMatch(/reçue au stock/i);
    }
  });
});

describe("ce que le bon montre", () => {
  it("LE PRIX N'Y EST PAS", () => {
    /* Un transfert n'est pas une vente : rien à payer, aucun bénéfice.
       Afficher le prix d'achat ferait croire à une facture entre les deux
       lieux, et surtout exposerait la marge au transporteur et à
       quiconque tient le papier. */
    const b = bonDeTransfert(tr(), lieu);
    expect(b.avecPrix).toBe(false);
    expect(b.total_ht).toBe(0);
    expect(b.total_ttc).toBe(0);
    expect(b.lignes[0].pu).toBe(0);
  });

  it("l'article et la quantité y sont", () => {
    const b = bonDeTransfert(tr(), lieu);
    expect(b.lignes).toHaveLength(1);
    expect(b.lignes[0]).toMatchObject({ nom: "Huile moteur", qte: 3 });
  });

  it("le lieu destinataire est nommé, pas son identifiant", () => {
    expect(bonDeTransfert(tr(), lieu).client).toBe("Duékoué");
    expect(bonDeTransfert(tr(), lieu).labelDestinataire).toBe("VERS");
  });

  it("aucun téléphone : le destinataire est un lieu, pas une personne", () => {
    expect(bonDeTransfert(tr(), lieu).client_phone).toBe("");
  });

  it("LE PIED NE DIT PAS « MERCI POUR VOTRE CONFIANCE »", () => {
    /* Le papier circule entre deux boutiques du même patron. Il sert à
       pointer, donc il dit comment pointer. */
    const b = bonDeTransfert(tr(), lieu);
    expect(b.piedNote).toBe(PIED);
    expect(b.piedNote).toMatch(/pointer/i);
    expect(b.piedNote).not.toMatch(/confiance/i);
  });

  it("une quantité absente ne casse pas le bon", () => {
    expect(bonDeTransfert(tr({ quantite: null }), lieu).lignes[0].qte).toBe(0);
    expect(bonDeTransfert(tr({ produit_nom: "" }), lieu).lignes[0].nom).toBe("(sans nom)");
  });

  it("sans transfert, pas de bon", () => {
    expect(bonDeTransfert(null)).toBeNull();
    expect(bonDeTransfert(undefined)).toBeNull();
  });
});

describe("le message qui accompagne", () => {
  it("IL NOMME LES DEUX LIEUX", () => {
    /* Celui qui reçoit le papier sur WhatsApp n'est pas forcément celui
       qui l'a envoyé : « 3x Huile » sans origine ni destination ne dit
       rien à personne. */
    const m = messageTransfert(tr(), lieu);
    expect(m).toMatch(/Issia → Duékoué/);
  });

  it("il répète l'état, pour qui ne regarde que le texte", () => {
    expect(messageTransfert(tr(), lieu)).toMatch(/atteste ce qui est parti/);
    expect(messageTransfert(tr({ statut: "refuse" }), lieu)).toMatch(/REFUSÉ/);
    expect(messageTransfert(tr({ statut: "annule" }), lieu)).toMatch(/ANNULÉ/);
    expect(messageTransfert(tr({ statut: "recu" }), lieu)).toMatch(/validée/);
  });

  it("la quantité précède l'article", () => {
    expect(messageTransfert(tr(), lieu)).toMatch(/• 3x Huile moteur/);
  });

  it("sans transfert, pas de message", () => {
    expect(messageTransfert(null)).toBe("");
  });
});

describe("l'écran sort le bon au départ ET à l'arrivée", () => {
  const SRC = readFileSync("src/components/Transferts.jsx", "utf8");

  it("un bouton existe dans la liste des envois", () => {
    /* Le geste principal : le transporteur doit l'avoir en main AVANT de
       partir. */
    expect(SRC).toMatch(/sortirLeBon/);
    expect((SRC.match(/onClick=\{\(\) => sortirLeBon\(t\)\}/g) || []).length)
      .toBeGreaterThanOrEqual(2);
  });

  it("et le bon part sans numéro, pour aller à qui de droit", () => {
    expect(SRC).toMatch(/envoyerWhatsApp\(""/);
  });

  it("SORTIR UN BON NE CHANGE AUCUN STOCK ET AUCUN STATUT", () => {
    /* Un papier qui se contenterait d'être imprimé ne doit toucher ni le
       stock ni l'état du transfert. Sinon imprimer deux fois
       réceptionnerait deux fois. */
    const i = SRC.indexOf("const sortirLeBon");
    const corps = SRC.slice(i, SRC.indexOf("const valider", i));
    expect(i).toBeGreaterThan(-1);
    expect(corps).not.toMatch(/\.update\(/);
    expect(corps).not.toMatch(/\.insert\(/);
    expect(corps).not.toMatch(/from\("produits"\)/);
    expect(corps).not.toMatch(/from\("transferts"\)/);
  });
});

describe("le document sait porter une mention et un pied libres", () => {
  const DOC = readFileSync("src/imageDocument.js", "utf8");

  it("la mention est réservée dans la hauteur AVANT que le tableau commence", () => {
    /* Déclarée après `HAUT`, la hauteur était calculée sans elle et le
       tableau passait par-dessus le texte. */
    const iMention = DOC.indexOf("const hMention");
    const iHaut = DOC.indexOf("const HAUT");
    expect(iMention).toBeGreaterThan(-1);
    expect(iMention).toBeLessThan(iHaut);
    expect(DOC).toMatch(/const HAUT = \(avecTel \? 330 : 300\) \+ hMention/);
  });

  it("et les deux champs restent facultatifs", () => {
    /* Sans eux, rien ne change pour les reçus, les bons de vente et les
       bons de commande — qui ne les passent pas. */
    expect(DOC).toMatch(/doc\?\.mention \|\| ""/);
    expect(DOC).toMatch(/doc\?\.piedNote \|\|/);
  });
});
