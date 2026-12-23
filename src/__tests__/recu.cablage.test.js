/* LES DEUX BOUTONS SONT VRAIMENT BRANCHÉS.

   Le patron, le 23 déc. 2026 : « on doit pouvoir faire un reçu de
   paiement après un règlement, que ce soit CÔTÉ CLIENT OU CÔTÉ
   FOURNISSEUR ». Un module de reçu parfait qu'aucun écran n'appelle ne
   lui sert à rien — c'est exactement le défaut qu'on a trouvé le même
   jour avec `ecartCaisse`, couverte par douze tests et appelée nulle
   part pendant que la clôture recalculait tout dans son coin. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const CREDITS = readFileSync("src/components/Credits.jsx", "utf8");
const FOURN = readFileSync("src/components/DettesFournisseurs.jsx", "utf8");

describe.each([
  ["Crédits (le client qui paie sa dette)", CREDITS, "SENS_CLIENT"],
  ["Dettes fournisseurs (la boutique qui paie)", FOURN, "SENS_FOURNISSEUR"],
])("%s", (_nom, S, sens) => {
  it("appelle le reçu avec le BON SENS", () => {
    /* Le sens est tout : côté client la boutique reçoit, côté
       fournisseur elle paie. Se tromper, c'est imprimer une preuve du
       contraire de ce qui s'est passé. */
    expect(S).toContain(`${sens} } from "../recuPaiement"`);
    expect(S).toMatch(new RegExp(`sens: ${sens}`));
  });

  it("propose d'imprimer ET d'envoyer par WhatsApp", () => {
    expect(S).toMatch(/imprimerRecuPaiement\(recu, boutique\)/);
    expect(S).toMatch(/envoyerRecuPaiementWhatsApp\(recu, boutique, recu\.telephone\)/);
  });

  it("N'IMPRIME PAS TOUT SEUL", () => {
    /* Une fenêtre d'impression qui s'ouvre à chaque encaissement, en
       pleine vente, serait insupportable. L'appel doit être dans un
       onClick, jamais dans le corps de la fonction d'encaissement. */
    expect(S).toMatch(/onClick=\{\(\) => \{\s*\/\*[\s\S]*?\*\/\s*if \(imprimerRecuPaiement/);
  });

  it("DIT QUAND LE NAVIGATEUR BLOQUE LA FENÊTRE", () => {
    /* Sans ce message, le commerçant tape sur « Imprimer », il ne se
       passe RIEN, et il croit l'application cassée. */
    expect(S).toMatch(/=== BLOQUEE/);
    expect(S).toMatch(/import \{ BLOQUEE \} from "\.\.\/impression"/);
    expect(S).toMatch(/bloqué la fenêtre du reçu/);
  });

  it("ET PRÉVIENT QUAND LE NUMÉRO MANQUE", () => {
    /* Sans numéro, WhatsApp ouvre le carnet d'adresses et demande de
       choisir à la main. Ce n'est pas une panne, mais il faut le dire :
       sinon le patron croit que l'app s'est trompée de personne. */
    expect(S).toMatch(/if \(!recu\.telephone\)/);
  });

  it("le reçu n'est préparé QU'APRÈS l'enregistrement", () => {
    /* Un reçu de quelque chose qui n'a pas été écrit en base est un
       faux. `setRecu` doit venir après le dernier contrôle d'erreur. */
    /* On regarde ce qui PRÉCÈDE setRecu, pas le dernier `if (err` du
       fichier : DettesFournisseurs en a un plus bas, dans `supprimer`,
       qui faisait échouer ce garde sans qu'aucun code soit en cause. */
    const iRecu = S.indexOf("setRecu({");
    expect(iRecu).toBeGreaterThan(-1);
    const avant = S.slice(0, iRecu);
    expect(avant).toMatch(/if \(err/);
    expect(avant).toMatch(/\.insert\(|\.update\(/);
  });
});
