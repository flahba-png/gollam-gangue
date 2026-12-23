/* TOUTE DONNÉE SAISIE QUI PART DANS UNE FENÊTRE D'IMPRESSION EST ÉCHAPPÉE.

   POURQUOI C'EST SÉRIEUX. Les fenêtres d'impression sont ouvertes par
   `window.open("")` puis remplies par `document.write` : elles tournent
   sur LE MÊME DOMAINE que l'application, donc avec la session ouverte.
   Tout ce qui s'y exécute a les droits de qui l'a ouverte — c'est-à-dire
   le patron.

   DEUX TROUS TROUVÉS LE 23 DÉC. 2026, en revue de sécurité :

   1. dossier.js — `ident`, construit à partir de `statut_juridique`,
      `rccm` et `ncc`, partait brut dans le corps de la page. Ces trois
      champs sont saisis à la main. Le piège était compréhensible :
      `ident` contient un séparateur HTML voulu (`&nbsp;·&nbsp;`), donc
      on ne pouvait pas l'échapper en bloc — il fallait échapper les
      VALEURS une par une, et ça n'avait pas été fait.

   2. bonInventaire.js — `boutique.nom` partait brut dans le titre, qui
      est injecté dans <title> ET dans la barre de retour.
      `ouvrirImpression` nomme pourtant son paramètre `titreEchappe` :
      le contrat était écrit, il n'était pas tenu.

   GRAVITÉ RÉELLE, SANS EXAGÉRER : ces champs ne sont modifiables que
   par le propriétaire de la boutique (RLS : `proprietaire_id =
   auth.uid()`). L'attaquant devrait donc être le patron s'attaquant
   lui-même. Ce n'était pas une porte ouverte sur les autres boutiques.
   Mais le jour où un gérant pourra modifier les infos de la boutique,
   ça en deviendrait une — et le reste du code échappe partout, donc ces
   deux endroits étaient des exceptions, pas une politique. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const lire = (f) => readFileSync(`src/${f}`, "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "")      // on teste le code, pas les commentaires
  .replace(/^\s*\/\/.*$/gm, "");

describe("Le dossier d'activité", () => {
  const S = lire("dossier.js");

  it("ÉCHAPPE LES TROIS CHAMPS D'IDENTIFICATION", () => {
    ["statut_juridique", "rccm", "ncc"].forEach(champ => {
      expect(S, champ).toMatch(new RegExp(`esc\\(boutique\\.${champ}\\)`));
      /* Et surtout : plus aucune insertion brute du même champ. */
      expect(S, `${champ} brut`).not.toMatch(new RegExp(`\\$\\{boutique\\.${champ}\\}`));
    });
  });
});

describe("Le bon d'inventaire", () => {
  const S = lire("bonInventaire.js");

  it("ÉCHAPPE LE NOM DE LA BOUTIQUE DANS SON TITRE", () => {
    expect(S).toMatch(/titre: `Bon d'inventaire — \$\{esc\(boutique\?\.nom \|\| ""\)\}`/);
  });
});

describe("Aucune fenêtre d'impression ne doit insérer un nom brut", () => {
  /* Garde transversal : si un nouveau fichier d'impression apparaît, ou
     si quelqu'un ajoute un champ, le défaut se verra ici. */
  const FICHIERS = ["dossier.js", "documents.js", "receipt.js", "rapport.js", "bonInventaire.js", "analytics.js"];

  it("NI LE NOM DE LA BOUTIQUE, NI SES INFOS DE PAIEMENT", () => {
    FICHIERS.forEach(f => {
      const S = lire(f);
      /* On ne regarde que les insertions HTML : le texte WhatsApp et SMS
         ne doit PAS être échappé — l'échapper y afficherait « &amp; »
         au client. C'est pourquoi on cible les lignes qui contiennent
         une balise. */
      S.split("\n").forEach((ligne, i) => {
        if (!/<[a-z/]/.test(ligne)) return;

        /* Un champ peut apparaître pour DEUX raisons différentes, et une
           seule est dangereuse :
             - comme CONDITION : `boutique?.rccm ? ... : ""` ou `&&`,
               qui ne met rien dans la page ;
             - comme VALEUR insérée, qui doit passer par esc().
           Un garde qui confond les deux crie sur du code juste, et on
           finit par ne plus le croire. */
        /* ON NE SURVEILLE PAS QUE LA BOUTIQUE. Une première version de
           ce garde ne regardait que `boutique.*` — et une mutation
           retirant `esc()` du NOM DU CLIENT est passée sans réveiller
           personne. C'est pourtant la donnée la plus exposée : les
           champs de la boutique ne sont modifiables que par le
           propriétaire, alors qu'un nom de client ou d'article est
           saisi par n'importe quel vendeur. */
        const champs = /(?:boutique|info|doc|l|p|h|clientSel|client)\??\.(nom|ville|infos_paiement|rccm|ncc|statut_juridique|client|client_phone|article|texte|numero|validite)/g;
        let m;
        while ((m = champs.exec(ligne)) !== null) {
          const avant = ligne.slice(Math.max(0, m.index - 4), m.index);
          const apres = ligne.slice(m.index + m[0].length, m.index + m[0].length + 6);
          const echappe = avant.endsWith("esc(");
          const condition = /^\s*(\?|&&|\|\||\))/.test(apres);
          expect(echappe || condition,
            `${f}:${i + 1} insère ${m[0]} sans esc()`).toBe(true);
        }
      });
    });
  });
});
