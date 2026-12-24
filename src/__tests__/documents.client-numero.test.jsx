/* Un devis ou une facture sans numéro ne s'envoie à personne.

   L'écran Documents tenait sa propre liste de clients, rangée par nom.
   La personne notée « Ahmad » un jour et « Flaba » le lendemain y figurait
   deux fois ; choisir l'orthographe qui n'avait pas le numéro produisait un
   document qu'on ne pouvait ni envoyer par WhatsApp ni rattacher à qui que
   ce soit.

   C'était le dernier écran à appliquer sa propre règle. Gollam parle du même
   client à six endroits : si l'un d'eux compte autrement, c'est lui qu'on
   croira le jour où les chiffres se contrediront. */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

vi.mock("../supabase", () => {
  const b = {
    /* `in` MANQUAIT — 24 décembre 2026.

       L'écran lit ses documents avec `.select("*").in("boutique_id",
       ids)`. Ce faux client s'arrêtait à `select` et `eq` : l'appel
       partait sur `undefined.in(...)`, la promesse était rejetée, et
       personne ne l'attrapait.

       Le test passait quand même — il ne regardait pas ce chargement
       — mais vitest comptait le rejet, et la suite SORTAIT EN ERREUR
       avec zéro test raté. Seize fois. Un code de sortie rouge en
       permanence n'apprend plus rien : on arrête de le lire, et le
       jour où il signale une vraie panne, personne ne le voit.

       Un faux client doit répondre à tout ce que le vrai sait faire,
       même à ce que le test ne vérifie pas. */
    select: () => b, eq: () => b, in: () => b, limit: () => b,
    order: () => Promise.resolve({ data: [], error: null }),
    insert: () => Promise.resolve({ data: null, error: null }),
    then: (r) => Promise.resolve({ data: [], error: null }).then(r),
  };
  return { supabase: { from: () => b } };
});
vi.mock("../defilement", () => ({ useBloquerFond: () => {} }));

import Documents from "../components/Documents";

const TEL = "0700000001";
const credit = (id, client, phone) => ({
  id, client, client_phone: phone, article: "1x Batterie",
  total: 10000, avance: 0, reste_a_payer: 10000, date: "08/12/2026",
});

const poser = (credits) => render(
  <Documents produits={[]} boutiqueActive={{ id: "b1", nom: "Boutique Test" }}
    boutique={{ nom: "Boutique Test" }} credits={credits} historique={[]}
    clientsExtra={[]} onStatut={vi.fn()} prefill={null} onPrefillDone={vi.fn()} />
);

// Le champ client n'est à l'écran qu'une fois la création ouverte.
const champClient = async () => {
  fireEvent.click(await screen.findByText(/Nouveau /i));
  return await screen.findByPlaceholderText(/Client \(choisir ou taper\)/i);
};

describe("Documents : un numéro, un seul client dans la liste", () => {
  const DEUX_NOMS = [credit("1", "Ahmad", TEL), credit("2", "Flaba", "+225 07 00 00 00 01")];

  it("RÉGRESSION : n'affiche qu'une entrée pour la personne", async () => {
    poser(DEUX_NOMS);
    fireEvent.focus(await champClient());
    // Une seule des deux orthographes s'affiche comme entrée de la liste.
    await waitFor(() => {
      const vus = ["Ahmad", "Flaba"].filter(n => screen.queryAllByText(n).length > 0);
      expect(vus).toHaveLength(1);
    });
  });

  it("retrouve la personne en tapant l'orthographe qui ne s'affiche plus", async () => {
    poser(DEUX_NOMS);
    const champ = await champClient();
    fireEvent.change(champ, { target: { value: "flaba" } });
    // Regrouper ne doit pas cacher : l'entrée doit rester proposée.
    await waitFor(() => expect(screen.queryAllByText(/Ahmad|Flaba/).length).toBeGreaterThan(0));
  });

  it("PIÈGE : deux clients sans numéro restent deux entrées", async () => {
    poser([credit("1", "Amadou Diallo", ""), credit("2", "Amadou Traoré", null)]);
    fireEvent.focus(await champClient());
    await waitFor(() => expect(screen.queryAllByText(/Amadou/).length).toBeGreaterThan(1));
  });
});
