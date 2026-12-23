/* LE CÂBLAGE DES DEUX NOUVELLES PERMISSIONS.

   Une clé qui existe mais que personne ne lit ne protège rien. Ce
   fichier vérifie qu'elle descend jusqu'au geste, ET qu'elle est dans
   la FONCTION et pas seulement sur le bouton.

   POURQUOI CE POINT EST CENTRAL. Il a été dit au patron, à propos du
   masquage des prix d'achat, que la protection était « uniquement
   visuelle ». Cacher un bouton n'empêche personne d'appeler la
   fonction. Ici, ce ne doit pas être le cas. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const APP = readFileSync("src/App.jsx", "utf8");
const MESSAGES = readFileSync("src/components/Messages.jsx", "utf8");
const SUIVI = readFileSync("src/components/SuiviClient.jsx", "utf8");
const DOC = readFileSync("src/components/Documents.jsx", "utf8");

describe("Modifier un client", () => {
  it("LA CLÉ DESCEND DE L'APPLICATION JUSQU'À L'ÉCRAN", () => {
    expect(APP).toMatch(/peutModifierClient=\{perms\.clients_modifier\}/);
    expect(MESSAGES).toMatch(/peutModifierClient=\{peutModifierClient\}/);
    expect(SUIVI).toMatch(/peutModifierClient = false/);
  });

  it("LE GARDE EST DANS LES FONCTIONS, pas seulement sur les boutons", () => {
    /* Masquer un bouton ne protège de rien : la fonction reste
       appelable. Les deux gestes dangereux refusent d'eux-mêmes. */
    const sup = SUIVI.slice(SUIVI.indexOf("const supprimerClient"), SUIVI.indexOf("const supprimerClient") + 400);
    expect(sup).toMatch(/if \(!peutModifierClient\)/);
    const edit = SUIVI.slice(SUIVI.indexOf("const ouvrirEdition"), SUIVI.indexOf("const ouvrirEdition") + 400);
    expect(edit).toMatch(/if \(!peutModifierClient\)/);
  });

  it("et les boutons se cachent aussi, pour ne pas promettre en vain", () => {
    expect(SUIVI).toMatch(/\{peutModifierClient && <button onClick=\{\(\) => ouvrirEdition/);
    expect(SUIVI).toMatch(/\{peutModifierClient && <button onClick=\{\(\) => supprimerClient/);
  });

  it("CRÉER UN CLIENT RESTE LIBRE", () => {
    /* Le geste de tous les jours. Le bloquer gênerait la boutique sans
       rien protéger : créer n'efface ni ne réécrit rien. */
    const ajout = SUIVI.slice(SUIVI.indexOf("const ajouterClient"), SUIVI.indexOf("const ajouterClient") + 300);
    expect(ajout).not.toMatch(/peutModifierClient/);
  });
});

describe("Émettre et encaisser un document", () => {
  it("LA CLÉ DESCEND JUSQU'À L'ÉCRAN", () => {
    expect(APP).toMatch(/peutEmettre=\{perms\.documents_emettre\}/);
    expect(DOC).toMatch(/peutEmettre = true/);
  });

  it("L'ONGLET LUI-MÊME SUIT LA PERMISSION", () => {
    expect(APP).toMatch(/perms\.documents_emettre && \{ id: "documents"/);
  });

  it("LES TROIS GESTES D'ARGENT REFUSENT D'EUX-MÊMES", () => {
    /* Émettre, encaisser, et changer le statut : les trois disent que
       de l'argent a bougé. Une clé qui n'en couvrirait que deux serait
       pire qu'aucune, parce qu'on s'y fierait. */
    ["const enregistrer", "const encaisser", "const changerStatut"].forEach(nom => {
      const i = DOC.indexOf(nom);
      expect(i).toBeGreaterThan(-1);
      expect(DOC.slice(i, i + 500)).toMatch(/if \(!peutEmettre\)/);
    });
  });

  it("et le défaut reste ouvert : la boutique ne s'arrête pas au déploiement", () => {
    expect(DOC).toMatch(/peutEmettre = true/);
  });
});
