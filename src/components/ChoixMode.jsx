import { C, MODES_PAIEMENT } from "../theme";

/* LE CHOIX DU MODE DE PAIEMENT, EN UN SEUL ENDROIT.

   POURQUOI CE FICHIER EXISTE. Le patron, le 23 déc. 2026 : « dans les
   paiements, on doit demander les modes de paiement. Lors des règlements
   d'un client, dans TOUS les côtés de paiement. »

   Il avait raison, et le trou était large. L'écran de vente demandait le
   mode, l'encaissement d'une facture aussi — mais pas l'écran CRÉDITS
   (le client qui vient payer sa dette), ni le règlement d'un
   FOURNISSEUR. Tout y entrait en « espèces » par défaut, sans que
   personne ne le choisisse.

   CE QUE ÇA CASSAIT. La clôture du soir compare le tiroir au total des
   espèces. Un versement de 50 000 F reçu par Wave mais enregistré en
   espèces fabrique un manque de 50 000 F dans la caisse — et le
   commerçant cherche un vol qui n'existe pas. L'erreur est silencieuse,
   et elle accuse quelqu'un.

   POURQUOI UN COMPOSANT ET PAS UNE COPIE. Le bloc existait déjà dans
   SaisieForm. Le recopier dans deux écrans de plus, c'était trois
   copies d'une même liste : le jour où un opérateur arrive (ou
   disparaît), deux écrans sur trois l'ignoreraient. Le projet a déjà
   payé ce prix-là avec la règle du réassort, écrite deux fois.

   TROIS COLONNES FIXES : MTN et Moov gardent la largeur d'un tiers,
   alignés sous Espèces et Wave, et la dernière case reste vide. Tient
   quel que soit le nombre de modes. */
export default function ChoixMode({ valeur, onChange, titre = "Mode de paiement", compact = false }) {
  return (
    <div>
      {titre && (
        <div style={{ fontSize: 11, color: C.muted, fontWeight: 600, marginBottom: 6 }}>
          {titre}
        </div>
      )}
      <div role="group" aria-label={titre || "Mode de paiement"}
        style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
        {MODES_PAIEMENT.map(m => {
          const actif = valeur === m.id;
          return (
            <button key={m.id} type="button" onClick={() => onChange(m.id)}
              aria-pressed={actif} aria-label={m.label}
              style={{
                /* 40 px au minimum : c'est un bouton qu'on touche avec le
                   pouce, debout derrière un comptoir. */
                minHeight: compact ? 36 : 40,
                padding: "8px 4px", borderRadius: 8, fontSize: 11, fontWeight: "bold", cursor: "pointer",
                display: "flex", alignItems: "center", justifyContent: "center", gap: 4,
                border: `1px solid ${actif ? m.color : C.border}`,
                background: actif ? m.color + "22" : "transparent",
                color: actif ? m.color : C.muted,
              }}>
              <span style={{ width: 8, height: 8, borderRadius: 999, background: m.color, flexShrink: 0 }} />
              {m.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
