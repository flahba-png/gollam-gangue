import React from "react";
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

// Seuil large : on ne mesure pas la vitesse exacte de la machine, on attrape
// une régression de structure (une liste de 800 lignes rendue d'un coup).
// L'écran Stock mettait 16 s ici avant d'être paginé.
const SEUIL = 6000;

const duree = (el) => { const t0 = performance.now(); render(el); return performance.now() - t0; };

describe("Un gros stock ne doit pas bloquer l'écran", () => {
  it("affiche le Stock sans rendre les 800 lignes d'un coup", () => {
    const ms = duree(<Stock produits={PROD} boutiqueActive={B} estPatron perms={{}} historique={HIST} onStatut={()=>{}} onRefresh={()=>{}} />);
    expect(ms).toBeLessThan(SEUIL);
    // Seule la 1re page est dans le document.
    expect(document.body.textContent).toMatch(/de plus/);
  });

  it("n'affiche pas des centaines d'alertes de rupture sur l'accueil", () => {
    const ms = duree(<Dashboard kpi={{ ca: 1, benefice: 1, dettes: 1, ventes: 1 }} produits={PROD}
      historique={HIST} credits={[]} boutique={B} boutiqueActive={B} onStatut={()=>{}} onRefresh={()=>{}} perms={{}} estPatron />);
    expect(ms).toBeLessThan(SEUIL);
    expect(document.body.textContent).toMatch(/en rupture/);
  });

  it("affiche l'historique de 5000 opérations sans tout rendre", () => {
    const ms = duree(<Historique historique={HIST} boutiqueActive={B} estPatron perms={{}} onStatut={()=>{}} onRefresh={()=>{}} joursCharges={180} />);
    expect(ms).toBeLessThan(SEUIL);
  });
});
