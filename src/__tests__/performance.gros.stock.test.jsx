import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";

vi.mock("../supabase", () => ({
  supabase: {
    from: () => { const b = { select:()=>b, eq:()=>b, order:()=>b, limit:()=>b, in:()=>b, gte:()=>b,
      insert:()=>b, update:()=>b, delete:()=>b, maybeSingle: async()=>({data:null,error:null}),
      then:(r)=>Promise.resolve({data:[],error:null}).then(r) }; return b; },
    rpc: async () => ({ data: [], error: null }),
    channel: () => ({ on(){return this;}, subscribe(){return this;} }), removeChannel: () => {},
  },
}));

import Dashboard from "../components/Dashboard";
import Historique from "../components/Historique";
import Stock from "../components/Stock";

const B = { id: "b1", nom: "Boutique Test", proprietaire_id: "u1" };
// Un gros client : 800 articles, dont beaucoup en rupture, et 5000 opérations.
const PROD = Array.from({ length: 800 }, (_, i) => ({ id: "p"+i, nom: "ARTICLE "+i, stock: i%40, prix_achat: 500, prix_vente: 1000, boutique_id: "b1" }));
const HIST = Array.from({ length: 5000 }, (_, i) => ({ id: i, type: "vente", texte: "Vente "+i, montant: 1000,
  heure: "10:00", date_iso: "2026-12-0"+(1+i%9), vendeur_nom: "Patron", boutique_id: "b1", created_at: "2026-12-09T10:00:00Z" }));

/* On ne mesure NI une durée, NI un rapport de durées. Ce fichier a essayé les
   deux, et les deux étaient faux :

   - un seuil absolu de 6 secondes : il tombait dans la suite complète et
     passait toujours seul. Il mesurait l'ordinateur du jour, pas le code.
   - un rapport entre deux durées : mesuré à 0,97x, puis à 4,0x quelques
     minutes plus tard sur le même code. On divise par une mesure très
     courte, et le bruit est multiplié d'autant.

   On compte donc ce qui est VRAIMENT en jeu : le nombre de lignes posées dans
   la page. Pagination veut dire que ce nombre ne grandit pas avec le
   catalogue. C'est déterministe — aucun bruit, aucune machine, aucun hasard.

   Mesuré le 9 déc. 2026 : avec la pagination, 800 articles ne posent que 60
   lignes ; sans elle, les 800. L'écran mettait alors 16 secondes à s'ouvrir. */

const lignesPosees = (motif) => (document.body.textContent.match(motif) || []).length;

describe("Un gros stock ne doit pas bloquer l'écran", () => {
  it("affiche 800 articles sans poser 800 lignes dans la page", () => {
    render(<Stock produits={PROD} boutiqueActive={B} estPatron perms={{}} historique={HIST} onStatut={()=>{}} onRefresh={()=>{}} />);
    const posees = lignesPosees(/ARTICLE \d+/g);

    expect(posees, `${posees} lignes posées pour 800 articles : la liste n'est plus paginée`)
      .toBeLessThan(200);
    expect(posees, "la première page doit quand même s'afficher").toBeGreaterThan(0);
    expect(document.body.textContent, "et le reste doit rester accessible").toMatch(/de plus/);
  });

  it("NE NOMME AUCUN ARTICLE SUR L'ACCUEIL — et dit quand même l'ampleur", () => {
    /* Ce garde visait d'abord « pas des CENTAINES d'alertes ». Depuis le
       23 déc. 2026, l'accueil n'en nomme plus AUCUN : la liste
       « Alertes stock » a été retirée parce qu'elle doublait « À
       racheter » avec une règle périmée (voir
       dashboard.une.seule.regle.test.js).

       L'intention de performance est donc dépassée, pas abandonnée — et
       elle vaut toujours d'être tenue : si quelqu'un remet une liste un
       jour, elle ne doit pas poser 800 lignes. */
    render(<Dashboard kpi={{ ca: 1, benefice: 1, dettes: 1, ventes: 1 }} produits={PROD}
      historique={HIST} credits={[]} boutique={B} boutiqueActive={B} onStatut={()=>{}} onRefresh={()=>{}} perms={{}} estPatron />);
    const nommes = lignesPosees(/ARTICLE \d+/g);

    expect(nommes, `${nommes} articles nommés sur l'accueil : la liste est revenue`).toBe(0);

    /* L'AMPLEUR, ELLE, DOIT RESTER LISIBLE. Retirer la liste ne doit pas
       avoir rendu l'accueil muet sur le stock : c'est la barre de
       proportions qui porte l'information maintenant. */
    expect(document.body.textContent).toMatch(/ÉTAT DU STOCK/);
    expect(document.body.textContent).toMatch(/en rupture/i);
  });

  it("affiche l'historique de 5000 opérations sans tout rendre", () => {
    render(<Historique historique={HIST} boutiqueActive={B} estPatron perms={{}} onStatut={()=>{}} onRefresh={()=>{}} joursCharges={180} />);
    const operations = lignesPosees(/Vente \d+/g);

    expect(operations, `${operations} opérations posées sur 5000 : l'historique n'est plus limité`)
      .toBeLessThan(500);
  });
});
