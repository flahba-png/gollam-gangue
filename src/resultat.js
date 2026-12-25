/* ══════════════════════════════════════════════════════════════
   CE QUE J'AI GAGNÉ, ET OÙ EST PASSÉ L'ARGENT — 25 décembre 2026.

   Le patron : « est-ce qu'on a le rapport financier ? ». Il en avait déjà
   un — bénéfice, marge, journal SYSCOHADA — et il ne le trouvait pas,
   parce qu'il ne répond pas à la question qu'il se pose vraiment.

   LA QUESTION EST : « JE GAGNE, ALORS OÙ EST L'ARGENT ? »

   Le bénéfice et la caisse ne sont pas le même nombre, et rien dans
   l'application ne le disait. Trois raisons les écartent, et chacune est
   normale :

   · LE CRÉDIT. La marchandise est partie, le bénéfice est compté, et
     l'argent est chez le client. C'est l'écart le plus gros ici.
   · L'ACHAT DE MARCHANDISE. La caisse se vide, le bénéfice ne bouge pas :
     le stock est une valeur, pas une perte. Elle reviendra à la vente.
   · LES VERSEMENTS SUR DETTES ANCIENNES. L'argent entre aujourd'hui pour
     un bénéfice compté il y a trois mois.

   CE MODULE NE CALCULE QUE CE QU'IL PEUT PROUVER.

   L'argent sorti pour acheter de la marchandise n'y est PAS, et ce n'est
   pas un oubli : une réception de stock s'enregistre avec sa valeur de
   VENTE (operations.js), pas son coût, et elle n'est pas forcément payée
   le jour même — les dettes fournisseurs existent pour ça. Mettre ce
   chiffre-là reviendrait à inventer. On nomme le trou plutôt que de le
   combler avec une approximation : un rapport financier qui ment est pire
   qu'un rapport incomplet. */

import { estVersement } from "./compta";

const SIGNE_VENTE = { vente: 1, credit: 1, retour: -1, avoir: -1 };

/* Les bornes d'une période. On travaille en dates métier (date_iso), celle
   que le commerçant a saisie : une vente de samedi notée lundi appartient
   à samedi dans son esprit, et c'est son esprit qu'on rend. */
export const BORNES = {
  jour:       { label: "Aujourd'hui" },
  semaine:    { label: "7 derniers jours" },
  mois30:     { label: "30 derniers jours" },
  mois:       { label: "Ce mois" },
  moisDernier:{ label: "Le mois dernier" },
  annee:      { label: "Cette année" },
  tout:       { label: "Depuis le début" },
};

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/* Renvoie { debut, fin } en AAAA-MM-JJ, bornes incluses. `fin` vide = pas
   de borne haute. */
export const bornesDe = (cle, maintenant = Date.now()) => {
  const d = new Date(maintenant);
  const auj = iso(d);
  if (cle === "tout") return { debut: "", fin: "" };
  if (cle === "jour") return { debut: auj, fin: auj };
  if (cle === "semaine") { const a = new Date(d); a.setDate(a.getDate() - 6); return { debut: iso(a), fin: auj }; }
  if (cle === "mois30") { const a = new Date(d); a.setDate(a.getDate() - 29); return { debut: iso(a), fin: auj }; }
  if (cle === "mois") { const a = new Date(d.getFullYear(), d.getMonth(), 1); return { debut: iso(a), fin: auj }; }
  if (cle === "moisDernier") {
    const a = new Date(d.getFullYear(), d.getMonth() - 1, 1);
    const b = new Date(d.getFullYear(), d.getMonth(), 0);
    return { debut: iso(a), fin: iso(b) };
  }
  if (cle === "annee") return { debut: `${d.getFullYear()}-01-01`, fin: auj };
  return { debut: "", fin: "" };
};

export const dansPeriode = (h, { debut, fin }) => {
  /* PAS DE REPLI SUR created_at. Une ligne sans date métier n'a pas de
     place dans une période choisie : la compter d'office la ferait
     apparaître dans « le mois dernier » comme dans « ce mois », et les
     deux totaux ne s'additionneraient plus. On l'écarte, et `sansDate`
     le dit. */
  const d = h?.date_iso || "";
  if (!d) return false;
  if (debut && d < debut) return false;
  if (fin && d > fin) return false;
  return true;
};

/* Le résultat d'une période, en deux colonnes qui ne se confondent pas.

   `gagne` est le compte de résultat du commerçant : ce que la marchandise
   a rapporté, moins les frais. `encaisse` est la caisse : l'argent qui est
   réellement passé par ses mains. */
export const resultatPeriode = (historique = [], cle = "mois", maintenant = Date.now()) => {
  const bornes = bornesDe(cle, maintenant);
  let ca = 0, marge = 0, depenses = 0, encaisse = 0, sorti = 0;
  let creditAccorde = 0, versementsRecus = 0, ventes = 0, sansDate = 0;

  for (const h of historique || []) {
    if (!h?.date_iso) { sansDate += 1; continue; }
    if (!dansPeriode(h, bornes)) continue;

    const montant = parseInt(h.montant) || 0;
    const df = h.details_facture || {};

    if (h.type === "depense") { depenses += montant; sorti += montant; continue; }

    const signe = SIGNE_VENTE[h.type] || 0;
    if (signe === 0) continue;

    /* UN VERSEMENT SUR CRÉDIT N'EST PAS UNE VENTE. L'argent entre, mais
       la marchandise est partie il y a des semaines et son bénéfice est
       déjà compté. Le compter en CA le compterait deux fois. */
    if (h.type === "vente" && estVersement(h)) {
      encaisse += montant;
      versementsRecus += montant;
      continue;
    }

    marge += parseInt(h.benefice_etabli) || 0;

    if (h.type === "retour" || h.type === "avoir") {
      ca -= montant;
      encaisse -= montant;
      continue;
    }

    ventes += 1;
    if (df.type === "Vente à Crédit") {
      /* Le CA porte sur le TOTAL, pas sur l'avance : la vente a bien eu
         lieu en entier. Seul l'encaissement se limite à ce qui est
         rentré. */
      const total = df.total || montant;
      ca += total;
      encaisse += montant;
      creditAccorde += Math.max(0, total - montant);
    } else {
      ca += montant;
      encaisse += montant;
    }
  }

  const benefice = marge - depenses;
  const net = encaisse - sorti;
  return {
    cle, bornes, ventes, sansDate,
    ca, marge, depenses, benefice,
    encaisse, sorti, net,
    creditAccorde, versementsRecus,
    /* Ce qui sépare les deux colonnes. Positif : le bénéfice dépasse
       l'argent rentré — c'est le crédit, le plus souvent. */
    ecart: benefice - net,
    tauxMarge: ca > 0 ? Math.round((marge / ca) * 1000) / 10 : 0,
  };
};
