import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";
import fs from "node:fs";

const URL_PUBLIQUE = "https://xyz.supabase.co/storage/v1/object/public/chat-media/b1/1733700000000_a1b2c3.jpg";
const MESSAGE = {
  id: 1, boutique_id: "b1", expediteur_id: "u2", expediteur_nom: "Employé",
  texte: "", media_url: URL_PUBLIQUE, media_type: "image",
  destinataire_id: null, created_at: new Date().toISOString(),
};

const signes = vi.fn(async (chemins) => ({
  data: chemins.map(c => ({ signedUrl: `https://signe.test/${c}?token=abc` })), error: null,
}));

vi.mock("../supabase", () => ({
  supabase: {
    from: (table) => {
      const b = {
        select: () => b, eq: () => b, order: () => b, limit: () => b,
        insert: () => b, update: () => b, delete: () => b,
        then: (r) => Promise.resolve({
          data: table === "messages" ? [MESSAGE] : [], error: null,
        }).then(r),
      };
      return b;
    },
    rpc: async () => ({ data: null, error: { message: "non" } }),
    channel: () => ({ on: function () { return this; }, subscribe: function () { return this; } }),
    removeChannel: () => {},
    storage: { from: () => ({ createSignedUrls: signes, upload: async () => ({ error: null }) }) },
  },
}));

import Chat from "../components/Chat";

describe("Photos et notes vocales du chat : plus d'URL publique", () => {
  it("demande une URL signée et affiche celle-là, pas l'URL publique", async () => {
    render(<Chat boutiqueActive={{ id: "b1", nom: "Boutique Test", proprietaire_id: "u1" }}
      userId="u1" monNom="Patron" onStatut={() => {}} />);

    await waitFor(() => expect(signes).toHaveBeenCalled());
    // Le chemin demandé est bien celui du fichier, dans le dossier de la boutique.
    expect(signes.mock.calls[0][0]).toEqual(["b1/1733700000000_a1b2c3.jpg"]);

    const img = await waitFor(() => {
      const e = document.querySelector("img[alt='photo']");
      if (!e || !e.getAttribute("src").startsWith("https://signe.test/")) throw new Error("pas encore signée");
      return e;
    });
    // Avant correction, c'était l'URL publique : n'importe qui pouvait lister
    // le stockage avec la clé publique de l'app et télécharger les photos de
    // toutes les boutiques.
    expect(img.getAttribute("src")).not.toBe(URL_PUBLIQUE);
  });

  it("le code ne construit plus d'URL publique pour le chat", () => {
    const src = fs.readFileSync("src/components/Chat.jsx", "utf8");
    expect(src).not.toMatch(/getPublicUrl/);
  });
});
