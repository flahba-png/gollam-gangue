import { useMemo } from "react";
import { C, fmt, styleCarte } from "../theme";
import { Icone } from "../icones";
import { BandeCompteurs } from "./Compteurs";
import { historiqueProduit, resumeProduit } from "../ficheProduit";
import { useCouche } from "../couches";

/* LA FICHE D'UN ARTICLE : tout ce qui lui est arrivé.

   On l'ouvre depuis le stock, sur un article précis. Elle répond à la
   seule question qu'on se pose devant une étagère : « celui-là, il part à
   quel rythme, et m'en reste-t-il assez ? »

   EN HAUT LE RYTHME, EN BAS LE DÉTAIL. Le patron décide sur le rythme ; il
   descend dans le détail seulement quand un chiffre l'étonne. L'inverse —
   une longue liste d'abord — l'obligerait à compter lui-même. */

const COULEUR = {
  vente: () => C.green,
  retour: () => C.orange,
  entree: () => C.text,
  sortie: () => C.red,
};

const ICONE = { vente: "argent", retour: "restaurer", entree: "entrees", sortie: "sorties" };

const quandCourt = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "2-digit" });
};

export default function FicheProduit({ produit, historique = [], voirPrixAchat = true, onFermer }) {
  /* LA FICHE EST UNE COUCHE. Le bouton retour du téléphone doit la fermer
     et revenir au catalogue, pas quitter l'écran du stock. useRetour reste
     la seule autorité sur l'historique : on s'annonce, on n'empile pas. */
  useCouche("fiche-produit", !!produit, () => onFermer && onFermer());

  const evenements = useMemo(
    () => historiqueProduit(produit, historique), [produit, historique]);
  const r = useMemo(
    () => resumeProduit(produit, evenements, 30), [produit, evenements]);

  if (!produit) return null;

  /* LE VERDICT, écrit en toutes lettres. Un nombre de jours ne parle pas
     tout seul : « 6 jours de stock » demande encore de décider. On dit
     donc quoi faire, et la couleur le répète pour qui lit vite. */
  const verdict = (() => {
    if (r.joursRestants === null) {
      return (produit.stock || 0) > 0
        ? { texte: "Ne bouge pas. Argent immobilisé.", couleur: C.orange }
        : { texte: "Jamais vendu, et plus en stock.", couleur: C.muted };
    }
    if (r.joursRestants <= 0) return { texte: "Épuisé. À commander tout de suite.", couleur: C.red };
    if (r.joursRestants <= 7) return { texte: `Tient ${r.joursRestants} jour(s). Commande maintenant.`, couleur: C.red };
    if (r.joursRestants <= 21) return { texte: `Tient ${r.joursRestants} jours. Prépare la commande.`, couleur: C.orange };
    return { texte: `Tient ${r.joursRestants} jours. Rien à faire.`, couleur: C.green };
  })();

  return (
    <div style={{ padding: "0 12px 12px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
        <div style={{ fontWeight: "bold", fontSize: 15 }}>{produit.nom}</div>
        {onFermer && (
          <button onClick={onFermer} aria-label="Fermer la fiche"
            style={{ background: "none", border: `1px solid ${C.border}`, color: C.muted,
              borderRadius: 8, padding: "5px 10px", fontSize: 12, cursor: "pointer" }}>
            Fermer
          </button>
        )}
      </div>

      {/* LE VERDICT D'ABORD. */}
      <div style={{ background: verdict.couleur + "18", border: `1px solid ${verdict.couleur}55`,
        borderRadius: 10, padding: 12, marginBottom: 10 }}>
        <div style={{ fontSize: 11, color: C.muted, fontWeight: "bold", marginBottom: 4 }}>
          EN STOCK : {produit.stock || 0}
        </div>
        <div style={{ color: verdict.couleur, fontWeight: "bold", fontSize: 13 }}>{verdict.texte}</div>
      </div>

      <BandeCompteurs
        tuiles={[
          { libelle: "VENDUS", valeur: r.net, couleur: C.green },
          { libelle: "RETOURS", valeur: r.rendu, couleur: r.rendu > 0 ? C.orange : C.muted },
          { libelle: "PERTES", valeur: r.perdu, couleur: r.perdu > 0 ? C.red : C.muted },
        ]}
        montant={fmt(r.recette)}
        libelleMontant="Ce que cet article a rapporté"
        couleurMontant={C.green} />

      {/* LE RYTHME, chiffré. Arrondi à une décimale : « 1,3 par jour » se
          lit, « 1,2857142857 » non. */}
      <div style={{ ...styleCarte(), padding: 12, marginBottom: 10 }}>
        <div style={{ color: C.muted, fontWeight: "bold", fontSize: 11, marginBottom: 8 }}>
          <Icone nom="cible" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />
          RYTHME SUR {r.fenetreJours} JOURS
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4 }}>
          <span style={{ color: C.muted }}>Part en moyenne</span>
          <span>{r.parJour > 0 ? `${r.parJour.toFixed(1).replace(".", ",")} / jour` : "rien"}</span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
          <span style={{ color: C.muted }}>Dernier mouvement</span>
          <span>{r.dernier ? quandCourt(r.dernier) : "aucun"}</span>
        </div>
        {voirPrixAchat && (produit.prix_achat || 0) > 0 && (
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginTop: 4,
            paddingTop: 6, borderTop: `1px solid ${C.border}` }}>
            <span style={{ color: C.muted }}>Marge nette à l'unité</span>
            <span style={{ color: C.green }}>
              +{fmt((produit.prix_vente || 0) - (produit.prix_achat || 0) - (produit.frais_unitaire || 0))}
            </span>
          </div>
        )}
      </div>

      {/* LE DÉTAIL. */}
      <div style={{ ...styleCarte(), padding: 12 }}>
        <div style={{ color: C.muted, fontWeight: "bold", fontSize: 11, marginBottom: 10 }}>
          <Icone nom="historique" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />
          TOUT CE QUI LUI EST ARRIVÉ ({evenements.length})
        </div>

        {evenements.length === 0 && (
          <div style={{ color: C.muted, fontSize: 12, textAlign: "center", padding: "14px 0" }}>
            Aucun mouvement enregistré pour cet article.
          </div>
        )}

        {evenements.slice(0, 60).map(e => (
          <div key={e.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center",
            padding: "8px 0", borderBottom: `1px solid ${C.border}` }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 12, fontWeight: "bold" }}>
                <Icone nom={ICONE[e.genre]} taille={12} style={{ verticalAlign: -1, marginRight: 5 }} />
                {e.libelle}
              </div>
              <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>
                {quandCourt(e.quand)}{e.qui ? ` · ${e.qui}` : ""}{e.ref ? ` · ${e.ref}` : ""}
              </div>
            </div>
            <div style={{ textAlign: "right", whiteSpace: "nowrap", paddingLeft: 8 }}>
              <div style={{ fontSize: 13, fontWeight: "bold", color: COULEUR[e.genre]() }}>
                {e.qte > 0 ? "+" : ""}{e.qte}
              </div>
              {e.pu > 0 && <div style={{ fontSize: 11, color: C.muted }}>{fmt(e.pu)}/u</div>}
            </div>
          </div>
        ))}

        {evenements.length > 60 && (
          <div style={{ color: C.muted, fontSize: 11, textAlign: "center", paddingTop: 10 }}>
            Les 60 plus récents sur {evenements.length}.
          </div>
        )}
      </div>
    </div>
  );
}
