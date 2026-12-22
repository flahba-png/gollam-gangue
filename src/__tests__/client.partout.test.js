/* UN CLIENT CRÉÉ DANS « CLIENTS & MESSAGES » DOIT EXISTER PARTOUT.

   Signalé par le patron le 22 déc. 2026 : « quand on crée un client à
   partir de l'écran chat et client, les autres écrans ne reconnaissent
   pas ce client ».

   LA CAUSE. Deux listes de clients vivent en parallèle :
     - celle de SuiviClient, qui ne charge que les colonnes utiles et
       sait se rabattre sur le stockage local hors ligne ;
     - celle de App.jsx, qui alimente le choix du client à la vente,
       les documents et les crédits.
   La seconde était chargée par un effet SANS AUCUN MOYEN DE LA RELIRE.
   SuiviClient relisait donc la sienne après chaque ajout, et l'autre
   gardait l'ancienne jusqu'au prochain changement de boutique.

   Le commerçant créait une fiche, retournait vendre, et son client
   n'existait pas. Pire qu'une fonction manquante : une fonction qui
   paraît marcher.

   Ce garde est structurel. Un garde d'écran demanderait de monter toute
   l'application avec une fausse base ; ce qu'on protège ici est le
   CÂBLAGE, et le câblage se lit. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";

const APP = readFileSync("src/App.jsx", "utf8");
const MESSAGES = readFileSync("src/components/Messages.jsx", "utf8");
const SUIVI = readFileSync("src/components/SuiviClient.jsx", "utf8");

describe("Le carnet de clients de l'application", () => {
  it("EST RELISIBLE, et pas chargé une fois pour toutes", () => {
    expect(APP).toMatch(/const chargerClients = useCallback\(\(\) => \{/);
    expect(APP).toMatch(/useEffect\(\(\) => \{ chargerClients\(\); \}, \[chargerClients\]\)/);
  });

  it("ET IL EST PASSÉ À L'ÉCRAN QUI CRÉE LES CLIENTS", () => {
    /* Sans ce fil, la relecture existe mais personne ne la déclenche. */
    expect(APP).toMatch(/onClientsChange=\{chargerClients\}/);
    expect(MESSAGES).toMatch(/onClientsChange=\{onClientsChange\}/);
    expect(SUIVI).toMatch(/onClientsChange \}\) \{|onClientsChange,/);
  });
});

describe("Chaque écriture prévient l'application", () => {
  it("UNE SEULE FONCTION FAIT LES DEUX CÔTÉS", () => {
    /* On ne peut plus relire d'un côté en oubliant l'autre : c'est
       exactement l'oubli qui a causé le bug. */
    expect(SUIVI).toMatch(/const rechargerPartout = useCallback\(async \(\) => \{\s*await chargerClients\(\);\s*onClientsChange && onClientsChange\(\);/);
  });

  it("ET ELLE NE S'APPELLE PAS ELLE-MÊME", () => {
    /* Écrit après l'avoir cassé en vrai : une substitution automatique
       avait remplacé l'appel intérieur par un appel à la fonction elle-
       même — une boucle infinie qui aurait figé l'écran. */
    const corps = SUIVI.match(/const rechargerPartout = useCallback\(async \(\) => \{([\s\S]*?)\}, \[/);
    expect(corps).toBeTruthy();
    expect(corps[1]).not.toMatch(/rechargerPartout\(/);
  });

  it("l'ajout, la modification et la suppression passent par elle", () => {
    /* Trois écritures. La suppression compte autant : un client effacé
       ici restait proposé à la vente — le même bug à l'envers. */
    expect((SUIVI.match(/rechargerPartout\(\)/g) || []).length).toBeGreaterThanOrEqual(3);
  });

  it("MAIS PAS LE SIMPLE AFFICHAGE DE L'ÉCRAN", () => {
    /* Prévenir l'application à chaque ouverture ferait une requête de
       plus pour rien, sur une connexion qui se paie au mégaoctet. */
    expect(SUIVI).toMatch(/useEffect\(\(\) => \{ chargerClients\(\); \}, \[chargerClients\]\)/);
  });
});
