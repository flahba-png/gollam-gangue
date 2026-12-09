import { createClient } from "@supabase/supabase-js";
import { verrouPose, stockageMemoire } from "./verrou";
import { fetchAvecDelai } from "./reseau";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

// Un code de déverrouillage est posé sur cet appareil ?
// Alors la session ne doit PAS être écrite sur le disque : sinon il suffirait
// de lire localStorage pour contourner l'écran de code. Elle vit en mémoire,
// et seule sa version chiffrée par le code survit à la fermeture de l'app.
const avecVerrou = (() => { try { return verrouPose(); } catch { return false; } })();

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  // Un réseau faible ne rend jamais la main : sans délai maximum, une vente
  // pouvait laisser le vendeur devant « Enregistrement… » pendant des
  // minutes. On abandonne au bout de 15 s, et l'opération part en file
  // d'attente au lieu d'être perdue.
  global: { fetch: fetchAvecDelai() },
  auth: {
    ...(avecVerrou ? { storage: stockageMemoire } : {}),
    // Ces trois options sont déjà les valeurs par défaut de la librairie.
    // On les écrit quand même : une mise à jour de @supabase/supabase-js ne
    // doit jamais pouvoir déconnecter la boutique sans qu'on l'ait décidé.
    persistSession: true,      // la session survit à la fermeture de l'app
    autoRefreshToken: true,    // renouvelée seule avant expiration (1 h)
    detectSessionInUrl: true,  // retour des liens de confirmation d'e-mail
    // On NE touche PAS à storageKey : la clé par défaut
    // (sb-<ref>-auth-token) contient les sessions déjà ouvertes. La renommer
    // déconnecterait tout le monde une fois de plus, pour un gain théorique.
  },
});

// Demande au navigateur de NE PAS effacer notre stockage local.
// Sans ça, iOS/Safari efface les données d'un site non visité depuis 7 jours —
// et la boutique doit retaper son mot de passe pour rien. Même chose quand
// l'appareil manque d'espace. Le navigateur accorde ou refuse : on n'insiste
// pas, et un refus n'empêche rien de fonctionner.
export const protegerStockageLocal = async () => {
  try {
    if (!navigator.storage?.persist) return { possible: false };
    if (await navigator.storage.persisted()) return { possible: true, accorde: true };
    return { possible: true, accorde: await navigator.storage.persist() };
  } catch {
    return { possible: false };
  }
};
