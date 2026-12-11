import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import fs from "node:fs";

vi.mock("../components/Chat", () => ({ default: () => <div>ÉCRAN CHAT ÉQUIPE</div> }));
vi.mock("../components/SuiviClient", () => ({ default: () => <div>CARNET DE CLIENTS</div> }));

import Messages from "../components/Messages";

/* « Clients & Messages » — 11 déc. 2026.

   Le carnet de clients (qui te doit de l'argent, et le bouton pour le
   relancer) était caché derrière un second onglet. Un commerçant seul
   ouvrait « Messages », tombait sur un chat d'équipe VIDE, et refermait
   sans jamais voir le meilleur de l'app. */

const poser = (props = {}) => render(<Messages {...props} />);

describe("sur quoi l'écran s'ouvre", () => {
  it("sans message en attente → le carnet de clients", () => {
    poser({ nonLus: 0 });
    expect(screen.getByText("CARNET DE CLIENTS")).toBeInTheDocument();
    expect(screen.queryByText("ÉCRAN CHAT ÉQUIPE")).not.toBeInTheDocument();
  });

  it("sans information du tout → le carnet de clients aussi", () => {
    poser();
    expect(screen.getByText("CARNET DE CLIENTS")).toBeInTheDocument();
  });

  it("un employé a écrit → on ouvre sur le chat, on n'enterre personne", () => {
    poser({ nonLus: 3 });
    expect(screen.getByText("ÉCRAN CHAT ÉQUIPE")).toBeInTheDocument();
  });

  it("on passe de l'un à l'autre", () => {
    poser({ nonLus: 0 });
    fireEvent.click(screen.getByRole("button", { name: /Équipe/ }));
    expect(screen.getByText("ÉCRAN CHAT ÉQUIPE")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Clients/ }));
    expect(screen.getByText("CARNET DE CLIENTS")).toBeInTheDocument();
  });

  it("Clients est le premier bouton — l'ordre dit ce qui compte", () => {
    poser({ nonLus: 0 });
    const noms = screen.getAllByRole("button").map(b => b.textContent);
    expect(noms[0]).toMatch(/Clients/);
    expect(noms[1]).toMatch(/Équipe/);
  });
});

describe("ouvrir le carnet ne vaut pas lire les messages", () => {
  /* LE PIÈGE. L'app considérait que tout l'écran valait le chat : elle
     remettait le compteur à zéro dès qu'on l'ouvrait. En atterrissant sur
     le carnet de clients, un message d'équipe aurait été marqué lu sans
     que personne ne l'ait vu — il disparaissait pour de bon. */

  it("l'écran annonce qu'il est sur le carnet de clients", () => {
    const onVue = vi.fn();
    poser({ nonLus: 0, onVue });
    expect(onVue).toHaveBeenCalledWith("clients");
    expect(onVue).not.toHaveBeenCalledWith("equipe");
  });

  it("et qu'il passe sur l'équipe quand on y va", () => {
    const onVue = vi.fn();
    poser({ nonLus: 0, onVue });
    fireEvent.click(screen.getByRole("button", { name: /Équipe/ }));
    expect(onVue).toHaveBeenCalledWith("equipe");
  });

  it("sans onVue, l'écran marche quand même", () => {
    expect(() => poser({ nonLus: 0 })).not.toThrow();
  });
});

describe("le branchement dans l'application", () => {
  const src = fs.readFileSync("src/App.jsx", "utf8");

  it("App.jsx transmet le compteur et reçoit l'onglet ouvert", () => {
    const i = src.indexOf("<Messages");
    expect(i).toBeGreaterThan(-1);
    const appel = src.slice(i, src.indexOf("/>", i));
    expect(appel).toContain("nonLus={msgNonLus}");
    expect(appel).toContain("onVue={setMsgVue}");
  });

  it("le compteur ne retombe à zéro que sur l'onglet équipe", () => {
    expect(src, "ouvrir le carnet de clients effacerait les messages")
      .toContain('onglet === "chat" && msgVue === "equipe"');
  });

  it("un message qui arrive pendant qu'on lit le carnet n'est pas avalé", () => {
    expect(src).toContain('ongletRef.current === "chat" && msgVueRef.current === "equipe"');
  });

  it("l'entrée du menu met les clients en premier", () => {
    expect(src).toContain('title: "Clients & Messages"');
  });
});
