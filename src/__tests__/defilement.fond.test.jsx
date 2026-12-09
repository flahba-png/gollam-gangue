import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";
import { useBloquerFond } from "../defilement";

vi.mock("../supabase", () => ({ supabase: {
  from: () => { const b = { select:()=>b, eq:()=>b, order:()=>b, limit:()=>b,
    then:(r)=>Promise.resolve({data:[],error:null}).then(r) }; return b; },
  rpc: async () => ({ data: [], error: null }),
} }));

function Panneau({ ouvert }) {
  useBloquerFond(ouvert);
  return <div>panneau</div>;
}

describe("Un panneau ouvert ne doit pas laisser défiler ce qu'il y a derrière", () => {
  it("fige la page tant que le panneau est ouvert, et la libère après", () => {
    const vue = render(<Panneau ouvert />);
    // Avant correction : rien ne retenait le document. On ouvrait le menu
    // « Plus », on glissait le doigt dedans, et c'est l'écran de derrière
    // qui bougeait.
    expect(document.body.style.position).toBe("fixed");
    expect(document.body.style.overflow).toBe("hidden");
    vue.unmount();
    expect(document.body.style.position).toBe("");
    expect(document.body.style.overflow).toBe("");
  });

  it("ne touche à rien quand le panneau est fermé", () => {
    render(<Panneau ouvert={false} />);
    expect(document.body.style.position).toBe("");
  });

  it("rend la page exactement là où le lecteur l'avait laissée", () => {
    window.scrollTo(0, 0);
    Object.defineProperty(window, "scrollY", { value: 540, configurable: true });
    const rendu = vi.spyOn(window, "scrollTo");
    const vue = render(<Panneau ouvert />);
    expect(document.body.style.top).toBe("-540px");
    vue.unmount();
    expect(rendu).toHaveBeenCalledWith(0, 540);
  });
});

import ProduitSelect from "../components/ProduitSelect";

describe("Un nom de produit très long ne doit pas élargir sa rangée", () => {
  const LONG = { id: "p1", nom: "CHAINE DE TRANSMISSION COMPLETE AVEC PIGNON ARRIERE", stock: 4, prix_achat: 4500, prix_vente: 8000 };

  it("la pilule du produit choisi peut rétrécir et coupe le nom", () => {
    const { container } = render(<ProduitSelect produits={[LONG]} value="p1" onSelect={()=>{}} />);
    const nom = [...container.querySelectorAll("span")]
      .find(e => e.textContent === LONG.nom);
    expect(nom).toBeTruthy();
    // `textOverflow: ellipsis` ne sert à rien sans `minWidth: 0` sur le
    // parent souple : c'est ce qui poussait le bouton d'à côté hors de l'écran.
    expect(nom.style.textOverflow).toBe("ellipsis");
    expect(nom.style.minWidth).toBe("0px");
    expect(nom.parentElement.style.minWidth).toBe("0px");
  });
});
