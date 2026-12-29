/* LES INVITATIONS JAMAIS RÉCLAMÉES DOIVENT SE VOIR.
   28 décembre 2026.

   L'affaire de Duékoué : une invitation posée sur la mauvaise boutique
   n'a jamais été réclamée. Personne ne l'a vu — non pas parce que
   l'information manquait (chaque ligne portait déjà « en attente »),
   mais parce qu'elle était écrite en petit gris, collée au numéro de
   téléphone. Le gérant a fini par créer sa propre boutique et y charger
   487 articles, et le patron a passé trois jours à chercher pourquoi
   son écran était vide.

   Ces tests vérifient donc une chose inhabituelle : non pas que la
   donnée existe, mais qu'elle est MISE EN AVANT. C'est la leçon de
   cette semaine — un chiffre qu'on ne regarde pas ne protège de rien. */
import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

const MEMBRES = [
  { id: "m1", nom: "KOFFI Jean", email: "k@exemple.ci", telephone: "0707070707", role: "vendeur", user_id: null },
  { id: "m2", nom: "AMINATA Diallo", email: "a@exemple.ci", telephone: "0505050505", role: "gerant", user_id: "u-42" },
  { id: "m3", nom: "SORO Paul", email: "s@exemple.ci", telephone: "", role: "vendeur", user_id: null },
];

let liste = MEMBRES;

vi.mock("../supabase", () => ({
  supabase: {
    from: () => {
      const b = {
        select: () => b, eq: () => b, order: () => b, limit: () => b, ilike: () => b, in: () => b,
        insert: () => b, delete: () => b, update: () => b,
        maybeSingle: async () => ({ data: null, error: null }),
        then: (r) => Promise.resolve({ data: liste, error: null }).then(r),
      };
      return b;
    },
  },
}));

import Equipe from "../components/Equipe";

const afficher = () => render(
  <Equipe boutiqueActive={{ id: "b1", nom: "Q" }} proprietaireId="u1" historique={[]} onStatut={() => {}} />
);

describe("le compte des invitations en attente", () => {
  it("annonce combien n'ont jamais été réclamées", async () => {
    liste = MEMBRES;
    afficher();
    // Deux fiches sans user_id sur trois.
    await waitFor(() => expect(screen.getByText(/2 invitations jamais réclamées/i)).toBeTruthy());
  });

  it("accorde au singulier pour une seule", async () => {
    liste = [MEMBRES[0], MEMBRES[1]];
    afficher();
    await waitFor(() => expect(screen.getByText(/1 invitation jamais réclamée/i)).toBeTruthy());
  });

  it("explique ce que ça veut dire pour la personne", async () => {
    /* « En attente » ne dit pas la conséquence. Ce qui compte pour le
       patron, c'est que la personne ne voit RIEN de sa boutique. */
    liste = MEMBRES;
    afficher();
    await waitFor(() => expect(screen.getByText(/ne voit\s+rien de cette boutique/i)).toBeTruthy());
  });

  it("ne dit rien quand tout le monde s'est connecté", async () => {
    // Pas d'alerte permanente : une alerte toujours là ne s'évite plus.
    liste = [MEMBRES[1]];
    afficher();
    await waitFor(() => expect(screen.getByText(/ÉQUIPE/)).toBeTruthy());
    expect(screen.queryByText(/jamais réclamée/i)).toBeNull();
  });
});

describe("sur chaque ligne", () => {
  it("dit « jamais connecté » au lieu d'un discret « en attente »", async () => {
    liste = MEMBRES;
    afficher();
    await waitFor(() => expect(screen.getAllByText(/jamais connecté/i).length).toBe(2));
  });

  it("et « actif » pour qui s'est connecté", async () => {
    liste = MEMBRES;
    afficher();
    await waitFor(() => expect(screen.getAllByText(/actif/i).length).toBeGreaterThan(0));
  });
});
