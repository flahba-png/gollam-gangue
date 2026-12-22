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
export function Compteur({ libelle, valeur, couleur }) {
  const c = couleur || C.text;
  return (
    <div style={{ flex: "1 1 72px", minWidth: 72, background: c + "14",
      border: `1px solid ${c}33`, borderRadius: 9, padding: "7px 9px" }}>
      <div style={{ fontSize: 18, fontWeight: "bold", color: c, lineHeight: 1.1 }}>{valeur}</div>
      <div style={{ fontSize: 11, color: C.muted, fontWeight: "bold", letterSpacing: 0.2, marginTop: 2 }}>{libelle}</div>
    </div>
  );
}

/* La bande entière. `montant` est la ligne du bas : le seul chiffre en
   francs, et toujours CE QUI RESTE À FAIRE — pas le total brassé. Un
   total brassé ne change aucune décision ; ce qui n'est pas rentré, si. */
export function BandeCompteurs({ tuiles = [], montant = null, libelleMontant = "", couleurMontant = null }) {
  const visibles = tuiles.filter(t => t && t.valeur !== undefined && t.valeur !== null);
  if (visibles.length === 0 && !montant) return null;
  return (
    <div style={{ background: C.surface, borderRadius: 10, border: `1px solid ${C.border}`, padding: 12, marginBottom: 10 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {visibles.map(t => (
          <Compteur key={t.libelle} libelle={t.libelle} valeur={t.valeur} couleur={t.couleur} />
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
