import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import ClientSelect from "../components/ClientSelect";

const CLIENTS = [
  { nom: "ETS N'DIAYE & FILS", phone: "0700000001" },
  { nom: "Awa Traoré", phone: "0700000002" },
  { nom: "Boutique Centrale", phone: "" },
];

// Rend le champ avec un état piloté, comme dans Crédit et Documents.
function Champ({ clients = CLIENTS, onPhone = () => {}, depart = "" }) {
  const [v, setV] = React.useState(depart);
  return <ClientSelect value={v} onChange={setV} clients={clients} onPhone={onPhone} />;
}
import React from "react";

describe("Champ client : les clients existants sortent", () => {
  it("montre les clients connus dès qu'on entre dans le champ", () => {
    render(<Champ />);
    fireEvent.focus(screen.getByLabelText("Client"));
    expect(screen.getByText("Awa Traoré")).toBeTruthy();
    expect(screen.getByText(/N'DIAYE/)).toBeTruthy();
  });

  it("trouve un client par le MILIEU du nom, pas seulement par le début", () => {
    // C'est tout l'intérêt du remplacement du datalist : « ndiaye » ne
    // trouvait jamais « ETS N'DIAYE & FILS ».
    render(<Champ />);
    fireEvent.change(screen.getByLabelText("Client"), { target: { value: "ndiaye" } });
    expect(screen.getByText(/N'DIAYE/)).toBeTruthy();
    expect(screen.queryByText("Awa Traoré")).toBeNull();
  });

  it("trouve un client malgré l'accent et l'espace en trop", () => {
    render(<Champ />);
    fireEvent.change(screen.getByLabelText("Client"), { target: { value: "awa traore" } });
    expect(screen.getByText("Awa Traoré")).toBeTruthy();
  });

  it("trouve « ETS N'DIAYE » quand on tape « ets ndiaye »", () => {
    render(<Champ />);
    fireEvent.change(screen.getByLabelText("Client"), { target: { value: "ets ndiaye" } });
    expect(screen.getByText(/N'DIAYE/)).toBeTruthy();
  });

  it("trouve un client par son numéro", () => {
    render(<Champ />);
    fireEvent.change(screen.getByLabelText("Client"), { target: { value: "0700000002" } });
    expect(screen.getByText("Awa Traoré")).toBeTruthy();
  });

  it("remplit le nom ET le téléphone quand on choisit dans la liste", () => {
    const onPhone = vi.fn();
    render(<Champ onPhone={onPhone} />);
    fireEvent.focus(screen.getByLabelText("Client"));
    fireEvent.click(screen.getByText("Awa Traoré"));
    expect(screen.getByLabelText("Client").value).toBe("Awa Traoré");
    expect(onPhone).toHaveBeenCalledWith("0700000002");
  });

  it("n'écrase pas le téléphone quand le client choisi n'en a pas", () => {
    const onPhone = vi.fn();
    render(<Champ onPhone={onPhone} />);
    fireEvent.focus(screen.getByLabelText("Client"));
    fireEvent.click(screen.getByText("Boutique Centrale"));
    expect(onPhone).not.toHaveBeenCalled();
  });

  it("laisse taper un client tout neuf sans rien proposer", () => {
    render(<Champ />);
    fireEvent.change(screen.getByLabelText("Client"), { target: { value: "Moussa Kone" } });
    expect(screen.getByLabelText("Client").value).toBe("Moussa Kone");
    expect(screen.queryByText("Awa Traoré")).toBeNull();
  });

  it("ferme la liste une fois le client choisi, même quand un homonyme reste", () => {
    // Deux maisons dont le nom commence pareil : après le choix, l'autre
    // correspond ENCORE au texte du champ. Sans fermeture explicite, la
    // liste resterait ouverte par-dessus le reste du formulaire et le
    // commerçant taperait « Avance » dans le vide.
    render(<Champ clients={[
      { nom: "ETS N'DIAYE & FILS", phone: "0700000001" },
      { nom: "ETS N'DIAYE & FILS BOUAKE", phone: "0700000003" },
    ]} />);
    fireEvent.focus(screen.getByLabelText("Client"));
    fireEvent.click(screen.getByText("ETS N'DIAYE & FILS"));
    expect(screen.getByLabelText("Client").value).toBe("ETS N'DIAYE & FILS");
    expect(screen.queryByText("ETS N'DIAYE & FILS BOUAKE")).toBeNull();
  });

  it("ne propose plus rien quand le nom tapé est déjà celui d'un client", () => {
    render(<Champ depart="Awa Traoré" />);
    fireEvent.focus(screen.getByLabelText("Client"));
    expect(screen.queryByText("Awa Traoré")).toBeNull();
  });

  it("n'affiche aucune liste quand la boutique n'a encore aucun client", () => {
    render(<Champ clients={[]} />);
    fireEvent.focus(screen.getByLabelText("Client"));
    expect(screen.queryByRole("button")).toBeNull();
  });
});

/* Les entrées de cette liste sont maintenant regroupées par numéro : une
   personne notée « Ahmad » puis « Flaba » n'apparaît qu'une fois, sous une
   seule orthographe. Si la recherche ne portait que sur celle-là, regrouper
   reviendrait à CACHER un client qu'on sait pourtant retrouver — le
   commerçant taperait le nom qu'il a écrit l'an dernier et ne trouverait
   rien, exactement la plainte qui avait fait remplacer le datalist. */
describe("Champ client : on retrouve une ancienne orthographe", () => {
  const REGROUPE = [
    { nom: "Flaba", phone: "0700000001", noms: ["Flaba", "Ahmad"] },
    { nom: "Awa Traoré", phone: "0700000002", noms: ["Awa Traoré"] },
  ];

  it("trouve le contact en tapant le nom qui ne s'affiche plus", () => {
    render(<Champ clients={REGROUPE} />);
    fireEvent.change(screen.getByLabelText("Client"), { target: { value: "ahmad" } });
    expect(screen.getByText("Flaba")).toBeTruthy();
  });

  it("ne confond pas pour autant deux personnes différentes", () => {
    render(<Champ clients={REGROUPE} />);
    fireEvent.change(screen.getByLabelText("Client"), { target: { value: "ahmad" } });
    expect(screen.queryByText("Awa Traoré")).toBeNull();
  });

  it("marche encore sans la liste d'orthographes", () => {
    // Les anciens appels passent des entrées sans `noms` : elles ne doivent
    // pas faire tomber le champ.
    render(<Champ clients={[{ nom: "Awa Traoré", phone: "0700000002" }]} />);
    fireEvent.change(screen.getByLabelText("Client"), { target: { value: "awa" } });
    expect(screen.getByText("Awa Traoré")).toBeTruthy();
  });
});
