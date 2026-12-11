import { supabase } from "./supabase";

/* LA SAUVEGARDE DES DONNÉES.

   Supabase, 11 déc. 2026 : « Free Plan does not include project
   backups. » Ce fichier est donc la SEULE protection des données des 13
   commerçants — stock, ventes, clients, crédits.

   Sorti de App.jsx pour être éprouvé : il n'était couvert par aucun
   test, alors que c'est le dernier rempart avant la perte sèche. */

// Toutes les tables rattachées à une boutique. Il en manquait onze.
export const TABLES_SAUVEGARDE = [
  "produits", "historique", "credits", "documents", "clients",
  "fournisseurs", "notes_client", "dettes_fournisseurs", "commandes",
  "bons_commande", "promotions", "fidelite_rachats", "clotures", "plafonds",
];

/* PostgREST plafonne chaque requête à 1 000 lignes et NE LE DIT PAS.
   Un commerçant avec 4 000 ventes croyait sauvegarder son année et
   n'emportait que les derniers mois. */
export const PAR_TRANCHE = 1000;

export const lireTranches = async (table, ids) => {
  const tout = [];
  for (let debut = 0; ; debut += PAR_TRANCHE) {
    const { data, error } = await supabase
      .from(table).select("*").in("boutique_id", ids)
      .range(debut, debut + PAR_TRANCHE - 1);
    if (error) throw error;
    tout.push(...(data || []));
    if (!data || data.length < PAR_TRANCHE) return tout;
  }
};

/* Une table qui échoue n'arrête pas les autres : une sauvegarde
   partielle vaut infiniment mieux qu'aucune. Mais les manques sont
   écrits DANS le fichier et annoncés : une sauvegarde qu'on croit
   complète à tort est pire que pas de sauvegarde, car on ne cherche
   alors aucune autre protection. */
export const construireSauvegarde = async (boutiques, compte) => {
  const ids = (boutiques || []).map(b => b.id);
  const sauvegarde = { exporte_le: new Date().toISOString(), compte, boutiques };
  const manques = [];

  for (const table of TABLES_SAUVEGARDE) {
    try {
      sauvegarde[table] = await lireTranches(table, ids);
    } catch {
      sauvegarde[table] = [];
      manques.push(table);
    }
  }
  sauvegarde.manques = manques;
  sauvegarde.lignes = Object.fromEntries(
    TABLES_SAUVEGARDE.map(t => [t, (sauvegarde[t] || []).length])
  );
  return sauvegarde;
};

export const messageSauvegarde = (sauvegarde) => {
  const total = Object.values(sauvegarde?.lignes || {}).reduce((s, n) => s + n, 0);
  const manques = sauvegarde?.manques || [];
  return manques.length > 0
    ? `⚠️ Sauvegarde enregistrée (${total} lignes) — MAIS ${manques.length} table(s) illisibles : ${manques.join(", ")}`
    : `✅ Sauvegarde téléchargée : ${total} lignes. Garde le fichier hors du téléphone.`;
};
