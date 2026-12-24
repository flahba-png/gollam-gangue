/* QUI VOIT LE JOURNAL, ET CE QU'IL DIT QUAND IL NE PEUT PAS LE LIRE.

   Le patron a demandé le 23 déc. 2026 : « qui a accès au journal et qui
   peut supprimer l'historique des journaux ». La lecture du code a donné
   la réponse — et un défaut.

   CE QUI ÉTAIT DÉJÀ JUSTE, et qui doit le rester : les tables du journal
   n'ont, dans la base, QU'UNE règle d'écriture et QU'UNE règle de
   lecture. Pas de règle de suppression, pas de règle de modification.
   Avec la RLS active, ce qui n'est pas autorisé est refusé : le journal
   est en AJOUT SEUL, personne ne peut effacer ni réécrire une ligne.

   LE DÉFAUT : l'onglet s'affichait pour tout « patron » — propriétaire
   OU gérant — alors que la base ne laissait lire que le propriétaire. Un
   gérant ouvrait le Journal et voyait une page vide, qu'il prendrait
   pour une panne. Et le chargement JETAIT l'erreur, si bien qu'un refus
   de la base s'affichait comme « Aucune action enregistrée » : le pire
   mensonge possible, à l'endroit même qui sert à savoir ce qui s'est
   passé. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { PERMS_GERANT, PERMS_VENDEUR, TOUTES_PERMS, permsDe } from "../permissions";

const APP = readFileSync("src/App.jsx", "utf8");
const JOURNAL = readFileSync("src/components/Journal.jsx", "utf8");

describe("Qui voit le journal", () => {
  it("PERSONNE PAR DÉFAUT, PAS MÊME UN GÉRANT", () => {
    /* « Les 2 » : caché par défaut, et donné à qui le patron veut. Le
       journal trace qui a supprimé quoi — le donner d'office à un gérant
       lui montrerait la trace de ses propres actes. */
    expect(PERMS_VENDEUR.journal_voir).toBe(false);
    expect(PERMS_GERANT.journal_voir).toBe(false);
  });

  it("LE GÉRANT GARDE TOUT LE RESTE", () => {
    /* L'exception ne doit pas se transformer en rabotage du rôle.

       DEUX EXCEPTIONS DEPUIS LE 24 DÉCEMBRE 2026, et elles ont la
       même forme : le journal, et rassembler toutes les boutiques.
       Les deux sont des décisions du patron, pas des conséquences du
       rôle de gérant — il les donne case par case.

       On les nomme ici explicitement : si une TROISIÈME apparaît un
       jour sans qu'on s'en aperçoive, ce test tombe, et c'est ce
       qu'on veut. Un rôle qui se vide clé par clé sans que personne
       ne le décide n'est plus un rôle. */
    const DECIDEES_PAR_LE_PATRON = ["journal_voir", "boutiques_toutes_voir"];
    DECIDEES_PAR_LE_PATRON.forEach(k => expect(PERMS_GERANT[k], k).toBe(false));
    TOUTES_PERMS.filter(k => !DECIDEES_PAR_LE_PATRON.includes(k))
      .forEach(k => expect(PERMS_GERANT[k], k).toBe(true));
  });

  it("LE PROPRIÉTAIRE L'A PAR SON RÔLE, PAS PAR LA CLÉ", () => {
    /* Sinon une case décochée par mégarde lui fermerait son propre
       journal, et il n'aurait plus aucun moyen de la recocher. */
    expect(APP).toMatch(/monRole === "proprietaire" \|\| perms\.journal_voir \? \[\{ id: "journal"/);
    expect(APP).toMatch(/\(monRole === "proprietaire" \|\| perms\.journal_voir\) && <Journal/);
  });

  it("et l'ancien garde « estPatron » a bien disparu de cet écran", () => {
    /* C'est lui qui ouvrait l'onglet aux gérants que la base refuse. */
    expect(APP).not.toMatch(/onglet === "journal"[^\n]*estPatron/);
  });

  it("le patron peut la donner à un gérant", () => {
    const p = permsDe({ role: "gerant", permissions: { journal_voir: true } });
    expect(p.journal_voir).toBe(true);
  });

  it("et la clé est proposée dans le formulaire d'employé", () => {
    expect(TOUTES_PERMS).toContain("journal_voir");
  });
});

describe("Ce que le journal dit quand il ne peut pas être lu", () => {
  it("IL REGARDE L'ERREUR AU LIEU DE LA JETER", () => {
    expect(JOURNAL).toMatch(/error: eAudit/);
    expect(JOURNAL).toMatch(/error: eMods/);
  });

  it("UNE SEULE DES DEUX TABLES QUI TOMBE SUFFIT À ARRÊTER", () => {
    /* Le journal paraîtrait complet en ayant perdu la moitié de ses
       lignes — pire qu'une erreur franche. */
    expect(JOURNAL).toMatch(/if \(eAudit \|\| eMods\)/);
  });

  it("IL DIT « ILLISIBLE », JAMAIS « VIDE »", () => {
    /* L'une appelle à chercher pourquoi, l'autre rassure à tort. */
    expect(JOURNAL).toMatch(/ILLISIBLE — ce n'est pas un journal vide/);
    expect(JOURNAL).toMatch(/Ne conclus rien/);
  });

  it("et il propose de réessayer", () => {
    expect(JOURNAL).toMatch(/onClick=\{charger\}/);
  });
});
