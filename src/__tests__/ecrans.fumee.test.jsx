/* TOUS LES ÉCRANS S'OUVRENT, ET AUCUN BOUTON N'EST VIDE.

   Écrit le 18 déc. 2026, après que deux balayages successifs ont manqué le
   défaut le plus visible de la journée : un bouton complètement vide sur
   l'écran d'accueil d'un nouvel employé. Mes tests vérifiaient ce que le
   code FAIT ; presque aucun ne vérifiait ce que le commerçant VOIT.

   Celui-ci monte chaque écran de l'application, un par un, et vérifie deux
   choses seulement :
     · il s'ouvre sans planter (comme Statistiques a failli le faire avec
       treize <Icone> posées sans leur import) ;
     · aucun de ses boutons n'est vide à l'œil.

   Il n'y a pas d'écran choisi à la main : la liste vient du dossier, donc un
   écran ajouté demain est couvert sans qu'on y pense. C'est tout l'intérêt —
   l'écran qu'on oublie de regarder est précisément celui qui casse.

   SA LIMITE, mesurée en cassant le code plutôt que supposée : il ne voit
   chaque écran qu'À SON OUVERTURE. Un bouton qui n'apparaît qu'une fois un
   formulaire déplié lui échappe — vidé dans Promotions, il n'a rien vu. Des
   deux boutons vraiment vides trouvés le 18 déc., il aurait attrapé celui de
   PremiereBoutique et manqué celui des bons de commande, qui n'existe que
   s'il y a un bon à l'écran.

   C'est pourquoi boutons.vides reste la garde principale des boutons vides :
   elle lit les fichiers, donc elle les voit tous, même cachés, et nomme le
   fichier et la ligne. L'apport propre de celui-ci est AILLEURS : il prouve
   que les 41 écrans s'OUVRENT, ce qu'aucun autre test ne faisait — c'est le
   trou par lequel Statistiques a failli planter chez les treize commerçants.
   La vérification des boutons n'est ici qu'un filet de plus, utile pour ceux
   dont le contenu est assemblé à l'exécution, que la lecture du source ne
   peut pas juger. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";

// --- Faux client de base : toute chaîne d'appels répond « rien », jamais une
// --- exception. Un écran qui plante doit planter pour SON code, pas pour le
// --- mien.
vi.mock("../supabase", () => {
  const faire = () => {
    const b = {};
    const rien = { data: [], error: null };
    for (const m of ["select", "eq", "neq", "gt", "gte", "lt", "lte", "like", "ilike",
                     "is", "in", "contains", "order", "limit", "range", "or", "not", "filter"]) {
      b[m] = () => b;
    }
    b.single = async () => ({ data: null, error: null });
    b.maybeSingle = async () => ({ data: null, error: null });
    b.insert = () => ({ select: async () => rien, then: (r) => Promise.resolve({ error: null }).then(r) });
    b.update = () => { const u = {}; for (const m of ["eq", "in", "is"]) u[m] = () => u;
                       u.select = async () => rien; u.then = (r) => Promise.resolve({ error: null }).then(r); return u; };
    b.delete = () => { const d = {}; for (const m of ["eq", "in", "is"]) d[m] = () => d;
                       d.then = (r) => Promise.resolve({ error: null }).then(r); return d; };
    b.then = (r) => Promise.resolve(rien).then(r);
    return b;
  };
  return {
    supabase: {
      from: faire,
      rpc: async () => ({ data: [], error: null }),
      auth: {
        getSession: async () => ({ data: { session: null } }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
        signOut: async () => ({ error: null }),
      },
      storage: { from: () => ({ upload: async () => ({ error: null }), getPublicUrl: () => ({ data: { publicUrl: "" } }) }) },
      channel: () => ({ on: function () { return this; }, subscribe: function () { return this; } }),
      removeChannel: () => {},
    },
    protegerStockageLocal: () => {},
  };
});

vi.mock("../defilement", () => ({ useBloquerFond: () => {}, DEFILEMENT_CONTENU: {} }));

// --- Jeu de données inventé. Aucune donnée de commerçant.
const BOUTIQUE = { id: "b1", nom: "Boutique test", ville: "Issia", proprietaire_id: "u1", pays: "CI", taux_tva: 18 };
const PRODUIT = {
  id: "p1", boutique_id: "b1", nom: "Pneu", marque: "Test", categorie: "Pneus",
  prix_achat: 5000, prix_vente: 8000, prix_demi_gros: 7000, prix_gros: 6000,
  seuil_demi_gros: 10, seuil_gros: 50, stock: 12, seuil_alerte: 3, unites_par_carton: 1,
};
const CREDIT = {
  id: "c1", boutique_id: "b1", client: "Awa", client_phone: "0700000000", article: "Pneu",
  total: 10000, avance: 2000, reste_a_payer: 8000, date: "2026-12-18", created_at: "2026-12-18T10:00:00Z",
};
const MOUVEMENT = {
  id: "h1", boutique_id: "b1", heure: "10:00", date_iso: "2026-12-18", texte: "Vente 1x Pneu",
  type: "vente", montant: 8000, benefice_etabli: 3000, mode_paiement: "especes", vendeur_nom: "Patron",
  details_facture: { client: "Awa", article: "Pneu", total: 8000, lignes: [{ nom: "Pneu", qte: 1, pu: 8000, total: 8000 }] },
};

const TRANSFERT = {
  id: "t1", proprietaire_id: "u1", source_id: "b1", dest_id: "b2", produit_nom: "Pneu",
  quantite: 2, prix_achat: 5000, prix_vente: 8000, statut: "en_attente", date_envoi: "2026-12-18",
};

const rien = () => {};
const PROPS = {
  // identité et portée
  boutiqueId: "b1", boutiqueActive: BOUTIQUE, boutique: BOUTIQUE, boutiques: [BOUTIQUE],
  proprietaireId: "u1", userId: "u1", monNom: "Patron", nom: "Patron", email: "test@example.com",
  estPatron: true, peutModifier: true, vueGlobale: false, nbBoutiques: 1, active: BOUTIQUE, mode: "login",
  // données
  produits: [PRODUIT], credits: [CREDIT], historique: [MOUVEMENT], fournisseurs: [],
  transferts: [TRANSFERT], documents: [], promotions: [], messages: [], notes: [],
  dettesFournisseurs: [], clientsConnus: ["Awa"], vignettes: {}, photo: null, taille: 32,
  kpi: { ca: 8000, depenses: 0, benefice: 3000, margeTotal: 3000, dettes: 8000, nbVentes: 1 },
  value: "", placeholder: "", perms: {}, langue: "fr",
  // rappels : tous inoffensifs
  onStatut: rien, onRefresh: rien, onClose: rien, onImprimer: rien, onSelect: rien,
  onGlobale: rien, onCreated: rien, onChange: rien, onLogout: rien, onWhatsApp: rien,
  onNouvelleVente: rien, onDevis: rien, onSupprimee: rien, onAudit: async () => {},
  onRetour: rien, onSubmit: rien, onScan: rien, onFait: rien, onRafraichir: rien,
  onAnnuler: rien, onSupprimer: rien, onModifier: rien, onVoir: rien, onAjouter: rien,
};

// Les écrans du dossier, sans liste écrite à la main.
const modules = import.meta.glob("../components/*.jsx", { eager: true });

// Contenu visible d'un bouton : du texte, une image, ou n'importe quel signe.
const boutonsVides = (racine) =>
  [...racine.querySelectorAll("button")].filter(
    (b) => !b.textContent.trim() && !b.querySelector("svg, img") && !b.getAttribute("aria-label")
  );

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const ecrans = Object.entries(modules)
  .map(([chemin, mod]) => [chemin.split("/").pop().replace(".jsx", ""), mod.default])
  .filter(([, C]) => typeof C === "function");

describe("chaque écran de l'application s'ouvre", () => {
  it.each(ecrans)("%s s'ouvre sans planter", (nom, Composant) => {
    expect(() => render(<Composant {...PROPS} />)).not.toThrow();
  });
});

describe("aucun écran n'affiche un bouton vide", () => {
  it.each(ecrans)("%s : tous les boutons se voient", (nom, Composant) => {
    const { container } = render(<Composant {...PROPS} />);
    const vides = boutonsVides(container);
    expect(vides.map((b) => b.outerHTML.slice(0, 80))).toEqual([]);
  });
});
