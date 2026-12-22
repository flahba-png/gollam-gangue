/* LES ÉCRANS QUI RÉPONDENT, ET CEUX QUI REFUSENT — POUR DE BONNES RAISONS.

   Le 21 déc. 2026, le patron a comparé Gollam à un logiciel concurrent :
   « la manière dont on peut savoir les mouvements des boutiques différentes
   d'un coup ». Douze écrans de Gollam répondaient alors « Choisis une
   boutique précise ».

   Sept ont été ouverts : dettes fournisseurs, documents, transferts, bons de
   commande, caisse, fournisseurs, mouvements de stock. Tous en LECTURE
   SEULE — écrire demande de savoir dans quelle boutique on agit.

   Cinq restent fermés, et ce test écrit pourquoi, pour qu'on ne les ouvre
   pas un jour par symétrie :
     - la vente : on vend DANS une boutique ;
     - la discussion : une conversation appartient à une équipe ;
     - l'équipe : on embauche DANS une boutique ;
     - l'inventaire : on compte le stock qu'on a sous les yeux ;
     - les promotions : une remise s'applique à une boutique ;
     - les tranches de prix : un prix de gros se règle DANS une boutique ;
     - les taxes : un taux dépend du PAYS de la boutique.

   Ce garde lit le code source : un test de rendu ne verrait pas qu'un
   écran a été refermé par mégarde dans App.jsx. */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const APP = fs.readFileSync(path.resolve("src/App.jsx"), "utf-8");

const OUVERTS = {
  dettes_fourn: "DettesFournisseurs",
  documents: "Documents",
  transferts: "Transferts",
  bons_commande: "BonsCommande",
  caisse: "Cloture",
  fournisseurs: "Fournisseurs",
};

const FERMES = {
  "enregistrer une opération": "on vend DANS une boutique",
  "discuter avec son équipe": "une conversation appartient à une équipe",
  "gérer son équipe": "on embauche DANS une boutique",
  "faire l'inventaire": "on compte le stock qu'on a sous les yeux",
  "gérer ses promotions": "une remise s'applique à une boutique",
  "régler ses tranches de prix": "un prix de gros se règle DANS une boutique",
  "régler ses taxes": "un taux dépend du PAYS de la boutique",
};

describe("Vue toutes boutiques — ce qui est ouvert et ce qui reste fermé", () => {
  it.each(Object.entries(OUVERTS))(
    "l'onglet %s ne refuse plus la vue globale", (tab, composant) => {
      // Le composant est monté, et il reçoit la liste des boutiques.
      const i = APP.indexOf(`onglet === "${tab}"`);
      expect(i).toBeGreaterThan(-1);
      const bloc = APP.slice(i, i + 1400);
      expect(bloc).toContain(`<${composant}`);
      /* Deux façons de recevoir la portée, selon l'écran : la liste des
         boutiques pour ceux qui lisent eux-mêmes la base, le simple drapeau
         pour les transferts, dont les données étaient DÉJÀ chargées pour
         tout le propriétaire. Exiger la première partout ferait échouer un
         écran correct. */
      expect(
        bloc.includes("boutiqueIds={vueGlobale ?") || bloc.includes("vueGlobale={vueGlobale}")
      ).toBe(true);
    });

  it("les mouvements de stock montrent la liste et cachent le formulaire", () => {
    const i = APP.indexOf('<MouvementsStock');
    expect(i).toBeGreaterThan(-1);
    expect(APP.slice(i, i + 700)).toContain("vueGlobale={vueGlobale}");
  });

  it("SEULS SEPT ÉCRANS REFUSENT ENCORE, et chacun pour sa raison", () => {
    const refus = APP.match(/Choisis une boutique précise[^<]*/g) || [];
    expect(refus.length).toBe(7);
    Object.keys(FERMES).forEach(bout => {
      expect(refus.some(r => r.includes(bout))).toBe(true);
    });
  });

  it("CHAQUE ÉCRAN OUVERT SAIT NOMMER LA BOUTIQUE DE SA LIGNE", () => {
    /* Une liste mélangée sans le nom de la boutique est illisible : on voit
       une dette ou une facture sans savoir où aller. */
    ["DettesFournisseurs", "Documents", "BonsCommande", "Cloture", "Fournisseurs"]
      .forEach(c => {
        const src = fs.readFileSync(path.resolve(`src/components/${c}.jsx`), "utf-8");
        expect(src).toContain("nomsBoutiques[String(");
      });
    const mv = fs.readFileSync(path.resolve("src/components/MouvementsStock.jsx"), "utf-8");
    expect(mv).toContain("nomsBoutiques[String(");
    const tr = fs.readFileSync(path.resolve("src/components/Transferts.jsx"), "utf-8");
    // Les transferts nomment déjà leurs lieux par nomLieu().
    expect(tr).toContain("nomLieu(t.source_id)");
  });

  it("AUCUN ÉCRAN OUVERT NE LIT UNE SEULE BOUTIQUE PAR ERREUR", () => {
    ["DettesFournisseurs", "Documents", "BonsCommande", "Cloture", "Fournisseurs"]
      .forEach(c => {
        const src = fs.readFileSync(path.resolve(`src/components/${c}.jsx`), "utf-8");
        expect(src).toContain('.in("boutique_id", ids)');
      });
  });
});
