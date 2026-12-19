/* Un crédit sans numéro est une dette qu'on ne peut pas suivre.

   Deux conséquences, et aucune ne se voit le jour de la vente : on ne peut
   pas relancer la personne par WhatsApp, et ses dettes ne se regroupent pas
   avec ses autres achats — elle apparaît en double dans le carnet, chaque
   fiche avec un bout de ce qu'elle doit.

   L'avertissement se dit donc PENDANT la vente, quand le client est encore
   devant le comptoir et que taper son numéro coûte une seconde. Pas trois
   semaines plus tard, au moment de la relance, quand il est trop tard.

   Ce qu'il ne doit SURTOUT pas faire : empêcher la vente. Un commerçant qui
   n'a pas le numéro doit pouvoir enregistrer quand même — sinon on lui a
   pris son outil de travail pour lui donner une leçon. */
import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SaisieForm from "../components/SaisieForm";

/* CHOISIR UN ARTICLE PASSE MAINTENANT PAR LE GRAND ÉCRAN.

   Le champ de recherche du panier a été remplacé par une porte vers le
   catalogue en plein écran (18 déc. 2026). Le geste du commerçant reste le
   même — chercher, puis toucher l'article — mais il se fait dans un écran
   où les photos sont lisibles. Le catalogue reste ouvert après un ajout,
   pour en prendre plusieurs de suite : on le referme explicitement. */
const choisirDansCatalogue = async (user, nom) => {
  await user.click(screen.getByRole("button", { name: /choisir un article/i }));
  const champ = await screen.findByLabelText(/rechercher un article/i);
  await user.type(champ, nom.slice(0, 6));
  await user.click(await screen.findByLabelText(`Ajouter ${nom}`));
  await user.click(screen.getByRole("button", { name: /^terminé$/i }));
  await waitFor(() => expect(screen.queryByLabelText(/rechercher un article/i)).toBeNull());
};

const produits = [{ id: 1, nom: "Casque SONLINK", stock: 10, prix_vente: 5000, prix_achat: 3000 }];

const rendre = (extra = {}) => {
  const onSubmit = vi.fn(e => e && e.preventDefault && e.preventDefault());
  render(
    <SaisieForm produits={produits} onSubmit={onSubmit} chargement={false}
      estEntrepot={false} fournisseurs={[]} clientsConnus={[]}
      promos={{}} beneficiairesConnus={[]} {...extra} />
  );
  return { onSubmit };
};

const passerEnCredit = async (user) => {
  await user.click(screen.getByText("Crédit"));
};

const AVERTISSEMENT = /Sans numéro/i;

describe("Crédit : le numéro manquant se voit tout de suite", () => {
  it("prévient quand le champ téléphone est vide", async () => {
    const user = userEvent.setup();
    rendre();
    await passerEnCredit(user);
    const note = await screen.findByText(AVERTISSEMENT);
    expect(note.textContent).toMatch(/relancer/i);
    expect(note.textContent).toMatch(/regrouperont pas/i);
  });

  it("disparaît dès qu'un numéro est tapé", async () => {
    const user = userEvent.setup();
    rendre();
    await passerEnCredit(user);
    await screen.findByText(AVERTISSEMENT);
    await user.type(screen.getByPlaceholderText("07 00 00 00 00"), "0700000001");
    expect(screen.queryByText(AVERTISSEMENT)).toBeNull();
  });

  it("revient si le numéro est effacé", async () => {
    const user = userEvent.setup();
    rendre();
    await passerEnCredit(user);
    const champ = screen.getByPlaceholderText("07 00 00 00 00");
    await user.type(champ, "0700000001");
    await user.clear(champ);
    expect(await screen.findByText(AVERTISSEMENT)).toBeTruthy();
  });

  it("ne dit rien hors crédit : une vente comptant n'a pas de client à relancer", async () => {
    const user = userEvent.setup();
    rendre();
    expect(screen.queryByText(AVERTISSEMENT)).toBeNull();
    await passerEnCredit(user);
    await screen.findByText(AVERTISSEMENT);
    await user.click(screen.getByText("Vente"));
    expect(screen.queryByText(AVERTISSEMENT)).toBeNull();
  });

  it("GARDE-FOU : n'empêche pas d'enregistrer la vente sans numéro", async () => {
    /* Le point qui compte. Un avertissement qui bloque devient un outil
       confisqué : le client est là, la marchandise part, la vente doit
       s'enregistrer même si le commerçant n'a pas son numéro. */
    const user = userEvent.setup();
    const { onSubmit } = rendre();
    await passerEnCredit(user);

    await choisirDansCatalogue(user, "Casque SONLINK");

    await screen.findByText(AVERTISSEMENT);
    const bouton = screen.getByRole("button", { name: /enregistrer/i });
    await user.click(bouton);

    expect(onSubmit).toHaveBeenCalled();
    expect(onSubmit.mock.calls[0][0].isCredit).toBe(true);
    expect(onSubmit.mock.calls[0][0].clientPhone).toBe("");
  });
});
