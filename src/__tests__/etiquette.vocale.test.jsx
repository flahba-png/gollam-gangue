/* L'étiquette vocale : le commerçant dit le nom de son article, et le
   réécoute plus tard. Aucune transcription — donc rien à comprendre, rien à
   se tromper, et ça marche en dioula comme en français, hors ligne.

   Ce qui est vérifié ici tient surtout à ce qui se passe QUAND ÇA RATE : un
   micro refusé, un enregistrement illisible. Un commerçant qui ne lit pas ne
   pourra pas déchiffrer un message d'erreur, mais il doit au moins ne jamais
   se retrouver devant une application figée. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, act, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const demarrer = vi.fn(async () => {});
const arreter = vi.fn(async () => new Blob(["son"], { type: "audio/wav" }));
vi.mock("../recorder", () => ({
  demarrerEnregistrement: () => demarrer(),
  arreterEnregistrement: (a, o) => arreter(a, o),
}));

import EtiquetteVocale, { DUREE_MAX_S } from "../components/EtiquetteVocale";

const poser = (valeur = "") => {
  const onChange = vi.fn(), onStatut = vi.fn();
  render(<EtiquetteVocale valeur={valeur} onChange={onChange} onStatut={onStatut} />);
  return { onChange, onStatut, user: userEvent.setup() };
};

beforeEach(() => {
  demarrer.mockClear(); arreter.mockClear();
  demarrer.mockImplementation(async () => {});
  arreter.mockImplementation(async () => new Blob(["son"], { type: "audio/wav" }));
});
afterEach(() => { vi.useRealTimers(); });

describe("Étiquette vocale", () => {
  it("sans son enregistré, on ne propose que d'enregistrer", () => {
    poser();
    expect(screen.getByLabelText(/Enregistrer le nom/i)).toBeTruthy();
    expect(screen.queryByLabelText(/Écouter/i)).toBeNull();
    expect(screen.queryByLabelText(/Retirer le son/i)).toBeNull();
  });

  it("enregistrer puis arrêter renvoie le son au parent", async () => {
    const { user, onChange } = poser();
    await user.click(screen.getByLabelText(/Enregistrer le nom/i));
    await waitFor(() => expect(screen.getByLabelText(/Arrêter/i)).toBeTruthy());
    await user.click(screen.getByLabelText(/Arrêter/i));
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(String(onChange.mock.calls[0][0])).toMatch(/^data:/);
  });

  it("enregistre en 8 kHz / 8 bits, pas au format du chat", async () => {
    const { user } = poser();
    await user.click(screen.getByLabelText(/Enregistrer le nom/i));
    await waitFor(() => expect(screen.getByLabelText(/Arrêter/i)).toBeTruthy());
    await user.click(screen.getByLabelText(/Arrêter/i));
    await waitFor(() => expect(arreter).toHaveBeenCalled());
    expect(arreter.mock.calls[0][1]).toEqual({ rate: 8000, bits: 8 });
  });

  it("micro refusé : on explique, et on ne reste pas bloqué en enregistrement", async () => {
    demarrer.mockImplementation(async () => { throw new Error("NotAllowedError"); });
    const { user, onStatut } = poser();
    await user.click(screen.getByLabelText(/Enregistrer le nom/i));
    await waitFor(() => expect(onStatut).toHaveBeenCalled());
    expect(onStatut.mock.calls[0][0]).toMatch(/micro/i);
    expect(screen.queryByLabelText(/Arrêter/i)).toBeNull();
    expect(screen.getByLabelText(/Enregistrer le nom/i)).toBeTruthy();
  });

  it("enregistrement illisible : on le dit, rien n'est écrit", async () => {
    arreter.mockImplementation(async () => { throw new Error("audio"); });
    const { user, onChange, onStatut } = poser();
    await user.click(screen.getByLabelText(/Enregistrer le nom/i));
    await waitFor(() => expect(screen.getByLabelText(/Arrêter/i)).toBeTruthy());
    await user.click(screen.getByLabelText(/Arrêter/i));
    await waitFor(() => expect(onStatut).toHaveBeenCalled());
    expect(onChange).not.toHaveBeenCalled();
  });

  it("l'enregistrement s'arrête tout seul : pas d'étiquette de trente secondes", async () => {
    vi.useFakeTimers();
    render(<EtiquetteVocale valeur="" onChange={vi.fn()} onStatut={vi.fn()} />);
    fireEvent.click(screen.getByLabelText(/Enregistrer le nom/i));
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByLabelText(/Arrêter/i)).toBeTruthy();
    await act(async () => { vi.advanceTimersByTime(DUREE_MAX_S * 1000 + 100); });
    expect(arreter).toHaveBeenCalled();
    expect(arreter.mock.calls.at(-1)[0]).toBe(false); // arrêt normal, pas annulation
  });

  it("avec un son, on peut l'écouter et le retirer", async () => {
    const { user, onChange } = poser("data:audio/wav;base64,AAA");
    expect(screen.getByLabelText(/Écouter/i)).toBeTruthy();
    await user.click(screen.getByLabelText(/Retirer le son/i));
    expect(onChange).toHaveBeenCalledWith("");
  });

  it("quitter la fiche pendant un enregistrement libère le micro", async () => {
    const { unmount } = render(<EtiquetteVocale valeur="" onChange={vi.fn()} onStatut={vi.fn()} />);
    const user = userEvent.setup();
    await user.click(screen.getByLabelText(/Enregistrer le nom/i));
    await waitFor(() => expect(screen.getByLabelText(/Arrêter/i)).toBeTruthy());
    arreter.mockClear();
    unmount();
    // Annulation (true) : on libère le micro sans fabriquer un son parasite.
    await waitFor(() => expect(arreter).toHaveBeenCalled());
    expect(arreter.mock.calls.at(-1)[0]).toBe(true);
  });
});
