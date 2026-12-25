import { C } from "../theme";

/* LA BANDE DE COMPTEURS AU-DESSUS D'UNE LISTE.

   Relevé le 21 déc. 2026 chez un logiciel concurrent : au-dessus de chaque
   liste, il affiche combien au total, combien par état, et ce qui reste à
   payer. Le patron a le chiffre AVANT d'ouvrir quoi que ce soit.

   Chez nous, il fallait ouvrir la liste et compter. Sur 1 600 factures,
   personne ne compte.

   UNE SEULE IMPLÉMENTATION, PARTAGÉE. Écrite d'abord dans Documents.jsx,
   elle est sortie ici le 22 déc. 2026 pour les autres listes : deux copies
   dériveraient au premier changement, et le même chiffre s'afficherait
   différemment d'un écran à l'autre. */

/* Le nombre d'abord, gros : c'est lui qu'on vient chercher. Le mot en
   dessous, petit — mais jamais sous 11 px, c'est la règle de lisibilité
   de l'application (voir lisibilite.test.js). */
export function Compteur({ libelle, valeur, couleur, onClick = null, actif = false, largeurMin = 72 }) {
  const c = couleur || C.text;
  const boite = {
    /* `largeurMin` décide combien de tuiles tiennent sur une ligne. 72 est
       la valeur d'origine et reste celle de tous les écrans qui ne
       demandent rien : quatre petites tuiles côte à côte.

       UN LIBELLÉ COUPÉ EN DEUX NE SE LIT PAS. Vu à l'écran le 25 déc.
       2026 sur le Stock, qui a quatre tuiles aux noms longs :
       « DISPONIB / LES » et « À RECOMM / ANDER ». Le mot cassé au milieu
       se déchiffre au lieu de se lire — sur un chiffre qu'on consulte
       d'un coup d'œil, c'est raté. Un écran aux noms longs passe donc
       une largeur plus grande, et ses tuiles descendent à deux par
       ligne plutôt que de casser les mots. */
    flex: `1 1 ${largeurMin}px`, minWidth: largeurMin, background: c + (actif ? "2E" : "14"),
    border: `${actif ? 2 : 1}px solid ${c}${actif ? "" : "33"}`, borderRadius: 9,
    /* Le cadre épaissit de 1 px quand la tuile est active. Sans
       compensation, les quatre tuiles sauteraient d'un pixel au clic et
       la bande entière tremblerait. */
    padding: actif ? "6px 8px" : "7px 9px",
  };
  const dedans = (
    <>
      <div style={{ fontSize: 18, fontWeight: "bold", color: c, lineHeight: 1.1 }}>{valeur}</div>
      <div style={{ fontSize: 11, color: C.muted, fontWeight: "bold", letterSpacing: 0.2, marginTop: 2 }}>{libelle}</div>
    </>
  );

  /* SANS `onClick`, C'EST EXACTEMENT LE COMPTEUR D'AVANT.

     Cette bande est partagée par six écrans — Crédits, Dettes
     fournisseurs, Documents, Factures fournisseurs, Fiche produit,
     Stock. Un seul d'entre eux demande à filtrer. Rendre tout le monde
     cliquable donnerait cinq écrans où l'on touche un chiffre et où
     rien ne se passe : un bouton qui ne fait rien apprend au commerçant
     à ne plus toucher les boutons. */
  if (!onClick) return <div style={boite}>{dedans}</div>;

  /* Un vrai <button>, pas un <div onClick>. Au doigt la différence ne se
     voit pas ; au clavier et au lecteur d'écran, un div n'est pas
     atteignable et n'annonce pas qu'il est enfoncé. */
  return (
    <button type="button" onClick={onClick} aria-pressed={actif}
      title={actif ? `${libelle} — touche encore pour tout revoir` : `Voir seulement : ${libelle}`}
      style={{ ...boite, cursor: "pointer", textAlign: "left", font: "inherit" }}>
      {dedans}
    </button>
  );
}

/* La bande entière. `montant` est la ligne du bas : le seul chiffre en
   francs, et toujours CE QUI RESTE À FAIRE — pas le total brassé. Un
   total brassé ne change aucune décision ; ce qui n'est pas rentré, si. */
export function BandeCompteurs({ tuiles = [], montant = null, libelleMontant = "", couleurMontant = null, largeurMin = 72 }) {
  const visibles = tuiles.filter(t => t && t.valeur !== undefined && t.valeur !== null);
  if (visibles.length === 0 && !montant) return null;
  return (
    <div style={{ background: C.surface, borderRadius: 10, border: `1px solid ${C.border}`, padding: 12, marginBottom: 10 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {visibles.map(t => (
          <Compteur key={t.libelle} libelle={t.libelle} valeur={t.valeur} couleur={t.couleur}
            onClick={t.onClick || null} actif={!!t.actif} largeurMin={largeurMin} />
        ))}
      </div>
      {montant !== null && montant !== undefined && (
        <div style={{ marginTop: 8, paddingTop: 8, borderTop: `1px solid ${C.border}`, display: "flex", justifyContent: "space-between", fontSize: 12 }}>
          <span style={{ color: C.muted }}>{libelleMontant}</span>
          <strong style={{ color: couleurMontant || C.red }}>{montant}</strong>
        </div>
      )}
    </div>
  );
}
