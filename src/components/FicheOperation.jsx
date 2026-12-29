/* LA FICHE D'UNE OPÉRATION — 29 décembre 2026.

   Demandé par le patron : « quand on voit l'information, on clique
   dessus et puis ça ouvre l'écran où se trouvent les modifications,
   annulation, retour, imprimer, relance message. »

   CE QU'ON REMPLACE. Chaque ligne du journal entassait jusqu'à cinq
   boutons-icônes à droite, en 11 px avec 2 px de marge : WhatsApp,
   imprimer, retour, corriger, supprimer. Sur un téléphone de 375 px
   ils étaient intouchables, et aucun ne disait ce qu'il faisait. Pire,
   une entrée de stock n'offrait QUE « supprimer » — l'annulation
   n'était pas là, alors qu'elle existe depuis la veille.

   DEUX RÈGLES DANS CET ÉCRAN :

   1. CE QU'ON NE PEUT PAS FAIRE EST ÉCRIT, PAS CACHÉ. Un bouton absent
      laisse chercher ; une ligne grise qui dit « déjà annulée » ou
      « la marchandise est vendue » répond tout de suite. C'est la leçon
      de la semaine, apprise deux fois : l'information existait, elle
      était juste invisible.

   2. LE GESTE QUI DÉTRUIT EST EN DERNIER, ET IL EST SEUL DE SA COULEUR.
      Corriger une vente garde la trace, la supprimer l'efface. Pour une
      vente mal saisie, corriger est presque toujours le bon geste — il
      passe donc devant, en vert, quand l'autre est rouge et tout en bas. */
import { C, fmt, styleCarte, R } from "../theme";
import { Icone } from "../icones";
import { useCouche } from "../couches";
import { dejaAnnulee, peutAnnuler, produitDeLEntree } from "../annulerEntree";

const TITRES = {
  vente: "Vente",
  retour: "Retour",
  ajout: "Entrée de stock",
  sortie: "Ajustement de stock",
  depense: "Dépense",
  inventaire: "Inventaire",
  transfert: "Transfert",
  paiement_fournisseur: "Règlement fournisseur",
  dette_avant: "Dette d'avant Gollam",
};

/* Un bouton d'action, ou la raison pour laquelle il n'y en a pas.
   Les deux occupent la même place et la même hauteur : la fiche ne
   saute pas d'une opération à l'autre. */
const Action = ({ icone, libelle, aide, ton = "neutre", onClick, empeche = null }) => {
  const teinte = ton === "danger" ? C.red : ton === "bien" ? C.green : C.text;
  if (empeche) {
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", minHeight: 44,
        padding: "10px 12px", marginBottom: 6, borderRadius: R.petit,
        background: C.surface2, border: `1px solid ${C.border}`, opacity: 0.75 }}>
        <span style={{ color: C.muted, display: "flex", flexShrink: 0 }}><Icone nom={icone} taille={17} /></span>
        <span style={{ minWidth: 0 }}>
          <span style={{ display: "block", color: C.muted, fontSize: 13, textDecoration: "line-through" }}>{libelle}</span>
          <span style={{ display: "block", color: C.yellow, fontSize: 11, marginTop: 2 }}>{empeche}</span>
        </span>
      </div>
    );
  }
  return (
    <button type="button" onClick={onClick}
      style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", minHeight: 44,
        padding: "10px 12px", marginBottom: 6, borderRadius: R.petit, cursor: "pointer",
        textAlign: "left", background: C.surface2, border: `1px solid ${ton === "neutre" ? C.border : teinte + "55"}` }}>
      <span style={{ color: teinte, display: "flex", flexShrink: 0 }}><Icone nom={icone} taille={17} /></span>
      <span style={{ minWidth: 0 }}>
        <span style={{ display: "block", color: teinte, fontSize: 13, fontWeight: 600 }}>{libelle}</span>
        {aide && <span style={{ display: "block", color: C.muted, fontSize: 11, marginTop: 2 }}>{aide}</span>}
      </span>
    </button>
  );
};

export default function FicheOperation({
  operation: h, produits = [], onFermer,
  onImprimer, onWhatsApp, onRetour, onModifier, onSupprimer, onAnnulerEntree,
  peutModifier = false, peutRetourner = false, voirBenefice = true,
  nomBoutique = "",
}) {
  useCouche("fiche-operation", true, () => onFermer && onFermer());
  if (!h) return null;

  const type = h.type || "";
  const titre = TITRES[type] || "Opération";
  const lignes = h.details_facture?.lignes || [];
  const negatif = type === "depense" || type === "retour" || type === "paiement_fournisseur";

  /* L'annulation d'une entrée : on demande sa raison AVANT d'afficher le
     bouton, pour pouvoir écrire pourquoi elle est impossible. */
  const ctrlEntree = type === "ajout"
    ? peutAnnuler({ entree: h, produit: produitDeLEntree(h, produits), dette: null })
    : null;

  const fait = (f) => () => { onFermer && onFermer(); f && f(h); };

  return (
    <div onClick={onFermer} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 200,
      display: "flex", alignItems: "flex-start", justifyContent: "center", overflowY: "auto",
      overscrollBehavior: "contain", padding: "calc(16px + var(--marge-haut)) 16px 16px" }}>
      <div onClick={e => e.stopPropagation()} style={{ ...styleCarte(), padding: 16, width: "100%", maxWidth: 460, margin: "auto" }}>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <div style={{ fontSize: 16, fontWeight: "bold", color: C.text }}>{titre}</div>
          <button onClick={onFermer} aria-label="Fermer la fiche"
            style={{ background: "transparent", border: "none", color: C.muted, fontSize: 22, cursor: "pointer", lineHeight: 1, padding: "0 4px" }}>×</button>
        </div>

        {/* ─── CE QUE C'EST ─── */}
        <div style={{ background: C.surface2, borderRadius: R.petit, padding: 12, marginBottom: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10 }}>
            <span style={{ color: C.text, fontSize: 13, minWidth: 0 }}>{h.texte}</span>
            <span style={{ color: negatif ? C.red : C.green, fontWeight: "bold", fontSize: 15, flexShrink: 0 }}>
              {negatif ? "−" : "+"}{fmt(h.montant)}
            </span>
          </div>
          <div style={{ color: C.muted, fontSize: 11, marginTop: 6 }}>
            {h.date_iso} · {h.heure}
            {nomBoutique && <> · {nomBoutique}</>}
            {h.vendeur_nom && <> · {h.vendeur_nom}</>}
            {h.details_facture?.reference && <> · bon {h.details_facture.reference}</>}
          </div>
          {voirBenefice && type === "vente" && h.benefice_etabli > 0 && (
            <div style={{ color: C.yellow, fontSize: 11, marginTop: 4 }}>Marge : {fmt(h.benefice_etabli)}</div>
          )}
          {dejaAnnulee(h) && (
            <div style={{ color: C.red, fontSize: 11, fontWeight: "bold", marginTop: 6 }}>Cette entrée a été annulée.</div>
          )}
        </div>

        {/* ─── LE DÉTAIL, QUAND IL Y EN A ─── */}
        {lignes.length > 0 && (
          <div style={{ marginBottom: 12 }}>
            <div style={{ color: C.muted, fontSize: 11, fontWeight: "bold", marginBottom: 6 }}>DÉTAIL</div>
            {lignes.map((l, i) => (
              <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "4px 0", fontSize: 12, color: C.text }}>
                <span style={{ minWidth: 0 }}>{l.qte}× {l.nom || l.article}</span>
                <span style={{ flexShrink: 0, color: C.muted }}>{fmt((l.pu || l.prix || 0) * (l.qte || 0))}</span>
              </div>
            ))}
          </div>
        )}

        {/* ─── CE QU'ON PEUT FAIRE ─── */}
        <div style={{ color: C.muted, fontSize: 11, fontWeight: "bold", marginBottom: 6 }}>ACTIONS</div>

        {type === "vente" && (
          <>
            <Action icone="imprimer" libelle="Imprimer le reçu" ton="bien" onClick={fait(onImprimer)} />
            <Action icone="whatsapp" libelle="Envoyer le reçu par WhatsApp"
              aide="Le client reçoit le détail de sa vente" onClick={fait(onWhatsApp)} />
            <Action icone="retour" libelle="Faire un retour"
              aide="Le client rend tout ou partie de la marchandise"
              onClick={fait(onRetour)}
              empeche={!peutRetourner ? "Tes accès ne permettent pas les retours." : null} />
            <Action icone="modifier" libelle="Corriger cette vente" ton="bien"
              aide="Garde la trace — c'est presque toujours le bon geste"
              onClick={fait(onModifier)}
              empeche={!peutModifier ? "Tes accès ne permettent pas de corriger."
                : lignes.length === 0 ? "Cette vente n'a pas de détail à corriger." : null} />
          </>
        )}

        {type === "ajout" && (
          <Action icone="retour" libelle="Annuler cette entrée" ton="danger"
            aide="La marchandise ressort du stock, la trace reste"
            onClick={fait(onAnnulerEntree)}
            empeche={!peutModifier ? "Tes accès ne permettent pas de toucher au stock."
              : ctrlEntree && !ctrlEntree.ok ? ctrlEntree.err : null} />
        )}

        {/* LE GESTE QUI EFFACE EST EN DERNIER, ET SEUL DE SA COULEUR. */}
        <Action icone="supprimer"
          libelle={type === "retour" ? "Annuler ce retour" : "Supprimer cette ligne"} ton="danger"
          aide="La trace disparaît du journal"
          onClick={fait(onSupprimer)}
          empeche={!peutModifier ? "Tes accès ne permettent pas de supprimer." : null} />
      </div>
    </div>
  );
}
