/* REMETTRE EN PLACE UNE SAUVEGARDE.

   La sauvegarde emporte quatorze tables depuis le 11 déc. 2026. La
   restauration, elle, n'en savait remettre que quatre : produits,
   historique, crédits, documents. Les clients, les fournisseurs, les
   dettes, les commandes étaient DANS le fichier mais ne revenaient pas.

   Une sauvegarde qu'on ne sait pas remettre en place n'est qu'une
   demi-sauvegarde : le jour du sinistre, il faudrait tout ressaisir à la
   main depuis un fichier JSON.

   Ce fichier est séparé d'App.jsx pour être éprouvé. La logique de
   dédoublonnage est pure : elle ne parle ni au réseau ni à l'écran. */

export const norm = (s) => String(s ?? "").trim().toLowerCase();

/* Chaque table a une CLÉ de dédoublonnage : les champs qui, à eux tous,
   désignent la même chose. Restaurer deux fois le même fichier ne doit
   rien créer en double — un commerçant qui doute clique deux fois.

   Les champs listés dans `texte` sont comparés sans tenir compte de la
   casse ni des espaces : « Awa » et « awa  » sont le même client. Les
   autres sont comparés tels quels, car 0 et "0" ne doivent pas se
   confondre avec null. */
export const TABLES_RESTAURATION = [
  // Les parents d'abord : d'autres tables les référencent.
  { table: "clients", cle: ["nom"], texte: ["nom"] },
  { table: "fournisseurs", cle: ["nom"], texte: ["nom"] },

  { table: "produits", cle: ["nom"], texte: ["nom"] },
  { table: "historique", cle: ["date_iso", "heure", "texte", "montant"] },
  { table: "credits", cle: ["client", "article", "total"], texte: ["client", "article"] },
  { table: "documents", cle: ["numero"] },
  { table: "notes_client", cle: ["client", "texte", "created_at"], texte: ["client"] },
  { table: "plafonds", cle: ["client"], texte: ["client"] },
  { table: "fidelite_rachats", cle: ["client", "points", "valeur", "created_at"], texte: ["client"] },
  { table: "promotions", cle: ["date_debut", "date_fin", "pourcentage"] },
  { table: "clotures", cle: ["vendeur_nom", "date"], texte: ["vendeur_nom"] },

  /* L'ÉQUIPE. `user_id` est vidé à la restauration, et ce n'est pas une
     précaution : c'est le mécanisme. Un employé est rattaché à son compte
     par un `user_id`, qui ne veut plus rien dire sur une autre base. En le
     laissant vide, la ligne redevient une invitation en attente, et
     l'employé la réclame tout seul à sa prochaine connexion — l'app relie
     par l'email (App.jsx, « Réclamer les invitations en attente »). Ses
     permissions, elles, reviennent telles quelles. */
  { table: "membres", cle: ["email"], texte: ["email"], vider: ["user_id"] },

  /* LA TRACE. Deux journaux que rien ne reconstitue : qui a fait un
     retour, qui a modifié ou supprimé un mouvement. L'empreinte inclut
     `created_at` parce que c'est le seul champ qui distingue deux actions
     identiques faites à deux moments. Ces deux tables gardent donc leur
     `created_at` à l'insertion (`garderDate`), sans quoi une trace de
     septembre reviendrait datée d'aujourd'hui et une deuxième
     restauration dupliquerait tout. */
  { table: "journal_audit", cle: ["created_at", "action", "user_nom"], texte: ["user_nom"], garderDate: true },
  { table: "logs_modifications", cle: ["created_at", "table_cible", "cible_id", "action"], garderDate: true },

  // Celles-ci pointent vers un fournisseur par son identifiant : il
  // change à la restauration, donc il faut le recâbler.
  { table: "dettes_fournisseurs", cle: ["fournisseur_nom", "description", "total", "date"], texte: ["fournisseur_nom"], recabler: { fournisseur_id: "fournisseurs" } },
  { table: "commandes", cle: ["fournisseur_nom", "total", "date"], texte: ["fournisseur_nom"], recabler: { fournisseur_id: "fournisseurs" } },
  { table: "bons_commande", cle: ["fournisseur_nom", "date", "montant"], texte: ["fournisseur_nom"], recabler: { fournisseur_id: "fournisseurs" } },
];

export const CONFIG = Object.fromEntries(TABLES_RESTAURATION.map(c => [c.table, c]));

/* L'empreinte d'une ligne. Le boutique_id en fait partie : deux boutiques
   peuvent légitimement avoir un client du même nom. */
export const signature = (table, ligne, bid) => {
  const c = CONFIG[table];
  if (!c) return null;
  const champs = c.cle.map(ch =>
    (c.texte || []).includes(ch) ? norm(ligne?.[ch]) : String(ligne?.[ch] ?? "")
  );
  return [bid, ...champs].join("|");
};

/* On retire l'identifiant, que la base redonnera. La date de création
   aussi, SAUF pour les journaux d'audit : là, la date EST la donnée. Une
   trace qui dit « retour fait aujourd'hui » alors que l'action date de
   septembre n'est plus une trace, c'est un faux. Et comme l'empreinte
   anti-doublon de ces tables est bâtie sur `created_at`, la garder est
   aussi ce qui empêche une deuxième restauration de tout dupliquer. */
const sansId = (ligne, garderDate = false) => {
  const copie = { ...ligne };
  delete copie.id;
  if (!garderDate) delete copie.created_at;
  return copie;
};

/* Prépare ce qu'il faut insérer, table par table.

   `mapBoutiques` : ancien id de boutique -> id cible.
   `existants`    : { table: [lignes déjà en base] }, pour ne rien doubler.
   `mapParents`   : { fournisseurs: { "boutique|nom": id } }, pour recâbler.

   Fonction pure : aucun appel réseau, donc éprouvable. */
export const preparerInsertions = ({ data, mapBoutiques, existants = {}, mapParents = {} }) => {
  const aImporter = {};
  const ignorees = {};

  for (const { table, recabler, vider, garderDate } of TABLES_RESTAURATION) {
    const lignes = Array.isArray(data?.[table]) ? data[table] : [];
    const deja = new Set((existants[table] || []).map(r => signature(table, r, r.boutique_id)));
    const sorties = [];
    let doublons = 0;

    for (const ligne of lignes) {
      const bid = mapBoutiques[ligne?.boutique_id];
      if (!bid) continue;                       // boutique absente du fichier
      const sig = signature(table, ligne, bid);
      if (deja.has(sig)) { doublons++; continue; }
      deja.add(sig);                            // doublons DANS le fichier aussi

      const prete = { ...sansId(ligne, garderDate), boutique_id: bid };

      for (const [champ, tableParent] of Object.entries(recabler || {})) {
        /* L'ancien identifiant ne veut plus rien dire. On retrouve le
           parent par son nom ; s'il est introuvable, on met null plutôt
           que de pointer vers le fournisseur de quelqu'un d'autre — le
           nom reste écrit dans la ligne, donc rien n'est perdu pour le
           commerçant qui la lira. */
        const nom = norm(ligne?.[tableParent === "fournisseurs" ? "fournisseur_nom" : "nom"]);
        prete[champ] = (mapParents[tableParent] || {})[`${bid}|${nom}`] ?? null;
      }
      // Champs qui ne veulent plus rien dire sur une autre base.
      for (const champ of (vider || [])) prete[champ] = null;

      sorties.push(prete);
    }
    if (sorties.length) aImporter[table] = sorties;
    if (doublons) ignorees[table] = doublons;
  }
  return { aImporter, ignorees };
};

export const resumeRestauration = ({ aImporter, ignorees }) => {
  const total = Object.values(aImporter).reduce((s, l) => s + l.length, 0);
  const doublons = Object.values(ignorees).reduce((s, n) => s + n, 0);
  if (total === 0) {
    return doublons > 0
      ? `✅ Rien à restaurer : ces ${doublons} élément(s) sont déjà en base.`
      : "⚠️ Rien à restaurer dans ce fichier.";
  }
  const detail = Object.entries(aImporter).map(([t, l]) => `${t} ${l.length}`).join(", ");
  return `✅ Restauration terminée : ${total} élément(s) réintégré(s)${doublons ? `, ${doublons} doublon(s) ignoré(s)` : ""} — ${detail}.`;
};
