import { supabase } from "./supabase";
import { fmt, todayISO, heure, isoVersFr } from "./theme";
import { noterEtape, etapeFaite, oublierOperation } from "./idempotence";
import { estPanneReseau } from "./reseau";
import { echapperLike } from "./like";
import { trouverArticle, trouverArticleParNom } from "./articleParNom";

// Date métier d'une opération : celle que la boutique a saisie si elle est
// valide et pas dans le futur, sinon aujourd'hui. On ne fait jamais confiance
// à la valeur brute : elle peut venir de l'outbox hors-ligne, donc d'un
// appareil dont l'horloge ou la saisie est douteuse.
export const dateMetier = (dateOp) => {
  const auj = todayISO();
  if (!dateOp || !/^\d{4}-\d{2}-\d{2}$/.test(dateOp)) return auj;
  return dateOp > auj ? auj : dateOp;
};

/* QUELLE DETTE RETIRER QUAND ON ANNULE UNE VENTE À CRÉDIT.

   Vit ici, à côté de l'écriture du crédit : créer et annuler sont les deux
   faces d'un même geste, et les séparer les ferait diverger.

   Le défaut corrigé le 18 déc. 2026 : l'annulation supprimait « même client,
   même article » sans viser de fiche précise, donc TOUTES celles qui
   collaient. Un client ayant pris deux fois la même batterie à crédit, deux
   jours différents, perdait ses DEUX dettes quand on annulait une seule des
   deux ventes. De l'argent qui disparaît du carnet sans que personne ne l'ait
   payé, et rien à l'écran pour le dire.

   La règle, dans cet ordre :
   1. Une fiche NON ENTAMÉE d'abord. Retirer celle sur laquelle le client a
      déjà versé effacerait une dette que des paiements concernent encore.
   2. À défaut, la plus récente — et l'appelant doit alors prévenir, parce
      qu'il vient de retirer une dette ayant reçu de l'argent.
   3. Rien à faire s'il n'y a aucune fiche : on ne devine pas.

   Retourne la fiche choisie, ou null. */
export const choisirCreditAAnnuler = (candidates) => {
  const liste = (candidates || []).filter(Boolean);
  if (!liste.length) return null;
  const plusRecente = (tab) => [...tab].sort((x, y) =>
    new Date(y.created_at || 0) - new Date(x.created_at || 0))[0];
  const vierges = liste.filter(c => !(c.avance > 0));
  return vierges.length ? plusRecente(vierges) : plusRecente(liste);
};

// Retire des unités du stock sans risque quand plusieurs personnes saisissent
// en même temps. La mise à jour n'a lieu QUE si le stock n'a pas bougé depuis
// la lecture (`.eq("stock", actuel)`). Sinon une autre caisse est passée : on
// relit et on recommence. Sans ça, deux ventes simultanées écrasent le calcul
// l'une de l'autre et le stock se décale silencieusement.
// Marque la date du dernier mouvement d'un produit (date métier, pas l'instant
// d'écriture). Jamais bloquant : si la colonne manque encore (migration 44 pas
// passée) ou que la mise à jour échoue, l'opération métier reste valide.
export const marquerMouvement = async (produitIds, dateIso) => {
  const ids = (Array.isArray(produitIds) ? produitIds : [produitIds]).filter(Boolean);
  if (ids.length === 0 || !dateIso) return;
  try { await supabase.from("produits").update({ dernier_mouvement: dateIso }).in("id", ids); }
  catch { /* colonne absente ou réseau : sans conséquence sur la vente */ }
};

export const retirerDuStock = async (id, qte, essais = 5) => {
  for (let i = 0; i < essais; i++) {
    const { data: p, error } = await supabase.from("produits").select("stock").eq("id", id).maybeSingle();
    if (error || !p) return { ok: false, err: "produit introuvable" };
    const actuel = p.stock || 0;
    if (actuel < qte) return { ok: false, err: `stock insuffisant (${actuel} dispo)` };
    const { data: maj } = await supabase.from("produits")
      .update({ stock: actuel - qte })
      .eq("id", id).eq("stock", actuel)
      .select("id");
    if (maj && maj.length > 0) return { ok: true };
  }
  return { ok: false, err: "stock très sollicité, recommence la vente" };
};

// Remet des unités (annulation partielle, retour). Même protection.
export const rendreAuStock = async (id, qte, essais = 5) => {
  for (let i = 0; i < essais; i++) {
    const { data: p, error } = await supabase.from("produits").select("stock").eq("id", id).maybeSingle();
    if (error || !p) return { ok: false, err: "produit introuvable" };
    const actuel = p.stock || 0;
    const { data: maj } = await supabase.from("produits")
      .update({ stock: actuel + qte })
      .eq("id", id).eq("stock", actuel)
      .select("id");
    if (maj && maj.length > 0) return { ok: true };
  }
  return { ok: false, err: "stock très sollicité" };
};

// Cœur d'écriture des opérations métier (vente, crédit, réception stock, dépense).
// Extrait d'App.jsx : aucune dépendance à React, donc testable isolément.
// Renvoie { ok: true } ou { ok: false, err: "message lisible" }.
export const ecrireOperation = async (donnees, boutiqueId, monNom = "", opId = null) => {
  const { action, nom, quantite, prixVente, prixAchat, montantDepense, isCredit, client, avance, modePaiement = "especes", clientPhone = "", paiements = null, natureEntree = null } = donnees;
  const uid = boutiqueId;
  // date_iso = jour auquel l'opération compte (modifiable à la saisie)
  // heure    = instant réel de la saisie, jamais retouché : c'est la trace
  const dateIso = dateMetier(donnees.dateOp);

  // Réseau faible : une opération peut être rejouée alors qu'elle est DÉJÀ
  // passée (la base l'a reçue, la réponse s'est perdue). Avant de refaire
  // quoi que ce soit, on demande à la base si elle connaît ce numéro.
  if (opId) {
    const { data: deja, error: errDeja } = await supabase
      .from("historique").select("id").eq("op_id", opId).limit(1);
    // Une erreur ici (colonne absente, réseau coupé) ne doit pas bloquer :
    // on continue, les autres garde-fous restent en place.
    if (!errDeja && deja && deja.length > 0) {
      oublierOperation(opId);
      return { ok: true, deja: true };
    }
  }

  const log = { boutique_id: uid, heure: heure(), date_iso: dateIso, texte: "", type: action, montant: 0, benefice_etabli: 0, details_facture: null, mode_paiement: modePaiement, paiements: null, vendeur_nom: monNom };
  // Paiement mixte : on garde la répartition et on étiquette le mode
  if (paiements && typeof paiements === "object" && Object.keys(paiements).length) {
    log.paiements = paiements;
    const cles = Object.keys(paiements);
    log.mode_paiement = cles.length > 1 ? "mixte" : cles[0];
  }

  if (action === "vente") {
    // Panier multi-articles : compat avec l'ancien format mono-produit
    const lignesEntree = donnees.lignes || [{ nom, quantite, prixVente }];

    // 1. Validation : on résout et vérifie TOUT le stock avant d'écrire quoi que ce soit
    const resolues = [];
    for (const l of lignesEntree) {
      /* CELLE-CI ÉCHOUAIT DÉJÀ FERMÉ — mais en mentant sur la raison.
         Deux articles du même nom faisaient dire « introuvable dans le
         stock » d'un article posé sur l'étagère. Le commerçant le
         cherchait au catalogue, l'y trouvait, et ne comprenait pas.
         On refuse toujours la vente, mais on dit QUOI corriger. */
      /* L'IDENTIFIANT VIENT DU PANIER (SaisieForm) : il lève toute
         ambiguïté entre deux marques du même nom, et retrouve un article
         renommé. Le nom ne sert que de filet. */
      const trouve = await trouverArticle({ boutiqueId: uid, id: l.produitId, nom: l.nom, marque: l.marque });
      if (trouve.erreur) return { ok: false, err: `Le catalogue n'a pas répondu pour "${l.nom}" (${trouve.erreur}). Réessaie.` };
      if (trouve.plusieurs) return { ok: false, err: `Deux articles portent le nom "${l.nom}" : corrige le catalogue (garde une seule ligne) avant de le vendre.` };
      const produit = trouve.produit;
      if (!produit) return { ok: false, err: `"${l.nom}" introuvable dans le stock.` };
      if ((produit.stock || 0) < l.quantite) return { ok: false, err: `Stock insuffisant pour ${l.nom} (${produit.stock} dispo).` };
      const pu = l.prixVente || produit.prix_vente || 0;
      const coutReel = (produit.prix_achat || 0) + (produit.frais_unitaire || 0);
      resolues.push({ produit, qte: l.quantite, pu, total: pu * l.quantite, gain: (pu - coutReel) * l.quantite, nom: produit.nom });
    }

    const totalBrut = resolues.reduce((s, r) => s + r.total, 0);
    const gainBrut = resolues.reduce((s, r) => s + r.gain, 0);
    /* REMISE ET AVANCE SONT BORNÉES DES DEUX CÔTÉS.

       Le plafond existait déjà ; le plancher manquait. Une remise négative
       AUGMENTE le total — le client paie plus que le prix affiché, et la
       marge calculée est fausse dans le même mouvement.

       Sur l'avance c'est pire, parce qu'elle décide de la dette :
         · avance négative sur une vente de 45 000 → reste 50 000. Le carnet
           réclame plus que la marchandise emportée, et le journal enregistre
           un encaissement NÉGATIF, qui diminue la recette du jour.
         · avance supérieure au total → reste négatif. Une dette en moins-value
           qui RETRANCHE de ce que doivent les autres clients partout où les
           restes sont additionnés : plafond de crédit, recherche globale,
           total dû de la fiche.

       Un « - » se tape par erreur sur un clavier numérique de téléphone, et
       rien à l'écran ne disait que le chiffre était absurde. On borne ici,
       dans le seul endroit qui écrit un crédit, plutôt que dans chaque
       formulaire : un écran oublié ne peut plus passer à côté. */
    const remise = Math.min(Math.max(0, donnees.remise || 0), totalBrut); // la remise sort de la marge
    const totalVente = totalBrut - remise;
    const gain = gainBrut - remise;
    /* L'IDENTIFIANT DE L'ARTICLE VOYAGE AVEC LA LIGNE.

       Jusqu'au 22 déc. 2026 la ligne enregistrée ne gardait que le nom.
       Un article renommé coupait donc son propre passé en deux, et la
       fiche produit ne pouvait rien rapprocher de sûr.

       `r.produit.id` plutôt que celui envoyé par l'écran : c'est l'article
       RÉELLEMENT trouvé en base, pas celui que l'écran croyait vendre.

       Le nom reste, et doit rester : les ventes déjà enregistrées n'ont
       que lui, c'est ce qui s'imprime sur le bon, et un article supprimé
       du catalogue garde ainsi un nom lisible sur ses anciens tickets. */
    const lignesFacture = resolues.map(r => ({ produitId: r.produit?.id || null, nom: r.nom, qte: r.qte, pu: r.pu, total: r.total }));
    const resume = resolues.map(r => `${r.qte}x ${r.nom}`).join(", ");
    const nbArticles = resolues.length;
    const avanceValide = Math.min(Math.max(0, parseInt(avance) || 0), totalVente);
    const reste = totalVente - avanceValide;

    /* 2. Plafond de crédit : on vérifie AVANT de toucher au stock.

       CE CONTRÔLE ÉCHOUAIT OUVERT. L'erreur des deux lectures était
       ignorée : réseau faible — le quotidien ici — et `pl` arrivait
       null, donc plafond 0, donc le contrôle était SAUTÉ EN ENTIER. La
       vente à crédit passait quel que soit le plafond posé. Même chose
       pour la dette en cours : lecture ratée, dette comptée à 0, et un
       client déjà au plafond pouvait racheter.

       Un garde-fou qui protège de l'argent doit échouer FERMÉ. On
       refuse la vente à crédit et on dit pourquoi : le commerçant peut
       encaisser comptant, ou réessayer. Il décide en connaissance de
       cause, au lieu d'accorder un crédit qu'il croyait impossible. */
    if (isCredit) {
      const { data: pl, error: ePlafond } = await supabase.from("plafonds")
        .select("plafond").eq("boutique_id", uid).ilike("client", echapperLike(client)).maybeSingle();
      if (ePlafond) {
        return { ok: false, err: "Plafond de crédit illisible (réseau ?). Vente à crédit refusée par prudence — réessaie, ou encaisse comptant." };
      }
      const plafond = pl?.plafond || 0;
      if (plafond > 0) {
        const { data: dettes, error: eDettes } = await supabase.from("credits")
          .select("reste_a_payer").eq("boutique_id", uid).ilike("client", echapperLike(client));
        if (eDettes) {
          return { ok: false, err: "Dette en cours illisible (réseau ?). Vente à crédit refusée par prudence — réessaie, ou encaisse comptant." };
        }
        const detteActuelle = (dettes || []).reduce((s, c) => s + (c.reste_a_payer || 0), 0);
        if (detteActuelle + reste > plafond) {
          return { ok: false, err: `Plafond dépassé pour ${client} : max ${fmt(plafond)}, déjà ${fmt(detteActuelle)} dû.` };
        }
      }
    }

    // 3. Écriture : décrément protégé contre les saisies simultanées.
    // Si une autre caisse a vendu entre-temps, on relit et on recommence ;
    // si un article échoue, on rend ce qui a déjà été retiré (rien à moitié fait).
    // Si cette opération a déjà retiré le stock lors d'un essai précédent,
    // on ne le retire pas une deuxième fois. Sans cette note, un rejeu après
    // coupure viderait le stock deux fois pour une seule vente.
    if (!etapeFaite(opId, "stock")) {
      const retires = [];
      for (const r of resolues) {
        const res = await retirerDuStock(r.produit.id, r.qte);
        if (!res.ok) {
          for (const f of retires) await rendreAuStock(f.id, f.qte);
          return { ok: false, err: `${r.nom} : ${res.err}` };
        }
        retires.push({ id: r.produit.id, qte: r.qte });
      }
      noterEtape(opId, "stock");
      await marquerMouvement(resolues.map(r => r.produit.id), dateIso);
    }

    if (isCredit) {
      log.texte = `📉 [CRÉDIT] ${resume} → ${client}`;
      log.montant = avanceValide;
      log.benefice_etabli = gain;
      log.details_facture = { client, clientPhone, article: resume, lignes: lignesFacture, remise, total: totalVente, reste, type: "Vente à Crédit" };
      // La dette du client. Si elle n'est pas écrite, la marchandise est
      // sortie et plus personne ne sait que le client doit de l'argent.
      // On s'arrête avant d'enregistrer la vente : mieux vaut que le
      // commerçant recommence que de perdre une créance.
      if (!etapeFaite(opId, "credit")) {
        const { error: errCredit } = await supabase.from("credits").insert({ boutique_id: uid, client, client_phone: clientPhone, article: resume, total: totalVente, avance: avanceValide, reste_a_payer: reste, date: isoVersFr(dateIso), mode_paiement: modePaiement });
        if (errCredit) return { ok: false, err: `La dette de ${client} n'a pas pu être enregistrée (${errCredit.message}). Recommence la vente.` };
        noterEtape(opId, "credit");
      }
    } else {
      log.texte = nbArticles > 1 ? `🔴 Vente ${nbArticles} articles (${resume})` : `🔴 Vendu ${resume}`;
      log.montant = totalVente;
      log.benefice_etabli = gain;
      log.details_facture = { client: "Client Comptoir", article: resume, lignes: lignesFacture, remise, total: totalVente, reste: 0, type: "Vente Comptant" };
    }

  } else if (action === "depense") {
    log.texte = `💸 ${nom}`;
    log.montant = montantDepense || 0;
    // Qui a réellement pris l'argent (peut différer de celui qui saisit)
    if (donnees.beneficiaire) log.details_facture = { beneficiaire: donnees.beneficiaire };

  } else if (etapeFaite(opId, "stock")) {
    // Rejeu : l'entrée de stock est déjà passée, on ne l'ajoute pas deux fois.
    log.texte = `🟢 Reçu +${quantite}x ${nom}`;
    log.montant = (prixVente || 0) * quantite;
    /* La nature voyage AUSSI dans le rejeu. Une entrée saisie hors
       ligne, payée en espèces, perdrait sinon sa trace d'argent au
       moment où la synchronisation la rejoue — et le commerçant
       chercherait le soir d'où vient le trou dans sa caisse. */
    if (natureEntree) log.details_facture = natureEntree;

  } else {
    /* DEUXIÈME VERROU, CÔTÉ ÉCRITURE. Borner dans l'écran ne suffit
       pas : cette fonction est aussi appelée par la synchronisation des
       filets hors-ligne, qui rejoue des opérations enregistrées plus
       tôt — y compris celles saisies avant ce correctif. Une quantité
       négative ici retirerait du stock en annonçant une réception. */
    if (!(quantite > 0)) {
      return { ok: false, err: "Quantité invalide : une entrée de stock doit être positive." };
    }
    /* LES PRIX AUSSI, ET C'EST LE PLUS DURABLE DES DÉGÂTS.

       La quantité était bornée, les prix non. Un prix de vente négatif tapé
       une fois SE GRAVE SUR L'ARTICLE : chaque vente suivante s'enregistre
       alors en montant négatif, et la recette du jour baisse à chaque fois
       qu'on vend cet article. Un seul « - » et le mal dure, sans que rien ne
       le rattache à la réception où il a été tapé.

       Même verrou que pour la quantité, et pour la même raison : la
       synchronisation hors-ligne rejoue des opérations saisies avant ce
       correctif, donc l'écran ne suffit pas. */
    const pv = Math.max(0, parseInt(prixVente) || 0);
    const pa = Math.max(0, parseInt(prixAchat) || 0);
    const fId = donnees.fournisseurId || null;
    /* NE PAS CRÉER UNE LIGNE DE PLUS QUAND ON N'A PAS SU LIRE.
       Deux articles du même nom renvoyaient « rien trouvé », et cette
       fonction INSÉRAIT une troisième ligne — le doublon se multipliait
       à chaque réception. Voir src/articleParNom.js. */
    const recherche = await trouverArticleParNom(uid, nom);
    if (recherche.erreur) {
      return { ok: false, err: `Le catalogue n'a pas répondu pour ${nom} (${recherche.erreur}). Rien n'a été enregistré — réessaie.` };
    }
    if (recherche.plusieurs) {
      return { ok: false, err: `Deux articles portent le nom ${nom} : impossible de savoir lequel reçoit les ${quantite}. Corrige le catalogue (garde une seule ligne), puis recommence.` };
    }
    const existant = recherche.produit;
    if (existant) {
      /* L'ÉCHEC DE CETTE ÉCRITURE ÉTAIT IGNORÉ. L'application annonçait
         « Reçu 10x », le journal l'écrivait, et le stock n'avait pas bougé :
         la marchandise sur l'étagère, absente de l'application. Un écart de
         stock sans cause visible, que l'inventaire découvre des semaines
         plus tard. On le dit, et on n'écrit pas la ligne de journal. */
      const { error: errStock } = await supabase.from("produits").update({
        stock: (existant.stock || 0) + quantite,
        ...(pv ? { prix_vente: pv } : {}),
        ...(pa ? { prix_achat: pa } : {}),
        ...(fId ? { fournisseur_id: fId } : {}),
      }).eq("id", existant.id);
      if (errStock) {
        return { ok: false, err: `Le stock de ${nom} n'a pas pu être mis à jour (${errStock.message}). Rien n'a été enregistré — réessaie.` };
      }
      await marquerMouvement(existant.id, dateIso);
    } else {
      const { data: cree } = await supabase.from("produits")
        .insert({ boutique_id: uid, nom, prix_achat: pa, prix_vente: pv, stock: quantite, fournisseur_id: fId })
        .select("id");
      await marquerMouvement((cree || []).map(p => p.id), dateIso);
    }
    noterEtape(opId, "stock");
    log.texte = `🟢 Reçu +${quantite}x ${nom}`;
    log.montant = pv * quantite;
    /* DE QUELLE NATURE EST CETTE ENTRÉE — 28 décembre 2026.
       Ajustement, achat payé, achat à crédit. Construit par
       entreeStock.js, qui porte le raisonnement. Ici on se contente de
       le ranger : cette fonction ne doit pas savoir ce qu'est une
       dette. L'absence de nature reste permise — toutes les entrées
       déjà enregistrées n'en ont pas, et on n'invente pas un achat
       là où l'information n'a jamais été saisie. */
    if (natureEntree) log.details_facture = natureEntree;
  }

  // DERNIÈRE ÉCRITURE, et la plus importante : sans elle, l'opération
  // n'existe nulle part — ni reçu, ni recette du jour, ni bénéfice — alors
  // que le stock a déjà été déduit juste au-dessus.
  // Avant, on renvoyait { ok: true } sans regarder : le commerçant voyait
  // « enregistré », son stock baissait, et le soir sa caisse ne tombait pas
  // juste. Pire, une vente faite hors ligne était retirée de la file
  // d'attente alors qu'elle n'avait jamais été écrite : perdue pour de bon.
  let { error: errLog } = await supabase.from("historique").insert(opId ? { ...log, op_id: opId } : log);
  // Migration 51 pas encore passée : la colonne op_id n'existe pas. On
  // enregistre quand même l'opération — mieux vaut un anti-doublon absent
  // qu'une vente perdue.
  if (errLog && opId && /op_id/.test(String(errLog.message))) {
    ({ error: errLog } = await supabase.from("historique").insert(log));
  }
  // Doublon refusé par la base : l'opération était déjà enregistrée. C'est
  // exactement ce que l'anti-doublon doit produire — donc une réussite.
  if (errLog && (errLog.code === "23505" || /duplicate key|op_id/.test(String(errLog.message)))) {
    oublierOperation(opId);
    return { ok: true, deja: true };
  }
  if (errLog) return { ok: false, err: `L'opération n'a pas pu être enregistrée (${errLog.message}). Le stock a déjà été ajusté : vérifie avant de recommencer.`, reseau: estPanneReseau(errLog) };
  oublierOperation(opId);
  return { ok: true };
};

/* LE STOCK D'UN BON DE VENTE OU D'UN BON DE LIVRAISON.

   Signalé par un commerçant le 18 déc. 2026 : « quand on fait bon de vente,
   ça ne diminue pas le stock ». C'était exact. L'écran Documents n'écrivait
   que dans la table des documents — ni stock, ni historique. Ce n'était pas
   une panne : ça n'avait jamais été branché.

   Le patron a tranché pour la baisse automatique, en connaissant le risque
   de double comptage s'il saisit AUSSI la vente sur l'écran Vente. On rend
   donc ce choix aussi sûr que possible de l'intérieur :

   · ON NE TOUCHE PAS À LA RECETTE DU JOUR. Un bon de vente naît « impayé » :
     l'écrire comme un encaissement ferait entrer en caisse de l'argent qui
     n'est pas arrivé. On écrit une SORTIE DE STOCK (montant 0), ce qui rend
     le mouvement visible dans l'historique sans inventer de chiffre
     d'affaires. Le côté argent reste à décider.

   · UN SEUL MOUVEMENT PAR DOCUMENT, garanti par la base. Le numéro
     d'opération vaut « doc_<id du document> », et la migration 51 — appliquée
     le même jour — pose un index unique sur ce numéro. Rejouer, réessayer
     après coupure, ou cliquer deux fois ne peut pas sortir le stock deux
     fois : la base refuse la deuxième ligne, et on le voit.

   · RIEN À MOITIÉ FAIT. Si un article manque, on rend ce qui a déjà été
     retiré, exactement comme une vente.

   Les lignes libres — « transport », « main d'œuvre » — ne correspondent à
   aucun article : elles sont ignorées, ce qui est correct. La recherche se
   fait par nom, ce qui est fiable depuis qu'un article ne peut plus porter
   le nom d'un autre. */

const memeNomArticle = (a, b) =>
  (a || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase() ===
  (b || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

// Les lignes du document qui correspondent à un article suivi en stock.
export const lignesSuivies = (doc, produits = []) =>
  (doc?.lignes || [])
    .map(l => ({
      ligne: l,
      /* L'IDENTIFIANT D'ABORD, LE NOM EN REPLI. Les documents créés avant le
         18 déc. 2026 ne portent que le nom, et les lignes libres
         (« transport », « main d'œuvre ») ne correspondent à aucun article.
         Viser l'identifiant quand il existe rend le mouvement exact même
         après un renommage. */
      produit: (produits || []).find(p => l.produitId && p.id === l.produitId)
            || (produits || []).find(p => memeNomArticle(p.nom, l.nom)),
    }))
    .filter(x => x.produit && (x.ligne.qte || 0) > 0);

/* ══════════════════════════════════════════════════════════════════
   CE QUI MANQUE EN STOCK — 24 décembre 2026.

   Le patron : « j'ai choisi un article en rupture et ça a passé. »

   IL AVAIT RAISON, ET LE TROU ÉTAIT ENTIER : un bon de vente ne
   regarde le stock À AUCUN MOMENT — ni à la création, ni à
   l'encaissement. Seul le bon de livraison en sort, donc seul lui
   refusait. Le catalogue affiche bien « rupture » en rouge, mais
   l'affichage n'est pas un garde.

   C'est la DEUXIÈME fois ce mois-ci qu'un contrôle existait à la
   vente et manquait aux documents — le prix plancher le 23.

   POURQUOI UNE FONCTION À PART, et pas un test glissé dans l'écran :
   on veut pouvoir la prouver sur des cas tordus (ligne libre,
   article renommé, quantité nulle) sans monter tout l'écran.

   ELLE NE DÉCIDE RIEN. Elle dit ce qui manque ; refuser ou avertir
   est le choix de l'appelant, et il diffère : le bon de livraison
   refuse net (il sort la marchandise), le bon de vente avertit
   (le stock en base vient d'un import, et il ment plus souvent
   que le magasin). */
export const lignesEnRupture = (lignes = [], produits = []) => {
  const manquants = [];
  /* ON CUMULE PAR ARTICLE. Deux lignes du même produit — ça arrive quand
     on ajoute « transport » entre les deux — doivent se compter
     ensemble, sinon 3 + 3 passent sur un stock de 4. */
  const demande = new Map();
  for (const l of lignes || []) {
    const qte = Number(l?.qte) || 0;
    if (qte <= 0) continue;
    const p = (produits || []).find(x => l.produitId && x.id === l.produitId)
           || (produits || []).find(x => memeNomArticle(x.nom, l.nom));
    /* PAS D'ARTICLE, PAS DE RUPTURE. Une ligne libre (« transport »,
       « main d'œuvre ») ne tient aucun stock : la refuser bloquerait
       des ventes parfaitement normales. */
    if (!p) continue;
    const e = demande.get(p.id) || { produit: p, qte: 0, nom: l.nom || p.nom };
    e.qte += qte;
    demande.set(p.id, e);
  }
  for (const { produit, qte, nom } of demande.values()) {
    const dispo = Number(produit.stock) || 0;
    if (qte > dispo) manquants.push({ nom: nom || produit.nom, demande: qte, dispo });
  }
  return manquants;
};

export const sortirStockDocument = async ({ doc, produits, boutiqueId, monNom = "" }) => {
  const suivies = lignesSuivies(doc, produits);
  if (suivies.length === 0) return { ok: true, rien: true };

  const opId = `doc_${doc.id}`;
  const retires = [];
  for (const { ligne, produit } of suivies) {
    const res = await retirerDuStock(produit.id, ligne.qte);
    if (!res.ok) {
      for (const f of retires) await rendreAuStock(f.id, f.qte);
      return { ok: false, err: `${ligne.nom} : ${res.err}` };
    }
    retires.push({ id: produit.id, qte: ligne.qte });
  }

  const resume = suivies.map(({ ligne }) => `${ligne.qte}x ${ligne.nom}`).join(", ");
  const { error } = await supabase.from("historique").insert({
    boutique_id: boutiqueId, heure: heure(), date_iso: dateMetier(doc.date),
    texte: `📤 Sortie ${resume} (${doc.numero})`,
    type: "sortie", montant: 0, benefice_etabli: 0, vendeur_nom: monNom,
    op_id: opId,
    details_facture: { article: resume, document: doc.numero, type: "Sortie sur document",
                       lignes: suivies.map(({ ligne }) => ({ nom: ligne.nom, qte: ligne.qte })) },
  });

  /* 23505 = l'index unique de la migration 51 a refusé le doublon. Ce n'est
     pas une panne : ce document avait DÉJÀ sorti son stock. On rend donc ce
     qu'on vient de retirer, sinon le stock baisserait deux fois pour un
     seul document — exactement ce contre quoi le numéro nous protège. */
  if (error?.code === "23505") {
    for (const f of retires) await rendreAuStock(f.id, f.qte);
    return { ok: true, deja: true };
  }
  if (error) {
    for (const f of retires) await rendreAuStock(f.id, f.qte);
    return { ok: false, err: `Le mouvement de stock n'a pas pu être enregistré (${error.message}). Le stock n'a pas bougé.` };
  }
  await marquerMouvement(suivies.map(({ produit }) => produit.id), dateMetier(doc.date));
  return { ok: true, resume };
};

/* ══════════════════════════════════════════════════════════════
   METTRE LE STOCK À CE QU'IL Y A VRAIMENT DANS LE MAGASIN.

   Demandé par le patron le 25 décembre 2026, pour le moment où une vente
   bute sur un stock à zéro : « me proposer de corriger le stock — je tape
   le vrai chiffre, et la vente part de là ».

   CE N'EST NI UNE ENTRÉE NI UNE SORTIE, c'est un constat. Passer par une
   réception (`action: "ajout"`) inventerait un achat : les dépenses
   grossiraient d'une marchandise que personne n'a payée ce jour-là, et le
   bénéfice du mois serait faux. Passer par une sortie ferait l'inverse.

   On écrit donc la même chose que l'écran Inventaire : le stock prend la
   valeur comptée, et le journal reçoit une ligne à montant nul. L'argent
   ne bouge pas, l'écart reste visible.

   CETTE FONCTION EXISTE POUR N'AVOIR QU'UNE SEULE VERSION DU GESTE. Elle
   est née d'une copie de Inventaire.jsx ; deux copies dérivent au premier
   changement, et le même ajustement s'inscrirait différemment selon
   l'écran d'où il est parti.

   LE STOCK D'ABORD, LE JOURNAL ENSUITE, et on le dit si le journal rate :
   un stock corrigé sans trace est un stock que personne ne pourra
   expliquer demain. */
export const corrigerStockCompte = async ({ produit, compte, boutiqueId, monNom = "", motif = "comptage" }) => {
  const avant = produit?.stock || 0;
  const vers = Math.max(0, parseInt(compte) || 0);
  if (!produit?.id || vers === avant) return { ok: true, rien: true };

  const { error: errStock } = await supabase.from("produits").update({ stock: vers }).eq("id", produit.id);
  if (errStock) return { ok: false, err: `${produit.nom} : le stock n'a pas pu être corrigé (${errStock.message}).` };

  const ecart = vers - avant;
  const { error: errLog } = await supabase.from("historique").insert({
    boutique_id: boutiqueId, heure: heure(), date_iso: todayISO(),
    texte: `📋 Inventaire ${produit.nom} : ${avant} → ${vers} (${ecart > 0 ? "+" : ""}${ecart}, ${motif})`,
    type: "inventaire", montant: 0, benefice_etabli: 0, vendeur_nom: monNom,
    details_facture: { article: produit.nom, ecart, motif, type: "Inventaire" },
  });
  if (errLog) return { ok: true, sansTrace: true, nom: produit.nom, ecart };
  return { ok: true, ecart, nom: produit.nom };
};

/* Corrige plusieurs articles d'un coup. On continue après un échec au lieu
   de s'arrêter : le patron a tapé plusieurs chiffres, et abandonner les
   suivants parce qu'un article a raté lui ferait tout recommencer. */
export const corrigerStocksComptes = async ({ corrections = [], boutiqueId, monNom = "" }) => {
  const rates = [], sansTrace = [];
  let faits = 0;
  for (const c of corrections) {
    const r = await corrigerStockCompte({ ...c, boutiqueId, monNom });
    if (!r.ok) { rates.push(r.err); continue; }
    if (r.rien) continue;
    faits += 1;
    if (r.sansTrace) sansTrace.push(r.nom);
  }
  return { ok: rates.length === 0, faits, rates, sansTrace };
};

// Rendre le stock : suppression d'un document qui l'avait sorti.
export const rendreStockDocument = async ({ doc, produits }) => {
  const suivies = lignesSuivies(doc, produits);
  const rates = [];
  for (const { ligne, produit } of suivies) {
    const res = await rendreAuStock(produit.id, ligne.qte);
    if (!res.ok) rates.push(ligne.nom);
  }
  return { ok: rates.length === 0, rates };
};

/* UN BON DE VENTE MARQUÉ « PAYÉE » ENREGISTRE LA VENTE.

   Décision du patron du 18 déc. 2026. Jusque-là le bouton « Payée » ne
   faisait que changer une étiquette : l'argent n'entrait nulle part, et la
   marge non plus. Le commerçant voyait sa journée plus pauvre qu'elle ne
   l'était.

   Trois choix tenus ici, et chacun protège d'un faux chiffre :

   · LA RECETTE PREND LE TOTAL HORS TAXE, après remise. La TVA n'est pas
     l'argent du commerçant, et le reste de l'application compte en hors
     taxe — mélanger les deux rendrait ses journées incomparables entre
     elles. Chez un commerçant sans TVA, les deux totaux sont égaux.

   · LA MARGE NE SORT QUE DES ARTICLES CONNUS, de leur vrai prix d'achat et
     de leurs frais. Une ligne libre (« transport », « main d'œuvre ») entre
     dans la recette mais pas dans la marge : on ignore ce qu'elle a coûté.
     C'est volontairement prudent. Compter son montant entier comme un
     bénéfice ferait croire au commerçant qu'il a gagné plus qu'en réalité,
     et c'est l'erreur qui coûte cher — elle fait dépenser.

   · AUCUNE DETTE N'EST CRÉÉE. Le carnet des crédits reste le seul endroit
     qui en crée. Si le bon de vente en créait une aussi, un commerçant qui
     fait les deux verrait le même client lui devoir deux fois la même
     somme — le double comptage que le patron refuse.

   ON NE TOUCHE PAS AU STOCK : c'est le bon de livraison qui le fait bouger,
   parce que c'est lui qui constate le départ de la marchandise.

   Encaisser deux fois est impossible : op_id + l'index unique de la
   migration 51. Recliquer, ou rejouer après une coupure, n'ajoute rien. */
/* ENCAISSER UNE FACTURE EN PLUSIEURS FOIS — 22 déc. 2026

   LE PROBLÈME. Une facture n'avait que deux états : impayée ou payée. Un
   client qui règle 50 000 aujourd'hui et le reste vendredi laissait le
   commerçant devant deux mauvais choix : laisser « impayée » et oublier ce
   qui est rentré, ou cocher « payée » et perdre la trace de ce qui reste dû.

   POURQUOI CHAQUE VERSEMENT ENTRE EN CAISSE TOUT DE SUITE.
   Si on attendait le solde pour tout enregistrer, les 50 000 reçus
   aujourd'hui seraient dans le tiroir mais pas dans la recette du jour, et
   la clôture du soir annoncerait un surplus de 50 000. Le commerçant
   chercherait une erreur qui n'existe pas. On copie donc exactement ce que
   fait déjà l'écran Crédits : le versement est une entrée d'argent datée.

   LA MARGE N'EST COMPTÉE QU'UNE FOIS, au premier versement. La marchandise
   n'est vendue qu'une fois ; la répartir sur les versements donnerait une
   marge différente selon le jour où le client passe payer.

   LE STOCK N'EST PAS TOUCHÉ ICI non plus : c'est le bon de livraison qui
   constate le départ de la marchandise.

   DEUX FOIS LE MÊME VERSEMENT EST IMPOSSIBLE : op_id porte le numéro du
   versement, et l'index unique de la migration 51 refuse le doublon. */
export const encaisserVersement = async ({ doc, produits, boutiqueId, monNom = "",
  modePaiement, montant, dejaPaye = 0, rang = 1 }) => {
  const verse = Math.max(0, parseInt(montant) || 0);
  if (verse <= 0) return { ok: false, err: "Montant vide." };

  const total = Math.max(0, doc?.total_ht || 0);
  const avant = Math.max(0, parseInt(dejaPaye) || 0);
  const apres = avant + verse;
  const reste = Math.max(0, total - apres);
  const solde = apres >= total;

  /* La marge, seulement au premier versement. */
  let gain = 0;
  if (avant === 0) {
    const connues = lignesSuivies(doc, produits);
    const gainBrut = connues.reduce((s2, { ligne, produit }) => {
      const cout = (produit.prix_achat || 0) + (produit.frais_unitaire || 0);
      return s2 + ((ligne.pu || 0) - cout) * (ligne.qte || 0);
    }, 0);
    gain = gainBrut - Math.max(0, doc.remise || 0);
  }

  const resume = (doc.lignes || []).map(l => `${l.qte}x ${l.nom}`).join(", ");

  const { error } = await supabase.from("historique").insert({
    boutique_id: boutiqueId, heure: heure(), date_iso: dateMetier(),
    texte: solde
      ? `💰 Solde de ${doc.numero} (${doc.client || "Client Comptoir"})`
      : `💰 Acompte sur ${doc.numero} (${doc.client || "Client Comptoir"})`,
    type: "vente", montant: verse, benefice_etabli: gain, vendeur_nom: monNom,
    mode_paiement: modePaiement || "especes",
    op_id: `docvers_${doc.id}_${rang}`,
    details_facture: {
      client: doc.client || "Client Comptoir", clientPhone: doc.client_phone || "",
      article: solde ? `Solde : ${resume}` : `Acompte : ${resume}`,
      document: doc.numero,
      type: solde ? "Solde de facture" : "Acompte sur facture",
      total: verse, reste, paye: apres, totalFacture: total,
    },
  });

  if (error?.code === "23505") return { ok: true, deja: true, apres, reste, solde };
  if (error) return { ok: false, err: error.message };
  return { ok: true, verse, apres, reste, solde, gain };
};

export const encaisserDocument = async ({ doc, produits, boutiqueId, monNom = "", modePaiement }) => {
  const lignes = doc?.lignes || [];
  if (lignes.length === 0) return { ok: true, rien: true };

  const connues = lignesSuivies(doc, produits);
  const gainBrut = connues.reduce((s, { ligne, produit }) => {
    const cout = (produit.prix_achat || 0) + (produit.frais_unitaire || 0);
    return s + ((ligne.pu || 0) - cout) * (ligne.qte || 0);
  }, 0);

  const recette = Math.max(0, doc.total_ht || 0);
  // La remise sort de la marge, comme sur l'écran Vente.
  const gain = gainBrut - Math.max(0, doc.remise || 0);
  const resume = lignes.map(l => `${l.qte}x ${l.nom}`).join(", ");
  const libres = lignes.length - connues.length;

  const { error } = await supabase.from("historique").insert({
    boutique_id: boutiqueId, heure: heure(), date_iso: dateMetier(doc.date),
    texte: `🔴 Vendu ${resume} (${doc.numero})`,
    type: "vente", montant: recette, benefice_etabli: gain, vendeur_nom: monNom,
    mode_paiement: modePaiement || "especes",
    op_id: `docpay_${doc.id}`,
    details_facture: {
      client: doc.client || "Client Comptoir", clientPhone: doc.client_phone || "",
      article: resume, document: doc.numero, type: "Vente sur bon de vente",
      lignes: lignes.map(l => ({ nom: l.nom, qte: l.qte, pu: l.pu, total: (l.qte || 0) * (l.pu || 0) })),
      remise: doc.remise || 0, total: recette, reste: 0,
    },
  });

  if (error?.code === "23505") return { ok: true, deja: true };
  if (error) return { ok: false, err: error.message };
  return { ok: true, recette, gain, libres };
};
