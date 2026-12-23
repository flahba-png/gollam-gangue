/* ════════════════════════════════════════════════════════════════════
   SAUVEGARDE HEBDOMADAIRE DES DONNÉES GOLLAM
   23 décembre 2026

   POURQUOI CE SCRIPT EXISTE. Supabase en offre gratuite ne fait AUCUNE
   sauvegarde automatique. Une suppression par erreur, une migration qui
   tourne mal, un compte perdu : il n'y a rien à restaurer. C'est le seul
   risque du projet qui peut tout faire perdre d'un coup — pas un écran
   mal fichu, TOUT.

   CE QU'IL FAIT, ET CE QU'IL NE FAIT PAS.
   Il exporte LES DONNÉES, pas la structure. Les tables, les colonnes et
   les règles de sécurité vivent dans les fichiers SUPABASE_MIGRATION_*.sql
   du dépôt, qui sont versionnés. Les deux ensemble font une restauration
   complète :
        structure (git)  +  données (ce script)  =  tout
   Seul l'un des deux ne suffit pas. C'est pour ça que ce fichier est
   dans le dépôt et pas ailleurs.

   IL N'UTILISE QUE TES PROPRES DROITS. Pas de clé `service_role` — celle
   qui contourne toute la sécurité. Le script se connecte avec TON compte
   et n'exporte donc que ce que la RLS t'autorise à lire : tes boutiques.
   C'est voulu. Une sauvegarde ne doit pas demander plus de pouvoir que
   son propriétaire.

   TON MOT DE PASSE N'EST ÉCRIT NULLE PART. Il arrive par une variable
   d'environnement que sauvegarde.ps1 remplit à partir d'une invite
   masquée, le temps du script. Il ne touche jamais le disque.
   ════════════════════════════════════════════════════════════════════ */
import { createClient } from "@supabase/supabase-js";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const URL = process.env.VITE_SUPABASE_URL;
const KEY = process.env.VITE_SUPABASE_ANON_KEY;
const MAIL = process.env.GOLLAM_MAIL;
const PASS = process.env.GOLLAM_PASS;

if (!URL || !KEY) {
  console.error("❌ VITE_SUPABASE_URL ou VITE_SUPABASE_ANON_KEY manquant (.env).");
  process.exit(1);
}
if (!MAIL || !PASS) {
  console.error("❌ Lance plutôt sauvegarde.ps1 : c'est lui qui demande l'email et le mot de passe.");
  process.exit(1);
}

/* Toutes les tables que l'application lit. Si une table manque ici, elle
   ne sera pas sauvegardée — d'où le contrôle en fin de script. */
const TABLES = [
  "abonnements", "bons_commande", "boutiques", "clients", "clotures",
  "codes_activation", "commandes", "credits", "dettes_fournisseurs",
  "documents", "fidelite_rachats", "fournisseurs", "historique",
  "journal_audit", "logs_modifications", "membres", "messages",
  "notes_client", "ouvertures_caisse", "factures_fournisseurs",
  "plafonds", "produits", "promotions", "taxes", "tranches_prix",
  "transferts",
];

/* LA PAGINATION N'EST PAS UN DÉTAIL. Supabase renvoie 1 000 lignes au
   maximum par requête. Sans pagination, une sauvegarde de 2 700 articles
   en contiendrait 1 000 — et paraîtrait réussie. Une sauvegarde
   silencieusement incomplète est pire que pas de sauvegarde : on cesse
   de s'inquiéter. */
const PAS = 1000;

const toutLire = async (sb, table) => {
  const lignes = [];
  for (let debut = 0; ; debut += PAS) {
    const { data, error } = await sb.from(table).select("*").range(debut, debut + PAS - 1);
    if (error) return { error };
    lignes.push(...(data || []));
    if (!data || data.length < PAS) break;
  }
  return { lignes };
};

const main = async () => {
  const sb = createClient(URL, KEY, { auth: { persistSession: false } });

  const { error: eLogin } = await sb.auth.signInWithPassword({ email: MAIL, password: PASS });
  if (eLogin) {
    console.error(`❌ Connexion refusée : ${eLogin.message}`);
    process.exit(1);
  }

  const jour = new Date().toISOString().slice(0, 10);
  const dossier = join("sauvegardes", jour);
  mkdirSync(dossier, { recursive: true });

  let total = 0;
  const manquantes = [];
  const vides = [];

  for (const table of TABLES) {
    const { lignes, error } = await toutLire(sb, table);
    if (error) {
      /* On DIT ce qui n'a pas pu être lu. Une table absente de la base
         n'est pas la même chose qu'une table vide, et ni l'une ni
         l'autre ne doit passer inaperçue. */
      manquantes.push(`${table} (${error.message})`);
      console.log(`  ⚠️  ${table.padEnd(24)} ILLISIBLE`);
      continue;
    }
    writeFileSync(join(dossier, `${table}.json`), JSON.stringify(lignes, null, 1), "utf8");
    total += lignes.length;
    if (lignes.length === 0) vides.push(table);
    console.log(`  ✓  ${table.padEnd(24)} ${String(lignes.length).padStart(6)} lignes`);
  }

  await sb.auth.signOut();

  const bilan = {
    date: new Date().toISOString(),
    lignes_totales: total,
    tables_ecrites: TABLES.length - manquantes.length,
    tables_illisibles: manquantes,
    tables_vides: vides,
    rappel: "Les données seules ne restaurent rien : il faut aussi les fichiers SUPABASE_MIGRATION_*.sql du dépôt pour recréer les tables et les règles de sécurité.",
  };
  writeFileSync(join(dossier, "_bilan.json"), JSON.stringify(bilan, null, 2), "utf8");

  console.log(`\n📦 ${total} lignes dans ${dossier}`);
  if (manquantes.length) {
    console.log(`\n⚠️  ${manquantes.length} table(s) ILLISIBLE(S) — la sauvegarde est INCOMPLÈTE :`);
    manquantes.forEach(m => console.log(`     ${m}`));
    process.exit(2);   // un code de sortie ≠ 0, pour qu'un oubli se voie
  }
  console.log("✅ Sauvegarde complète.");
};

main().catch(e => { console.error(`❌ ${e.message}`); process.exit(1); });
