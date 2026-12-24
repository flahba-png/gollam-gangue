/* LES TAXES — plusieurs taux nommés, choisis sur le document.

   CE QUE LE PATRON A TRANCHÉ (22 déc. 2026) : un seul taux par vente, mais
   plusieurs taux nommés réutilisables. Donc AUCUN réglage sur les 2724
   articles — la taxe se choisit sur le document, pas sur la fiche produit.

   `boutiques.taux_tva` N'EST PAS SUPPRIMÉ : il reste la valeur par défaut.
   Une boutique qui ne crée aucune taxe continue exactement comme avant.

   ─────────────────────────────────────────────────────────────────────
   LA CONVENTION : LES PRIX SONT HORS TAXE, LA TAXE S'AJOUTE

   TRANCHÉ PAR LE PATRON LE 24 DÉCEMBRE 2026 : « le prix doit pas contenir
   la taxe. »

   L'HISTOIRE, PARCE QU'ELLE EXPLIQUE LA FORME DE CE FICHIER. Le 22 déc.
   2026, l'application portait DEUX conventions opposées. La comptabilité,
   les statistiques et le rapport mensuel retiraient la taxe du prix
   (HT = TTC ÷ 1,18). L'écran Documents, lui, l'ajoutait par-dessus
   (TTC = HT + taxe). Un article à 10 000 au comptoir se facturait 11 800
   sur un bon : le même article, deux prix, selon le papier.

   On avait alors unifié sur TTC. Le patron a tranché l'inverse. C'est son
   commerce et sa déclaration : le prix du catalogue est hors taxe, la
   taxe vient par-dessus.

   ─────────────────────────────────────────────────────────────────────
   ET LA PROMESSE DU 22 DÉCEMBRE N'ÉTAIT PAS TENUE

   Ce fichier annonçait « pas vingt endroits à reprendre ». En basculant,
   on en a trouvé CINQ qui recopiaient la règle sans jamais lire le
   drapeau : compta.js, rapport.js, Stats.jsx et receipt.js (deux fois).
   Passer le drapeau à false sans les toucher aurait ramené exactement le
   bug du 22 décembre, à l'envers — les documents ajoutant la taxe pendant
   que la comptabilité continuait à la retirer.

   Elles appellent toutes `ventilerTVA` maintenant. UNE SEULE RÈGLE. */

export const TAXE_DANS_LE_PRIX = false;

/* ─────────────────────────────────────────────────────────────────────
   DEUX OPÉRATIONS, PAS UNE. C'est la leçon du 24 décembre 2026.

   En basculant sur « le prix ne contient pas la taxe », j'ai d'abord fait
   passer la comptabilité, le rapport mensuel, les statistiques et le reçu
   de vente par une seule fonction qui AJOUTAIT la taxe. Les tests de
   compta l'ont arrêté net, et ils avaient raison :

        UNE VENTE DE 11 800 ENREGISTRÉE, C'EST 11 800 F ENCAISSÉS.
        On n'ajoute pas une taxe à de l'argent déjà reçu : elle est
        dedans, par définition. Le journal serait devenu déséquilibré —
        11 800 au débit de la caisse contre 13 924 au crédit.

   Il faut donc distinguer, et les deux cohabitent sans se contredire :

     · UN PRIX (catalogue, ligne de document) → `ventilerPrix`, qui suit
       la convention : hors taxe aujourd'hui, donc la taxe s'ajoute.
       Un bon de 18 000 sort à 21 240.

     · UN MONTANT ENCAISSÉ (une vente dans l'historique, le total d'un
       document) → `extraireTVA`, TOUJOURS. C'est de l'argent reçu ; la
       taxe s'en retire pour être déclarée. Et les 21 240 du bon sont bien
       ce qui est encaissé, puis déclaré comme 18 000 + 3 240.

   L'ARRONDI SE FAIT SUR UN SEUL DES DEUX MONTANTS, l'autre est la
   DIFFÉRENCE : ainsi `ht + tva` fait toujours exactement le `ttc`, au
   franc près. Arrondir les deux séparément laisse un écart d'un franc qui
   saute aux yeux sur un document imprimé. */

/* CE QUI A ÉTÉ ENCAISSÉ : la taxe est dedans, on l'en retire. */
export const extraireTVA = (ttc, taux) => {
  const m = parseInt(ttc) || 0;
  const t = parseFloat(taux) || 0;
  if (t <= 0) return { ht: m, tva: 0, ttc: m };
  const ht = Math.round(m / (1 + t / 100));
  return { ht, tva: m - ht, ttc: m };
};

/* UN PRIX HORS TAXE : la taxe vient par-dessus. */
export const ajouterTVA = (ht, taux) => {
  const m = parseInt(ht) || 0;
  const t = parseFloat(taux) || 0;
  if (t <= 0) return { ht: m, tva: 0, ttc: m };
  const tva = Math.round(m * t / 100);
  return { ht: m, tva, ttc: m + tva };
};

/* UN PRIX, selon la convention en vigueur. */
export const ventilerPrix = (montant, taux) =>
  TAXE_DANS_LE_PRIX ? extraireTVA(montant, taux) : ajouterTVA(montant, taux);

export const TYPES = { tva: "TVA", remise: "Remise" };

/* La base n'est pas encore migrée : on le dit au lieu d'afficher une panne. */
export const estIndisponible = (error) => {
  if (!error) return false;
  const m = `${error.code || ""} ${error.message || ""}`.toLowerCase();
  return m.includes("42p01") || m.includes("does not exist") || m.includes("schema cache");
};

/* LA TAXE QUI S'APPLIQUE, dans l'ordre :
     1. celle choisie sur le document ;
     2. la taxe par défaut de la boutique ;
     3. le vieux `taux_tva` de la boutique ;
     4. aucune.

   Le vieux taux est gardé en troisième position et non en premier :
   dès qu'une taxe nommée existe, c'est elle qui doit gagner, sinon créer
   une taxe ne changerait rien et le patron croirait l'écran cassé. */
export const taxeApplicable = (taxes = [], choisieId = null, boutique = null) => {
  const actives = (taxes || []).filter(t => t.actif !== false);
  const choisie = choisieId
    ? actives.find(t => String(t.id) === String(choisieId))
    : null;
  if (choisie) return choisie;

  /* DÈS QU'UNE TAXE NOMMÉE EXISTE, C'EST ELLE QUI GAGNE.

     Première version : on cherchait la taxe « par défaut », et à défaut on
     retombait sur l'ancien `taux_tva`. Une boutique avec UNE taxe créée
     mais pas cochée « par défaut » continuait donc sur l'ancien taux : le
     patron créait une taxe, rien ne changeait, et il croyait l'écran
     cassé. On prend donc la taxe par défaut, et à défaut la première
     active — l'ancien taux ne reprend la main que s'il n'y a aucune taxe
     du tout. */
  const tva = actives.filter(t => t.type === "tva");
  const parDefaut = tva.find(t => t.par_defaut);
  if (parDefaut) return parDefaut;
  if (tva.length > 0) return tva[0];

  const ancien = parseFloat(boutique?.taux_tva) || 0;
  if (ancien > 0) {
    return { id: null, code: "TVA", libelle: `TVA ${ancien} %`, type: "tva", taux: ancien, herite: true };
  }
  return null;
};

/* ─────────────────────────────────────────────────────────────────────
   LE CALCUL D'UN DOCUMENT

   On rend TOUT : sous-total, remise, HT, taxe, TTC. Un écran qui ne
   reçoit que le total doit recalculer le reste lui-même, et deux calculs
   du même nombre finissent toujours par diverger. */

export const calculerDocument = ({ lignes = [], remise = 0, taxe = null }) => {
  const sousTotal = (lignes || []).reduce(
    (s, l) => s + (parseInt(l.qte) || 0) * (parseInt(l.pu) || 0), 0);
  const remiseF = Math.min(Math.max(0, parseInt(remise) || 0), sousTotal);
  const apresRemise = sousTotal - remiseF;

  const taux = taxe && taxe.type === "tva" ? (parseFloat(taxe.taux) || 0) : 0;
  /* Une « remise » nommée est un rabais réutilisable (remise fidélité,
     remise grossiste) : elle se retire du montant, elle n'est pas une
     taxe. On la traite ici pour qu'elle apparaisse sur le document au
     lieu d'obliger à retaper un montant à la main chaque fois. */
  const rabais = taxe && taxe.type === "remise"
    ? Math.round(apresRemise * (parseFloat(taxe.taux) || 0) / 100) : 0;
  const base = apresRemise - rabais;

  /* LE DOCUMENT NE CALCULE PLUS LA TAXE LUI-MÊME. Il appelait son propre
     `if (TAXE_DANS_LE_PRIX)`, ce qui faisait deux écritures de la même
     règle dans un fichier qui promettait le contraire. */
  const { ht, tva: taxeF, ttc } = ventilerPrix(base, taux);

  return {
    sousTotal, remise: remiseF, rabais, ht, taxe: taxeF, ttc,
    taux, libelleTaxe: taxe ? (taxe.libelle || taxe.code || "Taxe") : null,
    typeTaxe: taxe?.type || null,
  };
};

/* Ce qu'on imprime sous le total. On n'écrit QUE les lignes qui apprennent
   quelque chose — règle déjà posée pour les bons de vente, après la photo
   d'un bon montrant « Sous-total 8 496 · Total HT 8 496 · TOTAL 8 496 ». */
export const lignesTotaux = (c) => {
  const out = [];
  if (c.remise > 0 || c.rabais > 0) out.push({ libelle: "Sous-total", valeur: c.sousTotal });
  if (c.remise > 0) out.push({ libelle: "Remise", valeur: -c.remise });
  if (c.rabais > 0) out.push({ libelle: c.libelleTaxe, valeur: -c.rabais });
  if (c.taxe > 0) {
    out.push({ libelle: "Total HT", valeur: c.ht });
    out.push({ libelle: `${c.libelleTaxe} (${c.taux} %)`, valeur: c.taxe });
  }
  out.push({ libelle: c.taxe > 0 ? "TOTAL TTC" : "TOTAL", valeur: c.ttc, fort: true });
  return out;
};
