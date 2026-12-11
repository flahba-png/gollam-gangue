import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import { genererImageDocument, partagerDocumentImage, PAS_DE_PARTAGE, LIGNES_MAX, DELAI_LOGO } from "../imageDocument";

/* IMAGE D'UN DOCUMENT POUR WHATSAPP.

   « Dans les bons de commande, les messages WhatsApp ne peuvent pas être
   un fichier PDF ? » — le patron, 11 déc. 2026.

   Un lien wa.me ne transporte QUE du texte : c'est WhatsApp qui en
   décide, aucune pièce jointe n'y passe. Le vrai envoi de fichier se fait
   par le partage du téléphone, déjà utilisé pour les affiches promo.

   Image plutôt que PDF : elle s'affiche DANS la conversation, sans
   téléchargement ni lecteur à installer, sur le téléphone le plus
   modeste. Et aucune bibliothèque ajoutée — une bibliothèque PDF, c'est
   une centaine de Ko à charger avant d'envoyer une commande.

   jsdom ne dessine pas : on remplace le contexte par un mouchard qui
   retient chaque texte écrit. On vérifie ainsi le CONTENU de l'image,
   pas seulement qu'elle a été produite. */

let textes = [];

const faireContexte = () => ({
  fillText: (t) => { textes.push(String(t)); },
  measureText: (t) => ({ width: String(t).length * 11 }),  // ~11 px par caractère
  fillRect: () => {}, drawImage: () => {}, beginPath: () => {},
  arc: () => {}, fill: () => {}, save: () => {}, restore: () => {}, clip: () => {},
  set fillStyle(_) {}, set font(_) {}, set textAlign(_) {}, set textBaseline(_) {},
});

const BOUTIQUE = { nom: "Ets Démo", siege: "Ville-Test", infos_paiement: "Wave 00 00" };

beforeEach(() => {
  textes = [];
  HTMLCanvasElement.prototype.getContext = vi.fn(faireContexte);
  HTMLCanvasElement.prototype.toBlob = function (cb) { cb(new Blob(["x"], { type: "image/png" })); };
});
afterEach(() => { vi.restoreAllMocks(); });

const dessine = (motif) => textes.some(t => (motif instanceof RegExp ? motif.test(t) : t.includes(motif)));

const VENTE = {
  type: "facture", numero: "FAC-0002", date: "11/12/2026", client: "Client Démo",
  lignes: [{ nom: "BOUGIE", qte: 1, pu: 496 }, { nom: "PNEU", qte: 1, pu: 8000 }],
  total_ht: 8496, total_ttc: 8496,
};

describe("ce que l'image dit", () => {
  it("un document de vente s'intitule BON DE VENTE, jamais FACTURE", async () => {
    await genererImageDocument(VENTE, BOUTIQUE);
    expect(dessine("BON DE VENTE")).toBe(true);
    // Le titre est le seul garde-fou légal : il ne doit pas fuir ici.
    expect(textes.some(t => t.includes("FACTURE"))).toBe(false);
  });

  it("le nom de la boutique, le numéro et la date y sont", async () => {
    await genererImageDocument(VENTE, BOUTIQUE);
    expect(dessine("Ets Démo")).toBe(true);
    expect(dessine("FAC-0002")).toBe(true);
    expect(dessine("11/12/2026")).toBe(true);
    expect(dessine("Client Démo")).toBe(true);
  });

  it("chaque article y figure avec sa quantité", async () => {
    await genererImageDocument(VENTE, BOUTIQUE);
    expect(dessine("BOUGIE")).toBe(true);
    expect(dessine("PNEU")).toBe(true);
  });

  it("sans numéro, on n'écrit pas « N° — »", async () => {
    // Un papier remis à quelqu'un avec un tiret à la place du numéro fait
    // brouillon.
    await genererImageDocument({ ...VENTE, numero: null }, BOUTIQUE);
    expect(dessine(/N°/)).toBe(false);
  });
});

describe("les totaux ne se répètent pas", () => {
  /* « Sous-total 8 496 F, Total HT 8 496 F, TOTAL 8 496 F » — trois fois
     le même nombre sur le papier imprimé, signalé par le patron. Sans
     remise ni TVA, les deux premières lignes n'apprennent rien. */

  it("sans remise ni TVA : le TOTAL seul", async () => {
    await genererImageDocument(VENTE, BOUTIQUE);
    expect(dessine("TOTAL")).toBe(true);
    expect(dessine("Sous-total")).toBe(false);
    expect(dessine("Total HT")).toBe(false);
  });

  it("avec une remise, le sous-total reprend son sens", async () => {
    await genererImageDocument({ ...VENTE, remise: 1000 }, BOUTIQUE);
    expect(dessine("Sous-total")).toBe(true);
    expect(dessine("Remise")).toBe(true);
  });

  it("avec de la TVA, le total HT reprend le sien", async () => {
    await genererImageDocument({ ...VENTE, taux_tva: 18 }, BOUTIQUE);
    expect(dessine("Total HT")).toBe(true);
    expect(dessine("TVA (18%)")).toBe(true);
    expect(dessine("TOTAL TTC")).toBe(true);
  });
});

describe("un bon de commande fournisseur", () => {
  const BON = {
    titre: "BON DE COMMANDE", labelDestinataire: "FOURNISSEUR", date: "11/12/2026",
    client: "Ets Fournisseur", lignes: [{ nom: "Bougie NGK", qte: 24, pu: 400 }],
    total_ht: 9600, total_ttc: 9600,
  };

  it("porte son propre titre, sans toucher aux libellés des documents", async () => {
    await genererImageDocument(BON, BOUTIQUE);
    expect(dessine("BON DE COMMANDE")).toBe(true);
    expect(dessine("FOURNISSEUR")).toBe(true);
    expect(dessine("DESTINATAIRE")).toBe(false);
  });

  it("sans prix d'achat renseignés, on n'imprime pas « 0 F » partout", async () => {
    await genererImageDocument({ ...BON, avecPrix: false }, BOUTIQUE);
    expect(dessine("Bougie NGK")).toBe(true);
    expect(dessine("P.U.")).toBe(false);
    expect(dessine("TOTAL")).toBe(false);
  });
});

describe("une commande très longue", () => {
  const beaucoup = Array.from({ length: LIGNES_MAX + 7 }, (_, i) => ({ nom: `Article ${i + 1}`, qte: 1, pu: 100 }));

  it("s'arrête avant de devenir illisible, et le dit", async () => {
    await genererImageDocument({ ...VENTE, lignes: beaucoup }, BOUTIQUE);
    expect(dessine(`Article ${LIGNES_MAX}`)).toBe(true);
    expect(dessine(`Article ${LIGNES_MAX + 1}`)).toBe(false);
    // Sans cette mention, le fournisseur croirait la commande terminée.
    expect(dessine(/et 7 autres articles/)).toBe(true);
  });

  it("une désignation bavarde est coupée, pas superposée au prix", async () => {
    const long = "Pneu arrière renforcé très longue désignation qui déborde largement de la colonne";
    await genererImageDocument({ ...VENTE, lignes: [{ nom: long, qte: 1, pu: 100 }] }, BOUTIQUE);
    expect(dessine("…")).toBe(true);
    expect(dessine(long)).toBe(false);
  });
});

describe("l'envoi sur WhatsApp", () => {
  const MESSAGE = "Bonjour, voici la commande";

  it("envoie le fichier ET garde le message", async () => {
    // Le patron : « on peut garder le message en même temps ».
    const share = vi.fn(async () => {});
    navigator.canShare = () => true;
    navigator.share = share;

    const r = await partagerDocumentImage(VENTE, BOUTIQUE, MESSAGE, vi.fn());
    expect(r).toBe(true);
    const envoi = share.mock.calls[0][0];
    expect(envoi.files).toHaveLength(1);
    expect(envoi.files[0].name).toMatch(/\.png$/);
    expect(envoi.text).toBe(MESSAGE);
  });

  it("le fichier porte un nom reconnaissable", async () => {
    const share = vi.fn(async () => {});
    navigator.canShare = () => true;
    navigator.share = share;
    await partagerDocumentImage(VENTE, BOUTIQUE, MESSAGE, vi.fn());
    expect(share.mock.calls[0][0].files[0].name).toContain("bon-de-vente");
  });

  it("là où le partage de fichier n'existe pas, on ne laisse personne bloqué", async () => {
    // Ordinateur, vieux navigateur : l'image se télécharge, et l'appelant
    // sait qu'il doit envoyer le texte.
    navigator.canShare = undefined;
    const statut = vi.fn();
    const clic = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();

    const r = await partagerDocumentImage(VENTE, BOUTIQUE, MESSAGE, statut);
    expect(r).toBe(PAS_DE_PARTAGE);
    expect(clic).toHaveBeenCalled();
    expect(statut).toHaveBeenCalledWith(expect.stringContaining("WhatsApp"));
  });

  it("annuler le partage n'est pas une erreur : on ne crie pas dessus", async () => {
    navigator.canShare = () => true;
    navigator.share = vi.fn(async () => { const e = new Error("annulé"); e.name = "AbortError"; throw e; });
    const statut = vi.fn();
    const r = await partagerDocumentImage(VENTE, BOUTIQUE, MESSAGE, statut);
    expect(r).toBe(false);
    expect(statut).not.toHaveBeenCalled();
  });

  it("une vraie panne, elle, se dit", async () => {
    navigator.canShare = () => true;
    navigator.share = vi.fn(async () => { throw new Error("rien ne va"); });
    const statut = vi.fn();
    const r = await partagerDocumentImage(VENTE, BOUTIQUE, MESSAGE, statut);
    expect(r).toBe(false);
    expect(statut).toHaveBeenCalledWith(expect.stringContaining("Impossible"));
  });

  it("un logo qui ne répond pas ne bloque pas l'envoi", async () => {
    /* Un logo CASSÉ déclenche onerror. Un logo qui NE RÉPOND PAS, sur un
       réseau faible, ne déclenche rien : l'envoi restait bloqué sur
       « Préparation… » sans fin. Trouvé parce que ce test ne finissait
       jamais. */
    vi.useFakeTimers();
    navigator.canShare = () => true;
    navigator.share = vi.fn(async () => {});
    const promesse = partagerDocumentImage(VENTE, { ...BOUTIQUE, logo: "http://muet.invalide/x.png" }, MESSAGE, vi.fn());
    await vi.advanceTimersByTimeAsync(DELAI_LOGO + 100);
    vi.useRealTimers();
    await expect(promesse).resolves.toBe(true);
  });
});

describe("le branchement dans les écrans", () => {
  it("les bons de commande retombent sur le texte si le partage manque", () => {
    const src = fs.readFileSync("src/components/Fournisseurs.jsx", "utf8");
    expect(src).toContain("partagerDocumentImage");
    expect(src).toMatch(/PAS_DE_PARTAGE\) envoyerWhatsApp/);
  });

  it("le document imprimé n'imprime plus tout seul", () => {
    /* Avec le bouton WhatsApp dans la barre, l'impression automatique
       sautait devant au bout de 400 ms. */
    const src = fs.readFileSync("src/documents.js", "utf8");
    expect(src).not.toMatch(/setTimeout\([^)]*w\.print\(\)/);
  });

  it("la barre d'impression propose le bouton WhatsApp", () => {
    const src = fs.readFileSync("src/impression.js", "utf8");
    expect(src).toContain("gollamPartager");
    expect(src).toContain("btn-wa");
  });
});
