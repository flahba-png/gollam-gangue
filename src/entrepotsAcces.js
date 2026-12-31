/* ════════════════════════════════════════════════════════════
   TOUS LES EMPLOYÉS D'UNE BOUTIQUE ONT SON ENTREPÔT — 31 décembre 2026

   Dans Gollam, un entrepôt est une boutique à part entière : sa propre
   ligne dans `boutiques`, avec `type: "entrepot"` et un `parent_id` qui
   pointe vers la boutique mère. L'appartenance d'un employé se calcule
   ligne par ligne, dans la table `membres`. Un employé invité dans la
   boutique n'a donc AUCUNE ligne pour l'entrepôt : il ne le voit pas.

   Décision d'Amadou : tout employé d'une boutique doit avoir accès à
   l'entrepôt qui lui est rattaché. Automatiquement, pas au cas par cas.

   POURQUOI UNE VRAIE LIGNE, ET PAS UN RACCOURCI SUR parent_id.
   La sécurité de la base (RLS) s'appuie sur la table `membres`, pas sur
   `parent_id`. Suivre le lien pour afficher l'entrepôt sans créer la
   ligne montrerait l'entrepôt à l'employé... et la base lui refuserait
   les données : l'écran vide de Duékoué, encore. On crée donc la même
   ligne `membres` que pour n'importe quel accès — la base sait déjà la
   gérer, on ne touche pas à sa sécurité sur 21 boutiques en service.

   CE FICHIER NE FAIT QUE CALCULER les lignes manquantes. Il ne lit ni
   n'écrit la base : c'est l'écran Équipe qui insère ce qu'on lui rend.

   La clé qui relie un employé à ses lignes est l'EMAIL, pas l'id : une
   ligne d'entrepôt est une fiche distincte avec son propre id, et
   l'email est déjà la clé qui rattache une fiche à un compte (politique
   membres_claim). On s'aligne dessus. */

export const memeEmail = (a, b) =>
  String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();

/* Les entrepôts rattachés à une boutique, parmi toutes les boutiques
   connues. */
export const entrepotsDe = (boutiqueId, boutiques = []) =>
  (boutiques || []).filter((b) => b?.type === "entrepot" && b?.parent_id === boutiqueId);

/* La ligne d'accès à créer pour un employé sur un entrepôt.

   L'employé garde le rôle et les permissions qu'il a dans la boutique
   mère. Deux jeux de permissions pour une même personne, c'est comme ça
   qu'on obtient un vendeur qui ne peut plus vendre au comptoir mais peut
   vider l'entrepôt. Si on veut le restreindre sur un entrepôt précis, la
   ligne existe ensuite : on l'ajuste là-bas, comme pour tout employé. */
export const ligneAcces = (employe, entrepotId, proprietaireId) => {
  if (!employe?.email || !entrepotId) return null;
  return {
    boutique_id: entrepotId,
    proprietaire_id: proprietaireId,
    email: String(employe.email).trim().toLowerCase(),
    nom: employe.nom || "",
    telephone: employe.telephone || "",
    role: employe.role || "vendeur",
    permissions: employe.permissions ?? null,
  };
};

/* LE CŒUR : quelles lignes manquent pour que TOUS les employés de la
   boutique aient TOUS ses entrepôts ?

   On croise les membres de la boutique mère avec ses entrepôts, et on
   ne garde que les couples (employé, entrepôt) qui n'ont pas déjà une
   ligne. Idempotent : rappelé sans rien de nouveau, il rend une liste
   vide, donc aucune écriture. C'est ce qui permet de l'appeler à chaque
   ouverture de l'écran sans multiplier les lignes.

   - membresBoutique : les lignes `membres` de la boutique mère.
   - entrepots       : les entrepôts rattachés (via entrepotsDe).
   - membresEntrepots: les lignes `membres` déjà posées sur ces entrepôts.

   On ignore les fiches sans email : la clé de rattachement est l'email,
   une fiche sans email ne pourrait jamais être reliée à un compte. */
export const lignesManquantes = ({
  membresBoutique = [],
  entrepots = [],
  membresEntrepots = [],
  proprietaireId = null,
} = {}) => {
  if (!entrepots.length || !membresBoutique.length) return [];
  // Ce qui existe déjà : un couple « id entrepôt + email ».
  const dejaLa = new Set(
    (membresEntrepots || []).map((m) => `${m.boutique_id}\u0000${String(m.email || "").trim().toLowerCase()}`)
  );
  const rows = [];
  for (const emp of membresBoutique) {
    const email = String(emp?.email || "").trim().toLowerCase();
    if (!email) continue;
    /* UN ACCÈS COUPÉ NE S'OUVRE PAS AILLEURS. La liste se recharge juste
       après le cadenas : sans cette ligne, couper un employé lui créait
       aussitôt un accès actif à l'entrepôt. */
    if (emp.actif === false) continue;
    for (const e of entrepots) {
      if (dejaLa.has(`${e.id}\u0000${email}`)) continue;
      const row = ligneAcces(emp, e.id, proprietaireId);
      if (row) rows.push(row);
    }
  }
  return rows;
};
