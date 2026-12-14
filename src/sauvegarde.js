import { supabase } from "./supabase";

/* LA SAUVEGARDE DES DONNÉES.

   Supabase, 11 déc. 2026 : « Free Plan does not include project
   backups. » Ce fichier est donc la SEULE protection des données des 13
   commerçants — stock, ventes, clients, crédits.

   Sorti de App.jsx pour être éprouvé : il n'était couvert par aucun
   test, alors que c'est le dernier rempart avant la perte sèche. */

/* Toutes les tables rattachées à une boutique. Il en manquait onze, puis
   trois encore, ajoutées le 14 décembre 2026 après recomptage :

   · `membres` — L'ÉQUIPE. C'était le manque le plus coûteux. Sans elle,
     sur un nouveau téléphone le patron doit recréer chaque employé ET
     refaire toutes ses permissions une par une. Or les permissions sont
     le seul garde-fou qui empêche un vendeur de voir les prix d'achat et
     les bénéfices : les refaire de mémoire, c'est en oublier.
   · `journal_audit` et `logs_modifications` — LA TRACE. Qui a fait un
     retour, qui a modifié ou supprimé un mouvement. Si un employé
     conteste, c'est tout ce que le patron a. Perdue, elle ne se
     reconstitue par rien.

   Restent volontairement dehors : `abonnements` (c'est la facturation,
   elle appartient à l'administration, pas au commerçant), `transferts`
   (rattachée au propriétaire et non à une boutique — elle ne passe pas
   par le même filtre, et ses effets sur le stock sont déjà dans
   `produits` et `historique`), `codes_activation` (valable un instant),
   `chat`, `messages` et `erreurs` (aucune valeur comptable). */
export const TABLES_SAUVEGARDE = [
  "produits", "historique", "credits", "documents", "clients",
  "fournisseurs", "notes_client", "dettes_fournisseurs", "commandes",
  "bons_commande", "promotions", "fidelite_rachats", "clotures", "plafonds",
  "membres", "journal_audit", "logs_modifications",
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
