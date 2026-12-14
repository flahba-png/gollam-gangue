import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("../supabase", () => {
  const vide = { data: null, error: null };
  const b = new Proxy({}, {
    get(_, prop) {
      if (prop === "then") return (r) => Promise.resolve(vide).then(r);
      if (prop === "select") return () => ({ eq: () => ({ maybeSingle: async () => vide }) });
      return () => b;
    },
  });
  return { supabase: { from: () => b, auth: { updateUser: async () => vide } } };
});
vi.mock("../notifications", () => ({ autorisationNotifs: () => "default", demanderNotifications: vi.fn() }));

import Compte from "../components/Compte";
import ImportStock from "../components/ImportStock";

// Chaque bouton qui ouvre un sélecteur de fichier doit faire cliquer le
// BON champ. Un label ne suffit pas : dans une PWA Android, le clic sur un
// label n'atteint pas de façon fiable un champ caché en `display: none`.
// On intercepte donc l'appel bas niveau pour savoir ce qui s'ouvre.
let clics;
let vraiClick;
beforeEach(() => {
  clics = [];
  vraiClick = HTMLInputElement.prototype.click;
  HTMLInputElement.prototype.click = function () { clics.push(this); };
});
afterEach(() => { HTMLInputElement.prototype.click = vraiClick; });

const BOUTIQUE = { id: 1, nom: "GANGUE.SERVICES", taux_tva: 0 };

// Les blocs de Réglages sont repliés : on ouvre celui qu'on veut tester,
// comme le commerçant le fait sur son téléphone.
const rendreCompte = async (bloc, extra = {}) => {
  render(
    <Compte estPatron proprietaireId="p1" boutiqueActive={BOUTIQUE} boutique={BOUTIQUE}
      boutiques={[BOUTIQUE]} email="x@y.z" monNom="Patron" onStatut={vi.fn()} onRefresh={vi.fn()}
      onExport={vi.fn()} onRestaurer={vi.fn()} {...extra} />
  );
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: new RegExp(bloc, "i") }));
  clics.length = 0;   // l'ouverture du bloc n'est pas un clic de fichier
  return user;
};

describe("Les boutons qui ouvrent un fichier ouvrent vraiment un fichier", () => {
  it("« Restaurer une sauvegarde » ouvre un champ fichier", async () => {
    // Le bouton dont on a besoin le jour où tout est perdu. S'il n'ouvre
    // rien ce jour-là, la sauvegarde ne sert à rien.
    const user = await rendreCompte("Mes données");
    await user.click(screen.getByRole("button", { name: /Restaurer une sauvegarde/i }));
    expect(clics).toHaveLength(1);
    expect(clics[0].type).toBe("file");
  });

  it("le champ de restauration n'exclut pas un .json sans type reconnu", async () => {
    // Un .json reçu par WhatsApp arrive souvent sans type MIME : Android le
    // grisait, et le fichier de sauvegarde devenait impossible à rouvrir.
    const user = await rendreCompte("Mes données");
    await user.click(screen.getByRole("button", { name: /Restaurer une sauvegarde/i }));
    const accept = clics[0].getAttribute("accept") || "";
    expect(accept).toContain(".json");
    expect(accept).toContain("*/*");
  });

  it("« Ajouter un logo » ouvre un champ image", async () => {
    const user = await rendreCompte("Identité sur tes documents");
    await user.click(screen.getByRole("button", { name: /^Ajouter un logo$/i }));
    expect(clics).toHaveLength(1);
    expect(clics[0].getAttribute("accept")).toBe("image/*");
  });

  it("aucun de ces champs n'est resté dans un label", async () => {
    await rendreCompte("Mes données");
    document.querySelectorAll('input[type="file"]').forEach(c => {
      expect(c.closest("label")).toBeNull();
    });
  });

  it("« Choisir un fichier » de l'import ouvre un champ qui accepte Excel ET le reste", async () => {
    render(<ImportStock produits={[]} boutiqueId={1} onRefresh={vi.fn()} onStatut={vi.fn()} onClose={vi.fn()} />);
    await userEvent.setup().click(screen.getByRole("button", { name: /Choisir un fichier/i }));
    expect(clics).toHaveLength(1);
    const accept = clics[0].getAttribute("accept") || "";
    expect(accept).toContain(".xlsx");
    expect(accept).toContain("*/*");
    expect(clics[0].closest("label")).toBeNull();
  });
});
