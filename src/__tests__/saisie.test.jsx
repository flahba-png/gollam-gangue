import { describe, it, expect, vi } from "vitest";
import { render, screen, within, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SaisieForm from "../components/SaisieForm";

// L'écran de saisie est celui qu'un vendeur utilise toute la journée.
// Ces tests protègent le parcours réel : choisir, ajouter, encaisser.

const produits = [
  { id: 1, nom: "Casque SONLINK", stock: 10, prix_vente: 5000, prix_achat: 3000 },
  { id: 2, nom: "Chaine 428-116L YX", stock: 4, prix_vente: 2500, prix_achat: 1500 },
];

const rendre = (extra = {}) => {
  const onSubmit = vi.fn(e => e && e.preventDefault && e.preventDefault());
  const utils = render(
    <SaisieForm
      produits={produits} onSubmit={onSubmit} chargement={false}
      estEntrepot={false} fournisseurs={[]} clientsConnus={[]}
      promos={{}} beneficiairesConnus={[]} {...extra}
    />
  );
  return { onSubmit, ...utils };
};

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
  await user.click(screen.getByRole("button", { name: /^valider$/i }));
  await waitFor(() => expect(screen.queryByLabelText(/rechercher un article/i)).toBeNull());
};

const choisirProduit = (user, nom) => choisirDansCatalogue(user, nom);

// La date est repliée par défaut : il faut d'abord ouvrir la ligne « changer ».
const ouvrirDate = () => {
  const lien = screen.queryByRole("button", { name: /changer/i });
  if (lien) fireEvent.click(lien);
  return screen.getByLabelText(/date de l'opération/i);
};

// Les champs <input type="date"> ne se remplissent pas caractère par caractère :
// on pose la valeur comme le ferait le sélecteur de date du téléphone.
const mettreDate = (iso) => {
  const champ = ouvrirDate();
  fireEvent.change(champ, { target: { value: iso } });
  return champ;
};

describe("Saisie — les quatre types d'opération", () => {
  it("propose Vente, Stock, Crédit et Dépense en boutique", () => {
    rendre();
    // Noms exacts : "Vente" seul, sinon on attrape aussi "Enregistrer la vente"
    ["Vente", "Stock", "Crédit", "Dépense"].forEach(l =>
      expect(screen.getByRole("button", { name: l })).toBeInTheDocument()
    );
  });

  it("n'expose que la réception de stock dans un entrepôt", () => {
    rendre({ estEntrepot: true });
    expect(screen.queryByRole("button", { name: /^Vente$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Dépense$/i })).not.toBeInTheDocument();
  });
});

describe("Saisie — panier", () => {
  it("part d'un panier vide", () => {
    rendre();
    expect(screen.getByText(/panier \(0\)/i)).toBeInTheDocument();
  });

  it("ajoute le produit choisi et confirme par un message", async () => {
    const user = userEvent.setup();
    rendre();
    await choisirProduit(user, "Casque SONLINK");

    expect(screen.getByText(/panier \(1\)/i)).toBeInTheDocument();
    // Le message de confirmation : c'est lui qui s'était cassé quand la couleur
    // était devinée à partir d'un préfixe emoji.
    expect(screen.getByText(/Casque SONLINK ajouté/i)).toBeInTheDocument();
  });

  it("affiche le message de confirmation en vert, pas en rouge", async () => {
    const user = userEvent.setup();
    rendre();
    await choisirProduit(user, "Casque SONLINK");

    const msg = screen.getByText(/Casque SONLINK ajouté/i);
    // vert de la charte (#0B3A31, le vert du logo) — surtout pas le rouge d'erreur
    expect(msg).toHaveStyle({ color: "rgb(11, 58, 49)" });
  });

  it("calcule le total du panier", async () => {
    const user = userEvent.setup();
    rendre();
    await choisirProduit(user, "Casque SONLINK");
    // Le montant apparaît en prix unitaire ET en total : on cible la ligne TOTAL
    const ligneTotal = screen.getByText(/^TOTAL$/i).parentElement;
    expect(within(ligneTotal).getByText(/5[\s  ]?000/)).toBeInTheDocument();
  });
});

describe("Saisie — encaissement", () => {
  it("refuse d'enregistrer une vente sans article", () => {
    rendre();
    const bouton = screen.getByRole("button", { name: /enregistrer/i });
    expect(bouton).toBeDisabled();
  });

  it("autorise l'enregistrement dès qu'un article est au panier", async () => {
    const user = userEvent.setup();
    rendre();
    await choisirProduit(user, "Casque SONLINK");
    expect(screen.getByRole("button", { name: /enregistrer/i })).toBeEnabled();
  });

  it("propose les cinq modes de paiement du marché ivoirien", () => {
    rendre();
    ["Espèces", "Wave", "Orange Money", "MTN MoMo", "Moov Money"].forEach(m =>
      expect(screen.getByRole("button", { name: new RegExp(m, "i") })).toBeInTheDocument()
    );
  });

  it("bascule en paiement mixte et revient en arrière", async () => {
    const user = userEvent.setup();
    rendre();
    await user.click(screen.getByRole("button", { name: /paiement mixte/i }));
    expect(screen.getByRole("button", { name: /paiement simple/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /paiement simple/i }));
    expect(screen.getByRole("button", { name: /paiement mixte/i })).toBeInTheDocument();
  });

  it("transmet la vente au parent quand on enregistre", async () => {
    const user = userEvent.setup();
    const { onSubmit } = rendre();
    await choisirProduit(user, "Casque SONLINK");
    await user.click(screen.getByRole("button", { name: /enregistrer/i }));
    expect(onSubmit).toHaveBeenCalled();
  });
});

describe("Saisie — date de l'opération", () => {
  const aujourdhui = new Date().toISOString().split("T")[0];

  it("reste repliée pour ne pas repousser le champ produit", () => {
    rendre();
    // Le cas courant — vendre aujourd'hui — ne coûte aucun geste et aucune place
    expect(screen.queryByLabelText(/date de l'opération/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /aujourd'hui.*changer/i })).toBeInTheDocument();
  });

  it("propose aujourd'hui par défaut quand on l'ouvre", () => {
    rendre();
    expect(ouvrirDate()).toHaveValue(aujourdhui);
  });

  it("interdit une date dans le futur", () => {
    rendre();
    expect(ouvrirDate()).toHaveAttribute("max", aujourdhui);
  });

  it("ne crie pas quand la date est celle du jour", () => {
    rendre();
    expect(screen.queryByText(/ne comptera pas dans la recette du jour/i)).not.toBeInTheDocument();
  });

  it("alerte visiblement dès qu'on saisit pour un autre jour", async () => {
    const user = userEvent.setup();
    rendre();
    const champ = mettreDate("2026-11-28");

    const alerte = screen.getByText(/ne comptera pas dans la recette du jour/i);
    expect(alerte).toBeInTheDocument();
    expect(alerte).toHaveTextContent("28/11/2026"); // date lisible, pas l'ISO
  });

  it("permet de revenir à aujourd'hui en un clic", async () => {
    const user = userEvent.setup();
    rendre();
    mettreDate("2026-11-28");
    await user.click(screen.getByRole("button", { name: /^Aujourd'hui$/i }));
    // L'alerte disparaît et la ligne se replie : retour à l'état rapide
    expect(screen.queryByText(/ne comptera pas dans la recette du jour/i)).not.toBeInTheDocument();
    expect(ouvrirDate()).toHaveValue(aujourdhui);
  });

  it("transmet la date choisie avec la vente", async () => {
    const user = userEvent.setup();
    const { onSubmit } = rendre();
    const champ = mettreDate("2026-11-28");
    await choisirProduit(user, "Casque SONLINK");
    await user.click(screen.getByRole("button", { name: /enregistrer/i }));

    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ dateOp: "2026-11-28" }));
  });

  it("garde la date après un enregistrement, pour saisir le jour d'affilée", async () => {
    const user = userEvent.setup();
    rendre();
    const champ = mettreDate("2026-11-28");
    await choisirProduit(user, "Casque SONLINK");
    await user.click(screen.getByRole("button", { name: /enregistrer/i }));

    expect(champ).toHaveValue("2026-11-28");
    expect(screen.getByText(/panier \(0\)/i)).toBeInTheDocument(); // le reste est bien vidé
  });

  it("transmet aussi la date pour une dépense", async () => {
    const user = userEvent.setup();
    const { onSubmit } = rendre();
    await user.click(screen.getByRole("button", { name: "Dépense" }));
    const champ = mettreDate("2026-11-28");
    await user.type(screen.getByPlaceholderText(/carburant/i), "Carburant moto");
    await user.type(screen.getByPlaceholderText("0"), "5000");
    await user.click(screen.getByRole("button", { name: /enregistrer/i }));

    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ dateOp: "2026-11-28", action: "depense" }));
  });
});

describe("Saisie — aucun emoji dans l'interface", () => {
  it("n'affiche aucun emoji sur l'écran le plus utilisé", () => {
    const { container } = rendre();
    const emoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;
    expect(container.textContent).not.toMatch(emoji);
  });
});
