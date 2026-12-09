import React from "react";
import { C, fmt, styleCarte } from "../theme";
import { Icone } from "../icones";
import { FONCTIONS, prixMensuel, tarifConnu } from "../plans";

// Ce qu'on affiche à la place d'un onglet que le plan n'ouvre pas.
//
// On MONTRE la fonction verrouillée au lieu de la faire disparaître. Un onglet
// absent ne crée aucune envie ; un onglet visible et fermé rappelle chaque jour
// ce qui manque. C'est exactement le ressort qui fait payer — et c'est aussi
// plus honnête : le commerçant voit ce que l'application sait faire.
const TEXTES = {
  statistiques:  { titre: "Tes statistiques",          detail: "Ce qui se vend, ce qui dort, et comment ça évolue mois après mois." },
  benefices:     { titre: "Tes bénéfices",             detail: "Ce que tu gagnes réellement, article par article." },
  cloture:       { titre: "La clôture de caisse",      detail: "Compter la caisse le soir et retrouver l'écart tout de suite." },
  relances:      { titre: "Les retards de paiement",   detail: "Qui te doit, depuis combien de jours, et qui relancer en premier." },
  documents:     { titre: "Les documents",             detail: "Devis, bons de vente et bons de livraison, prêts à imprimer." },
  fournisseurs:  { titre: "Tes fournisseurs",          detail: "Le réassort, les contacts et ce qu'il faut recommander." },
  bons_commande: { titre: "Les bons de commande",      detail: "Préparer une commande et la suivre jusqu'à la livraison." },
  dettes_fourn:  { titre: "Tes dettes fournisseurs",   detail: "Ce que tu dois, à qui, et pour quand." },
  inventaire:    { titre: "L'inventaire",              detail: "Compter le stock réel et corriger les écarts." },
  promotions:    { titre: "Les promotions",            detail: "Des prix réduits sur une période, appliqués automatiquement." },
  transferts:    { titre: "Les transferts",            detail: "Déplacer du stock d'une boutique à l'autre, avec accusé de réception." },
  journal:       { titre: "Le journal",                detail: "Qui a fait quoi, quand. Chaque modification laisse une trace." },
  surveillance:  { titre: "La surveillance",           detail: "Les gestes inhabituels signalés avant qu'ils ne coûtent cher." },
  permissions:   { titre: "Les permissions fines",     detail: "Masquer les bénéfices et les prix d'achat à tes vendeurs." },
  import_stock:  { titre: "L'import Excel",            detail: "Charger des milliers d'articles d'un coup, au lieu de les saisir." },
  messages:      { titre: "Les messages",              detail: "Écrire à ton équipe et à tes clients depuis l'application." },
};

const NOM_PLAN = { pro: "Pro", entreprise: "Entreprise" };

export default function SousCle({ fonction, nbBoutiques = 1, onVoirOffres }) {
  const requis = FONCTIONS[fonction] || "pro";
  const texte = TEXTES[fonction] || { titre: "Cette fonction", detail: "" };
  // Sans tarif pour ce pays, on ne promet pas de prix du tout.
  const prix = requis === "pro" && tarifConnu() ? prixMensuel(nbBoutiques) : null;

  return (
    <div style={{ padding: "0 12px 12px" }}>
      <div style={{ ...styleCarte(), padding: 24, textAlign: "center" }}>
        <div style={{ color: C.muted, marginBottom: 12 }}>
          <Icone nom="caisse" taille={26} />
        </div>

        <div style={{ fontSize: 17, fontWeight: "bold", color: C.text, marginBottom: 6 }}>
          {texte.titre}
        </div>
        <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.6, marginBottom: 18, maxWidth: 320, marginLeft: "auto", marginRight: "auto" }}>
          {texte.detail}
        </div>

        <div style={{ fontSize: 12, color: C.muted, marginBottom: 16 }}>
          Compris dans le plan <b style={{ color: C.text }}>{NOM_PLAN[requis]}</b>
          {/* Le prix du mois, pas une fraction quotidienne : c'est ainsi
             qu'il est facturé, et un montant au jour laisse croire à un
             paiement au jour qui n'existe pas. */}
          {prix ? <> — <b style={{ color: C.text }}>{fmt(prix)} par mois</b></> : null}
        </div>

        {onVoirOffres && (
          <button onClick={onVoirOffres}
            style={{ padding: "12px 20px", background: C.green, color: "#fff", border: "none", borderRadius: 10, fontWeight: "bold", fontSize: 14, cursor: "pointer" }}>
            Voir les offres
          </button>
        )}

        <div style={{ fontSize: 11, color: C.muted, marginTop: 16, lineHeight: 1.6 }}>
          Tes ventes, ton stock et tes crédits restent gratuits et illimités.
        </div>
      </div>
    </div>
  );
}
