/* MODIFIER LE RÔLE ET LES ACCÈS D'UN EMPLOYÉ DÉJÀ EN PLACE.

   Demandé par le patron le 23 déc. 2026 : « dans l'équipe, on doit
   pouvoir modifier aussi les accès des employés ».

   LE DÉFAUT, ET POURQUOI IL EST GÊNANT. Les cases d'accès n'existaient
   qu'au moment de l'AJOUT. Ensuite, seuls le nom, le téléphone et
   l'email étaient modifiables. Promouvoir un vendeur en gérant, ou
   retirer un accès à quelqu'un en qui on a moins confiance, obligeait à
   le RETIRER puis à le RECRÉER — donc à lui couper l'accès le temps
   qu'il refasse son compte.

   C'est le même défaut que celui du 9 déc. 2026, un cran plus loin : ce
   jour-là, le commentaire du code disait noir sur blanc que recréer un
   employé lui coûtait « son rôle et ses permissions », et seules les
   coordonnées ont été rendues modifiables. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const EQ = readFileSync("src/components/Equipe.jsx", "utf8");

describe("La fiche de modification porte le rôle et les accès", () => {
  it("LE RÔLE EST MODIFIABLE", () => {
    expect(EQ).toMatch(/aria-label="Rôle de l'employé"/);
    expect(EQ).toMatch(/onClick=\{\(\) => edChoisirRole\(r\.id\)\}/);
  });

  it("ET LES CASES D'ACCÈS AUSSI", () => {
    expect(EQ).toMatch(/aria-label=\{`Personnaliser les accès de \$\{m\.nom\}`\}/);
    expect(EQ).toMatch(/onChange=\{\(\) => edTogglePerm\(pm\.id\)\}/);
  });

  it("LES DEUX PARTENT VRAIMENT EN BASE", () => {
    /* Un écran qui montre des cases sans les enregistrer est pire que
       pas d'écran du tout : le patron croit avoir retiré un accès. */
    expect(EQ).toMatch(/role: edRole, permissions: edPerms/);
  });
});

describe("Ouvrir une fiche ne doit rien écraser", () => {
  it("ON PART DE CE QUI EST EN BASE, PAS DU MODÈLE DU RÔLE", () => {
    /* Sinon un employé réglé case par case verrait ses accès remis au
       modèle au simple fait qu'on ouvre sa fiche pour corriger son
       numéro de téléphone. */
    expect(EQ).toMatch(/setEdRole\(m\.role \|\| "vendeur"\)/);
    expect(EQ).toMatch(/\.\.\.\(m\.permissions && typeof m\.permissions === "object" \? m\.permissions : \{\}\)/);
  });

  it("et un rôle inconnu retombe sur le modèle, sans case vide", () => {
    expect(EQ).toMatch(/m\.role === "gerant" \? PERMS_GERANT : PERMS_VENDEUR/);
  });
});

describe("Ce que l'écran dit", () => {
  it("IL PRÉVIENT QUE TOUCHER UN RÔLE REMET LES CASES", () => {
    /* C'est à ça qu'un rôle sert, mais sans un mot à l'écran un réglage
       fin monté case par case disparaîtrait sans prévenir. */
    expect(EQ).toMatch(/remet toutes les cases ci-dessous à son modèle/);
  });

  it("UNE PROMOTION SE DIT, elle ne se cache pas dans « mise à jour »", () => {
    /* Passer quelqu'un gérant lui ouvre les bénéfices, les prix d'achat
       et le stock. « Fiche mise à jour » serait trop discret. */
    expect(EQ).toMatch(/est maintenant \$\{edRole\}/);
  });

  it("et le bouton ne promet plus seulement les coordonnées", () => {
    expect(EQ).not.toMatch(/title="Modifier les coordonnées"/);
    expect(EQ).toMatch(/Modifier le nom, le rôle et les accès/);
  });
});
