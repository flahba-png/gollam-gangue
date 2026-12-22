/* LES TAXES — plusieurs taux nommés, choisis sur le document.

   CE QUE LE PATRON A TRANCHÉ (22 déc. 2026) : un seul taux par vente, mais
   plusieurs taux nommés réutilisables. Donc AUCUN réglage sur les 2724
   articles — la taxe se choisit sur le document, pas sur la fiche produit.

   `boutiques.taux_tva` N'EST PAS SUPPRIMÉ : il reste la valeur par défaut.
   Une boutique qui ne crée aucune taxe continue exactement comme avant.

   ─────────────────────────────────────────────────────────────────────
   LA CONVENTION : LES PRIX SONT TTC, LA TAXE SE RETIRE

   Constaté le 22 déc. 2026 : l'application portait DEUX conventions
   opposées. La comptabilité, les statistiques et le rapport mensuel
   retiraient la taxe du prix (HT = TTC ÷ 1,18). L'écran Documents, lui,
   l'ajoutait par-dessus (TTC = HT + taxe).

   Conséquence : un article à 10 000 au comptoir se facturait 11 800 sur un
   bon. Le même article, deux prix, selon le papier.

   On retient la convention majoritaire, et la seule qui corresponde au
   commerce de détail : le prix affiché sur l'étagère est CE QUE LE CLIENT
   PAIE. La taxe est dedans, on l'en extrait pour la déclarer.

   Si un jour il faut l'inverse (prix catalogue HT, taxe ajoutée), c'est
   TAXE_DANS_LE_PRIX qu'on passe à false — pas vingt endroits à reprendre. */

export const TAXE_DANS_LE_PRIX = true;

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

  let ht, taxeF, ttc;
  if (taux <= 0) {
    ht = base; taxeF = 0; ttc = base;
  } else if (TAXE_DANS_LE_PRIX) {
    /* Le prix contient déjà la taxe : on l'en extrait. L'arrondi se fait
       sur le HT, et la taxe est la DIFFÉRENCE — ainsi HT + taxe fait
       toujours exactement le TTC, au franc près. Arrondir les deux
       séparément laisse un écart d'un franc qui saute aux yeux sur un
       document imprimé. */
    ttc = base;
    ht = Math.round(base / (1 + taux / 100));
    taxeF = ttc - ht;
  } else {
    ht = base;
    taxeF = Math.round(base * taux / 100);
    ttc = ht + taxeF;
  }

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
