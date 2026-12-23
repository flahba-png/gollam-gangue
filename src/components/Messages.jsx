import { useState, useEffect } from "react";
import { C } from "../theme";
import { Icone } from "../icones";
import Chat from "./Chat";
import SuiviClient from "./SuiviClient";

// Espace Messages unifié : bascule entre le chat d'Équipe et le Suivi Client.
export default function Messages({
  nonLus = 0, onVue,
  // Chat (équipe)
  boutiqueActive, userId, monNom, onStatut,
  // Suivi client
  credits, historique, produits, boutiqueId, boutique, estPatron, onImprimer, onNouvelleVente, onDevis, onRefresh,
  // Prévient l'application quand le carnet de clients change ici.
  onClientsChange,
  // Modifier ou supprimer un client réécrit tout le carnet de crédits.
  peutModifierClient = false,
}) {
  /* ON OUVRE SUR LE CARNET DE CLIENTS.
     C'est l'écran le plus utile de Gollam — qui te doit de l'argent, et
     le bouton pour le relancer. Il était caché derrière un second onglet :
     un commerçant seul ouvrait « Messages », tombait sur un chat d'équipe
     vide, et refermait sans jamais le voir.

     Sauf si un message d'équipe attend : on n'enterre jamais quelqu'un
     qui vient d'écrire. */
  const [vue, setVue] = useState(nonLus > 0 ? "equipe" : "clients"); // equipe | clients

  // L'app doit savoir ce qui est à l'écran : ouvrir le carnet de clients
  // ne vaut pas lecture des messages d'équipe.
  useEffect(() => { if (onVue) onVue(vue); }, [vue, onVue]);

  const ongletStyle = (actif) => ({
    flex: 1, padding: "8px 0", borderRadius: 8, fontSize: 13, fontWeight: "bold", cursor: "pointer",
    border: "none", background: actif ? C.green : "transparent", color: actif ? C.bg : C.muted,
  });

  return (
    <div>
      <div style={{ display: "flex", gap: 4, background: C.surface2, borderRadius: 10, padding: 4, margin: "0 12px 10px" }}>
        <button onClick={() => setVue("clients")} style={ongletStyle(vue === "clients")}><Icone nom="chat" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />Clients</button>
        <button onClick={() => setVue("equipe")} style={ongletStyle(vue === "equipe")}><Icone nom="equipe" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />Équipe</button>
      </div>

      {vue === "equipe" ? (
        <Chat boutiqueActive={boutiqueActive} userId={userId} monNom={monNom} onStatut={onStatut}
          produits={produits} historique={historique} credits={credits} />
      ) : (
        <SuiviClient credits={credits} historique={historique} boutiqueId={boutiqueId} boutique={boutique}
          boutiqueActive={boutiqueActive} estPatron={estPatron} monNom={monNom}
          onImprimer={onImprimer} onNouvelleVente={onNouvelleVente} onDevis={onDevis} onStatut={onStatut} onRefresh={onRefresh} onClientsChange={onClientsChange}
          peutModifierClient={peutModifierClient} />
      )}
    </div>
  );
}
