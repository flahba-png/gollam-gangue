import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import fs from "node:fs";

/* « Quand j'envoie un message, ça me paraît bizarre. » — 11 déc. 2026.

   Deux défauts bien réels :

   1. L'ENVOI ÉTAIT MUET. Le texte quittait la boîte de saisie et RIEN ne
      s'affichait tant que le serveur n'avait pas répondu. Sur un réseau
      faible, plusieurs secondes de silence : on croit que c'est perdu, on
      renvoie, et on se retrouve avec deux messages — ou aucun. L'envoi
      d'une PHOTO affichait déjà un indicateur ; le texte, non.

   2. LE DÉFILEMENT SAUTAIT. scrollIntoView fait défiler le premier parent
      qui défile — souvent la page entière, pas la liste. */

let resultatInsert = { error: null };
const insertions = [];

vi.mock("../supabase", () => ({
  supabase: {
    from: () => {
      const b = {
        select: () => b, eq: () => b, is: () => b, order: () => b, limit: () => b,
        update: () => b, delete: () => b,
        insert: (ligne) => { insertions.push(ligne); return Promise.resolve(resultatInsert); },
        then: (r) => Promise.resolve({ data: [], error: null }).then(r),
      };
      return b;
    },
    channel: () => ({ on: function () { return this; }, subscribe: function () { return this; } }),
    removeChannel: () => {},
    storage: { from: () => ({ createSignedUrls: async () => ({ data: [], error: null }) }) },
  },
}));

import Chat from "../components/Chat";

const BOUTIQUE = { id: "b1", nom: "Quincaillerie", proprietaire_id: "patron" };
const poser = () => render(
  <Chat boutiqueActive={BOUTIQUE} userId="moi" monNom="Patron" onStatut={vi.fn()} />
);

const ecrireEtEnvoyer = async (texte) => {
  const champ = await screen.findByPlaceholderText(/Message/i);
  fireEvent.change(champ, { target: { value: texte } });
  fireEvent.submit(champ.closest("form"));
};

beforeEach(() => { insertions.length = 0; resultatInsert = { error: null }; });

describe("le message ne part plus en silence", () => {
  it("il apparaît tout de suite, marqué « envoi… »", async () => {
    resultatInsert = new Promise(() => {}); // le serveur ne répond jamais
    poser();
    await ecrireEtEnvoyer("Awa, passe prendre les ciments");
    expect(await screen.findByText("Awa, passe prendre les ciments")).toBeInTheDocument();
    expect(screen.getByText("envoi…")).toBeInTheDocument();
  });

  it("la boîte de saisie se vide : on peut enchaîner", async () => {
    resultatInsert = new Promise(() => {});
    poser();
    await ecrireEtEnvoyer("Premier");
    const champ = screen.getByPlaceholderText(/Message/i);
    await waitFor(() => expect(champ.value).toBe(""));
  });

  it("une fois confirmé, il ne reste pas en double", async () => {
    poser();
    await ecrireEtEnvoyer("Bonjour");
    await waitFor(() => expect(screen.queryByText("envoi…")).not.toBeInTheDocument());
  });
});

describe("quand le réseau lâche", () => {
  it("le message RESTE à l'écran, marqué non envoyé", async () => {
    resultatInsert = { error: { message: "réseau indisponible" } };
    poser();
    await ecrireEtEnvoyer("Awa, passe prendre les ciments");
    expect(await screen.findByText("Non envoyé")).toBeInTheDocument();
    // Le texte n'est pas perdu : il est sous les yeux du commerçant.
    expect(screen.getByText("Awa, passe prendre les ciments")).toBeInTheDocument();
  });

  it("on peut le renvoyer", async () => {
    resultatInsert = { error: { message: "réseau indisponible" } };
    poser();
    await ecrireEtEnvoyer("Deuxième essai");
    await screen.findByText("Non envoyé");
    expect(insertions).toHaveLength(1);

    resultatInsert = { error: null };
    fireEvent.click(screen.getByText("Renvoyer"));
    await waitFor(() => expect(insertions).toHaveLength(2));
    expect(insertions[1].texte).toBe("Deuxième essai");
  });

  it("renvoyer ne crée pas un doublon à l'écran", async () => {
    resultatInsert = { error: { message: "coupé" } };
    poser();
    await ecrireEtEnvoyer("Une seule fois");
    await screen.findByText("Non envoyé");
    fireEvent.click(screen.getByText("Renvoyer"));
    await waitFor(() => expect(screen.getAllByText("Une seule fois")).toHaveLength(1));
  });

  it("on peut aussi l'abandonner", async () => {
    resultatInsert = { error: { message: "coupé" } };
    poser();
    await ecrireEtEnvoyer("À jeter");
    await screen.findByText("Non envoyé");
    fireEvent.click(screen.getByText("Supprimer"));
    await waitFor(() => expect(screen.queryByText("À jeter")).not.toBeInTheDocument());
  });
});

describe("le défilement", () => {
  const src = fs.readFileSync("src/components/Chat.jsx", "utf8");

  it("on fait défiler la LISTE, pas la page entière", () => {
    /* scrollIntoView remonte jusqu'au premier parent qui défile : c'était
       souvent la page, et toute l'app sautait. */
    expect(src, "scrollIntoView fait sauter la page entière").not.toMatch(/\.scrollIntoView\(/);
    expect(src).toContain("listeRef");
  });

  it("on ne ramène pas de force quelqu'un qui relit plus haut", () => {
    expect(src).toContain("PRES_DU_BAS");
    expect(src).toMatch(/scrollHeight - el\.scrollTop - el\.clientHeight/);
  });

  it("mais MON message me ramène toujours en bas", () => {
    // Je viens de l'écrire : je dois le voir. C'était le défaut de ma
    // première version du correctif, trouvé en regardant l'écran.
    // On vise le bloc lui-même : chercher le mot ne prouve rien, la
    // déclaration pouvant rester alors que l'effet a disparu.
    expect(src).toMatch(/if \(forcerBasRef\.current\) \{[\s\S]{0,160}descendre\(el, true\)/);
    // Et il doit être ARMÉ au moment où j'envoie.
    expect(src).toMatch(/forcerBasRef\.current = true;\s*\n\s*setEnAttente/);
  });

  it("un vieux téléphone sans scrollTo ne plante pas", () => {
    // Beaucoup de nos commerçants ont des appareils anciens.
    expect(src).toContain('typeof el.scrollTo === "function"');
    expect(src).toContain("else el.scrollTop = el.scrollHeight;");
  });

  it("l'ouverture se fait directement en bas, sans glissement", () => {
    expect(src).toContain("premierRenduRef");
    expect(src).toMatch(/el\.scrollTop = el\.scrollHeight/);
  });

  it("la hauteur est mesurée, plus devinée", () => {
    /* Elle valait calc(100dvh - 200px). Selon l'appareil — et sur
       ordinateur, où la barre du bas devient latérale — la liste
       débordait ou laissait un trou, et la page défilait EN PLUS de la
       liste. Deux ascenseurs pour un écran : c'est ça qui paraissait
       bizarre. */
    expect(src, "la hauteur devinée est revenue").not.toMatch(/height: "calc\(100dvh/);
    expect(src).toContain("getBoundingClientRect");
    expect(src).toContain("orientationchange");
  });
});
