/* LE MODE DE PAIEMENT EST DEMANDÉ PARTOUT OÙ DE L'ARGENT ENTRE.

   Le patron, le 23 déc. 2026 : « dans les paiements, on doit demander
   les modes de paiement. Lors des règlements d'un client, dans TOUS les
   côtés de paiement. »

   LE TROU. L'écran de vente demandait le mode, l'encaissement d'une
   facture aussi — mais pas l'écran CRÉDITS, celui où le client vient
   payer sa dette. L'insertion partait sans `mode_paiement`, et tout
   retombait en espèces, parce que `modePaiement()` rend
   MODES_PAIEMENT[0] quand l'identifiant est inconnu.

   CE QUE ÇA CASSAIT, CONCRÈTEMENT. La clôture du soir compare le tiroir
   au total des espèces. Un client qui règle 50 000 F par Wave,
   enregistré en espèces, fabrique un manque de 50 000 F dans la caisse.
   Le commerçant cherche alors un vol qui n'existe pas — l'erreur est
   silencieuse, et elle accuse quelqu'un. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { MODES_PAIEMENT, modePaiement } from "../theme";

const CREDITS = readFileSync("src/components/Credits.jsx", "utf8");
const CHOIX = readFileSync("src/components/ChoixMode.jsx", "utf8");

describe("Le défaut silencieux qui rendait le trou invisible", () => {
  it("UN MODE INCONNU RETOMBE SUR LES ESPÈCES", () => {
    /* Ce n'est pas un bug — c'est raisonnable. Mais c'est POUR ÇA que
       l'absence de mode ne se voyait nulle part : rien ne cassait,
       l'argent était simplement rangé au mauvais endroit. */
    expect(modePaiement(undefined).id).toBe("especes");
    expect(modePaiement("n_importe_quoi").id).toBe("especes");
  });
});

describe("L'écran Crédits", () => {
  it("DEMANDE LE MODE AVANT D'ENCAISSER", () => {
    expect(CREDITS).toMatch(/import ChoixMode from "\.\/ChoixMode"/);
    expect(CREDITS).toMatch(/<ChoixMode valeur=\{modeDe\(c\.id\)\}/);
  });

  it("ET L'ENREGISTRE VRAIMENT", () => {
    /* Un sélecteur qui n'écrit rien serait pire que pas de sélecteur :
       le commerçant choisirait « Wave » et la caisse compterait quand
       même des espèces, en le lui ayant fait confirmer. */
    expect(CREDITS).toMatch(/mode_paiement: modeDe\(creditId\)/);
  });

  it("UN MODE PAR FICHE, PAS UN POUR TOUT L'ÉCRAN", () => {
    /* Deux clients peuvent passer l'un après l'autre, l'un en espèces,
       l'autre par Orange Money. Un réglage global ferait traîner le
       choix du premier sur le second — et personne ne le verrait. */
    expect(CREDITS).toMatch(/const \[modesVers, setModesVers\] = useState\(\{\}\)/);
    expect(CREDITS).toMatch(/setModesVers\(prev => \(\{ \.\.\.prev, \[c\.id\]: m \}\)\)/);
  });
});

describe("Le sélecteur est un seul composant", () => {
  it("IL LIT LA LISTE DES MODES, IL NE LA RECOPIE PAS", () => {
    /* Le projet a déjà payé le prix de la règle écrite en double (voir
       reassort.js). Trois copies d'une liste de modes, c'est deux écrans
       sur trois qui ignoreront le prochain opérateur. */
    expect(CHOIX).toMatch(/MODES_PAIEMENT\.map/);
    MODES_PAIEMENT.forEach(m => {
      expect(CHOIX, `${m.id} recopié en dur`).not.toMatch(new RegExp(`"${m.label}"`));
    });
  });

  it("ET SES BOUTONS SE TOUCHENT AU POUCE", () => {
    /* 40 px au minimum : c'est un bouton qu'on presse debout derrière un
       comptoir, pas à la souris. */
    expect(CHOIX).toMatch(/minHeight: compact \? 36 : 40/);
  });

  it("il est lisible par un lecteur d'écran", () => {
    expect(CHOIX).toMatch(/role="group"/);
    expect(CHOIX).toMatch(/aria-pressed=\{actif\}/);
  });
});
