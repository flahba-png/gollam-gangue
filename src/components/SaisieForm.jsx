import { useState } from "react";
import ClientSelect from "./ClientSelect";
import { verdictPrix, messagePrix, estBloque, pertePanier } from "../prixPlancher";
import { C, fmt, MODES_PAIEMENT, styleCarte, R, todayISO, isoVersFr } from "../theme";
import { Icone } from "../icones";
import { t } from "../i18n";
import Scanner from "./Scanner";
import CatalogueArticles from "./CatalogueArticles";
import { TARIFS, labelPalier, aDesPaliers, palierAuto, prixDuPalier, tarifsEffectifs } from "../tarifs";
import { lignesEnRupture } from "../operations";

// Formulaire de saisie : panier multi-articles pour vente/crédit, simple pour stock/dépense
export default function SaisieForm({ produits, vignettes = {}, avecVoix, chargerVoix, onSubmit, onCorrigerStock = null, chargement, estEntrepot = false, fournisseurs = [], clientsConnus = [], promos = {}, tranches = [], beneficiairesConnus = [], journal = [], moi = "", voirPrixAchat = false }) {
  const [type, setType] = useState(estEntrepot ? "ajout" : "vente"); // vente | ajout | depense | credit

  /* LE GRAND ÉCRAN DE CHOIX D'ARTICLES.

     Le petit menu sous le champ reste en place pour l'écran Stock, où on
     choisit UN article pour le modifier. Ici, pour vendre, on ouvre le
     catalogue en plein écran : de grandes photos, et on en prend plusieurs
     de suite sans aller-retour. */
  const [catalogueOuvert, setCatalogueOuvert] = useState(false);


  // DATE DE L'OPÉRATION (date métier, pas l'instant de la saisie).
  // Par défaut aujourd'hui. On peut reculer pour rattraper un jour non saisi
  // (le samedi tapé le lundi doit compter pour le samedi, sinon la recette du
  // jour est fausse). Jamais dans le futur.
  const [dateOp, setDateOp] = useState(todayISO());
  const [dateOuverte, setDateOuverte] = useState(false);
  const [journalOuvert, setJournalOuvert] = useState(false);  // liste du jour dépliée
  const aujourdhui = todayISO();
  const dateAutre = dateOp !== aujourdhui;

  // Constructeur de ligne
  const [produitId, setProduitId] = useState("");
  const [nouveauNom, setNouveauNom] = useState("");
  const [quantite, setQuantite] = useState("1");
  const [prixUnit, setPrixUnit] = useState("");
  const [prixAchat, setPrixAchat] = useState("");
  const [fournisseurId, setFournisseurId] = useState("");

  // Panier (ventes/crédits)
  const [panier, setPanier] = useState([]);

  // Infos vente
  const [client, setClient] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [avance, setAvance] = useState("");
  const [description, setDescription] = useState("");
  const [beneficiaire, setBeneficiaire] = useState(""); // qui a pris / reçu l'argent (dépense)
  const [modePaiement, setModePaiement] = useState("especes");
  const [mixte, setMixte] = useState(false);          // paiement réparti sur plusieurs modes
  const [repart, setRepart] = useState({});           // mode -> montant (string)

  const [uniteSaisie, setUniteSaisie] = useState("piece"); // piece | carton (réception stock)
  const [scanOuvert, setScanOuvert] = useState(false);

  /* Le catalogue et le scanner sont posés par-dessus la vente : un geste de
     retour doit fermer celui qui est à l'image, pas quitter l'écran en
     emportant ce qui est en cours. Voir couches.js — c'est le défaut du
     19 déc. 2026 et sa réparation. Le catalogue et le scanner s'inscrivent
     depuis leurs propres fichiers, puisqu'ils sont ouverts depuis
     plusieurs écrans. */

  /* Réception de stock : le chemin « article nouveau », déplié à la
     demande. Voir le bloc correspondant dans le formulaire. */
  const [creerOuvert, setCreerOuvert] = useState(false);
  // Message sous le champ produit. Le ton est porté par l'état, plus par un
  // préfixe emoji dans le texte : la couleur ne dépend plus de la ponctuation.
  const [scanMsg, setScanMsg] = useState(null); // { texte, ton: ok|alerte|erreur }
  const msgOk = (texte) => setScanMsg({ texte, ton: "ok" });
  const msgAlerte = (texte) => setScanMsg({ texte, ton: "alerte" });
  const msgErr = (texte) => setScanMsg({ texte, ton: "erreur" });
  const TONS = { ok: C.green, alerte: C.yellow, erreur: C.red };
  const Message = () => scanMsg ? (
    <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11, marginTop: 4, color: TONS[scanMsg.ton] }}>
      <Icone nom={scanMsg.ton === "ok" ? "inventaire" : "alerte"} taille={13} />{scanMsg.texte}
    </div>
  ) : null;

  /* L'écran de rupture : la liste des manquants, et ce que le patron tape
     comme vrai stock. `null` = fermé. */
  const [ruptures, setRuptures] = useState(null);
  const [stocksVrais, setStocksVrais] = useState({});
  const [corrigeEnCours, setCorrigeEnCours] = useState(false);

  const estPanier = type === "vente" || type === "credit";
  const produitSel = produits.find(p => String(p.id) === String(produitId));

  const resetTout = () => {
    setProduitId(""); setNouveauNom(""); setQuantite("1"); setPrixUnit(""); setPrixAchat("");
    setPanier([]); setClient(""); setClientPhone(""); setAvance(""); setDescription(""); setBeneficiaire("");
    setModePaiement("especes"); setMixte(false); setRepart({}); setUniteSaisie("piece"); setFournisseurId("");
  };

  // Recalcule le prix unitaire d'une ligne selon son mode de tarif et sa quantité.
  // mode : "auto" (palier selon quantité) | "detail"/"demi_gros"/"gros" (forcé) | "manuel" (prix figé saisi à la main)
  const recalcLigne = (l) => {
    if (l.mode === "manuel") return l; // prix saisi à la main, on n'y touche pas
    const ref = { prix_vente: l.tarifs.detail, prix_demi_gros: l.tarifs.demiGros, prix_gros: l.tarifs.gros, seuil_demi_gros: l.tarifs.seuilDemiGros, seuil_gros: l.tarifs.seuilGros };
    const palier = l.mode === "auto" ? palierAuto(ref, l.qte) : l.mode;
    let pu = prixDuPalier(ref, palier);
    if (l.promo > 0) pu = Math.round(pu * (1 - l.promo / 100)); // promo appliquée par-dessus le palier
    return { ...l, palier, pu };
  };

  // Ajoute la ligne courante au panier
  const ajouterAuPanier = (prod, qte = 1) => {
    const brut = prod || produitSel;
    if (!brut) { msgAlerte("Choisis un produit."); return; }
    /* LES TRANCHES DE PRIX S'APPLIQUENT ICI, ET NULLE PART AILLEURS.

       La ligne du panier emporte une PHOTO des tarifs : une fois l'article
       dedans, changer la tranche ne doit plus bouger une vente en cours.
       On complète donc l'article juste avant la photo. Un prix saisi à la
       main sur la fiche gagne toujours — voir tarifs.js. */
    const p = tarifsEffectifs(brut, tranches);
    const q = parseInt(qte) || 1;
    const pct = promos[(p.nom || "").trim().toLowerCase()] || 0;
    setPanier(prev => {
      // Fusionne si déjà présent (et recalcule le palier sur la nouvelle quantité)
      const i = prev.findIndex(l => l.produitId === p.id);
      if (i >= 0) {
        const copie = [...prev];
        copie[i] = recalcLigne({ ...copie[i], qte: copie[i].qte + q });
        return copie;
      }
      const ligne = {
        produitId: p.id, nom: p.nom, qte: q, promo: pct, stock: p.stock || 0,
        mode: "auto", palier: "detail", pu: 0,
        aPaliers: aDesPaliers(p),
        tarifs: { detail: p.prix_vente || 0, demiGros: p.prix_demi_gros || 0, gros: p.prix_gros || 0, seuilDemiGros: p.seuil_demi_gros || 0, seuilGros: p.seuil_gros || 0 },
      };
      return [...prev, recalcLigne(ligne)];
    });
    setProduitId(""); setQuantite("1"); setPrixUnit("");
  };

  const retirerLigne = (id) => setPanier(prev => prev.filter(l => l.produitId !== id));
  /* ON POUVAIT PAS EFFACER LE 1.

     L'ancien code faisait `parseInt(q) || 1` à chaque frappe : effacer le
     chiffre laissait le champ vide une fraction de seconde, puis le 1
     revenait tout seul. Pour mettre 3, le commerçant devait se battre avec
     son propre champ — signalé par le patron le 18 déc. 2026 : « c'est
     comme si le 1 vient automatiquement ».

     On garde donc le texte EN COURS DE FRAPPE à part du panier. Le champ
     peut rester vide le temps qu'on tape ; le panier, lui, ne reçoit qu'un
     nombre valide, et la remise à 1 n'a lieu qu'en QUITTANT le champ. Le
     reste de l'écran ne voit jamais de quantité absurde. */
  const [qteEnCours, setQteEnCours] = useState({});

  const majQte = (id, q) => {
    setQteEnCours(prev => ({ ...prev, [id]: q }));
    const n = parseInt(q, 10);
    if (Number.isFinite(n) && n >= 1) {
      setPanier(prev => prev.map(l => l.produitId === id ? recalcLigne({ ...l, qte: n }) : l));
    }
  };

  /* En quittant le champ, on range le brouillon et l'affichage retrouve la
     DERNIÈRE QUANTITÉ VALIDE — pas 1. Quelqu'un qui efface puis renonce
     récupère ce qu'il avait, au lieu de voir son 3 redevenir 1 en silence.
     Le repli sur 1 ne sert que si le panier tenait déjà une valeur absurde. */
  const finQte = (id) => {
    setQteEnCours(prev => { const c = { ...prev }; delete c[id]; return c; });
    setPanier(prev => prev.map(l =>
      l.produitId === id ? recalcLigne({ ...l, qte: Math.max(1, parseInt(l.qte, 10) || 1) }) : l));
  };
  // Le prix souffrait du même défaut : effacer le dernier chiffre remettait
  // 0 aussitôt, donc impossible de retaper un montant proprement.
  const [puEnCours, setPuEnCours] = useState({});

  const majPu = (id, v) => {
    setPuEnCours(prev => ({ ...prev, [id]: v }));
    const n = parseInt(v, 10);
    if (Number.isFinite(n) && n >= 0) {
      setPanier(prev => prev.map(l => l.produitId === id ? { ...l, pu: n, mode: "manuel" } : l));
    }
  };

  const finPu = (id) => {
    setPuEnCours(prev => { const c = { ...prev }; delete c[id]; return c; });
    setPanier(prev => prev.map(l =>
      l.produitId === id ? { ...l, pu: Math.max(0, parseInt(l.pu, 10) || 0) } : l));
  };
  /* LE PRIX PLANCHER — 22 déc. 2026.

     Vendre au coût ou en dessous passait sans un mot. Un zéro oublié et
     l'article part en perte ; la vente paraît normale dans la caisse du
     soir, et c'est le bénéfice du mois qui fond sans qu'on sache
     pourquoi. Voir prixPlancher.js pour le détail des choix. */
  const produitDe = (id) => produits.find(p => String(p.id) === String(id));

  const alertePrix = (l) => {
    const p = produitDe(l?.produitId);
    if (!p) return null;
    return messagePrix(verdictPrix(l.pu, p), voirPrixAchat);
  };

  /* PERSONNE NE VEND AU COÛT OU EN DESSOUS — décision du patron, le
     23 déc. 2026 : « on doit vendre pour pouvoir gagner dessus ». Voir
     prixPlancher.js pour ce qui lui a été dit avant qu'il tranche. */
  const lignesBloquees = panier.filter(l => {
    const p = produitDe(l?.produitId);
    return p && estBloque(verdictPrix(l.pu, p));
  });

  const perte = pertePanier(panier, produits);

  const setModeLigne = (id, mode) => setPanier(prev => prev.map(l => l.produitId === id ? recalcLigne({ ...l, mode }) : l));

  const totalPanier = panier.reduce((s, l) => s + l.qte * l.pu, 0);
  const totalNet = totalPanier;

  // Paiement mixte : montant à encaisser maintenant + somme répartie
  /* L'écran doit montrer CE QUI SERA ENREGISTRÉ. operations.js borne déjà
     l'avance entre 0 et le total ; sans la même borne ici, un « - » tapé par
     erreur affichait « Reste : 50 000 » pour une vente de 45 000, et la base
     recevait 45 000. L'écran mentait, puis la correction se faisait en
     silence. La borne vit toujours dans operations.js — ici elle ne fait que
     dire la vérité au commerçant avant qu'il valide. */
  const avanceValide = Math.min(Math.max(0, parseInt(avance) || 0), totalNet);
  const cibleEncaisse = type === "credit" ? avanceValide : totalNet;
  const sommeRepart = MODES_PAIEMENT.reduce((s, m) => s + (parseInt(repart[m.id]) || 0), 0);

  // Scan : ajoute au panier (vente/crédit) ou sélectionne (stock)
  const onScan = (code) => {
    setScanOuvert(false);
    const p = produits.find(x => x.code_barre && x.code_barre === code);
    if (!p) { msgErr(`Code ${code} non reconnu. Associe-le dans l'onglet Stock.`); setTimeout(() => setScanMsg(null), 4000); return; }
    if (estPanier) { ajouterAuPanier(p, 1); msgOk(`${p.nom} ajouté au panier`); }
    else { setProduitId(String(p.id)); msgOk(`${p.nom} sélectionné`); }
    setTimeout(() => setScanMsg(null), 3000);
  };

  /* ON NE VIDE LA SAISIE QUE SI ELLE EST PARTIE — 25 décembre 2026.

     `resetTout()` suivait `onSubmit(...)` sans l'attendre. Toute opération
     refusée — article en rupture, plafond de crédit dépassé, mémoire du
     téléphone pleine — laissait donc le vendeur devant un formulaire vide
     et un bandeau rouge, avec tout à retaper.

     `onSubmit` renvoie maintenant { ok }. On l'attend, et la saisie ne
     disparaît que sur un vrai départ.

     POURQUOI `r?.ok !== false` ET NON `r?.ok` : ce composant est aussi
     monté dans des écrans et des tests dont le `onSubmit` ne renvoie rien.
     Avec `r?.ok`, leur panier ne se viderait plus jamais et le vendeur
     enregistrerait deux fois. Ici, seul un refus annoncé retient la
     saisie ; le silence vaut départ, comme avant. */
  /* Ce que l'écran de rupture annonce sur son bouton : le patron doit
     lire ce qu'il accepte avant de le toucher, pas après. */
  const totalDemande = (ruptures || []).reduce((s2, m) => s2 + m.demande, 0);
  const totalDisponible = (ruptures || []).reduce((s2, m) => s2 + Math.max(0, m.dispo), 0);

  /* Le bouton de correction ne s'allume que si un chiffre a été tapé, et
     qu'il change vraiment quelque chose. Un bouton vert qui ne fait rien
     use la confiance plus vite qu'un bouton gris. */
  const auMoinsUnVraiStock = (ruptures || []).some(m => {
    const v = stocksVrais[m.nom];
    return v !== undefined && v !== "" && (parseInt(v) || 0) !== m.dispo;
  });

  /* « JE N'AI QUE ÇA » : le panier descend à ce qu'il reste.

     Les articles à zéro SORTENT du panier au lieu d'y rester à 0 : une
     ligne à zéro passerait le contrôle sans rien vendre, et le ticket
     porterait le nom d'un article que le client n'a pas eu. */
  const vendreLeDisponible = () => {
    const dispoDe = new Map((ruptures || []).map(m => [m.nom, Math.max(0, m.dispo)]));
    const reste = panier
      .map(l => dispoDe.has(l.nom) ? recalcLigne({ ...l, qte: Math.min(l.qte, dispoDe.get(l.nom)) }) : l)
      .filter(l => l.qte > 0);
    setRuptures(null);
    if (reste.length === 0) {
      setPanier([]);
      msgAlerte("Il ne reste rien de ce panier en stock. Corrige le stock, ou choisis d'autres articles.");
      return;
    }
    setPanier(reste);
    /* On N'ENVOIE PAS tout de suite : le patron doit voir son panier
       corrigé et le total qui a changé avant de valider. Une vente dont
       le montant bouge sans qu'on l'ait vu, c'est une vente qu'on
       conteste au comptoir. */
    msgOk(`Panier ramené à ce qui est en stock. Vérifie le total, puis enregistre.`);
  };

  /* « C'EST FAUX, VOICI CE QUE J'AI » : le stock prend le vrai chiffre,
     puis la vente part — sans repasser par le contrôle, qui lirait encore
     les anciens chiffres tant que le rechargement n'est pas revenu. */
  const corrigerPuisVendre = async () => {
    if (!onCorrigerStock) return;
    const corrections = (ruptures || []).map(m => {
      const v = stocksVrais[m.nom];
      if (v === undefined || v === "") return null;
      const produit = produits.find(p2 => memeNom(p2.nom, m.nom));
      if (!produit) return null;
      return { produit, compte: Math.max(0, parseInt(v) || 0), motif: "corrigé pendant une vente" };
    }).filter(Boolean);

    if (corrections.length === 0) return;
    setCorrigeEnCours(true);
    const r = await onCorrigerStock(corrections);
    setCorrigeEnCours(false);
    setRuptures(null);
    /* Si la correction a raté, on NE VEND PAS : la vente buterait sur le
       même stock, et le patron aurait vu deux refus pour un seul geste.
       Le panier reste, il décide. */
    if (r && r.ok === false) return;
    await submit(null, { sansVerifStock: true });
  };

  /* Deux lignes peuvent porter le même article sous un nom tapé
     différemment. `lignesEnRupture` rapproche déjà les deux ; ici il faut
     la même indulgence pour retrouver le produit à corriger. */
  const memeNom = (a2, b2) => String(a2 || "").trim().toLowerCase() === String(b2 || "").trim().toLowerCase();

  const submit = async (e, { sansVerifStock = false } = {}) => {
    e?.preventDefault?.();

    if (type === "depense") {
      if (!description.trim() || !prixUnit) return;
      const rDep = await onSubmit({ dateOp, action: "depense", nom: description.trim(), montantDepense: parseInt(prixUnit) || 0, quantite: 1, prixAchat: 0, prixVente: 0, isCredit: false, client: "", avance: 0, modePaiement, clientPhone: "", beneficiaire: beneficiaire.trim() });
      if (rDep?.ok !== false) resetTout();
      return;
    }

    if (type === "ajout") {
      const nom = produitSel ? produitSel.nom : nouveauNom.trim();
      if (!nom) return;
      // Conversion carton → pièces si réception en cartons
      const facteur = (uniteSaisie === "carton" && produitSel?.unites_par_carton > 1) ? produitSel.unites_par_carton : 1;
      /* BORNÉE À 1. `min="1"` sur le champ n'est qu'une indication du
         navigateur : la valeur saisie arrive quand même dans l'état, et
         parseInt("-5") vaut -5, qui est vrai — le repli « || 1 » ne
         rattrapait donc rien.

         Une entrée de stock négative BAISSAIT le stock, sous une ligne
         verte « 🟢 Reçu +-5x » au journal. C'est exactement ce que le
         journal et la surveillance sont censés attraper, et ça passait
         dessous : un vendeur pouvait couvrir un manquant en déclarant
         une réception. */
      const qteBase = Math.max(1, parseInt(quantite) || 1) * facteur;
      const rAjout = await onSubmit({ dateOp, action: "ajout", nom, quantite: qteBase, prixAchat: parseInt(prixAchat) || 0, prixVente: parseInt(prixUnit) || 0, montantDepense: 0, isCredit: false, client: "", avance: 0, modePaiement: "especes", clientPhone: "", fournisseurId: fournisseurId || null });
      if (rAjout?.ok !== false) resetTout();
      return;
    }

    // vente / crédit : panier
    if (panier.length === 0) { msgAlerte("Ajoute au moins un article au panier."); return; }
    if (totalPanier <= 0) { msgAlerte("Le total est de 0 F — vérifie les prix."); return; }

    /* LE VENDEUR EST ARRÊTÉ ICI, pas seulement prévenu. Ce n'est pas à
       lui de décider de vendre à perte : il ne voit pas les coûts et n'a
       aucun moyen de juger. Le patron, lui, a vu la perte exacte sur
       chaque ligne et passe. */
    if (lignesBloquees.length > 0) {
      const un = lignesBloquees.length === 1;
      msgAlerte(voirPrixAchat
        ? (un
            ? `« ${lignesBloquees[0].nom} » est au coût ou en dessous. Remonte le prix.`
            : `${lignesBloquees.length} articles sont au coût ou en dessous. Remonte les prix.`)
        : (un
            ? `« ${lignesBloquees[0].nom} » : prix trop bas. Demande au patron.`
            : `${lignesBloquees.length} articles sont à un prix trop bas. Demande au patron.`));
      return;
    }

    /* ══════════════════════════════════════════════════════════════
       LA RUPTURE SE DIT AVANT D'ENVOYER — 25 décembre 2026.

       Le serveur refuse déjà une vente qui dépasse le stock, et il doit
       continuer à le faire : lui seul voit ce qu'une autre caisse a vendu
       pendant que ce panier se remplissait. Mais son refus arrive sous
       forme de phrase, trop tard pour proposer quoi que ce soit.

       On regarde donc ici, avec les chiffres que l'écran a déjà, pour
       pouvoir offrir les deux sorties que le patron a demandées : vendre
       ce qu'il reste, ou dire ce qu'il y a vraiment. Ce n'est pas le
       garde-fou — c'est la conversation avant le garde-fou.

       `lignesEnRupture` EST LA MÊME FONCTION QUE POUR LES DOCUMENTS :
       elle cumule les lignes d'un même article (3 + 3 ne passent pas sur
       un stock de 4) et ignore les lignes libres comme « transport ». */
    if (!sansVerifStock) {
      const manquants = lignesEnRupture(
        panier.map(l => ({ produitId: l.produitId, nom: l.nom, qte: l.qte })), produits);
      if (manquants.length > 0) {
        setStocksVrais({});
        setRuptures(manquants);
        return;
      }
    }

    // Paiement mixte : la répartition doit égaler le montant à encaisser
    let paiements = null;
    if (mixte) {
      if (cibleEncaisse <= 0) { msgAlerte("Rien à encaisser pour un paiement mixte."); return; }
      if (sommeRepart !== cibleEncaisse) { msgAlerte(`La répartition (${fmt(sommeRepart)}) doit égaler ${fmt(cibleEncaisse)}.`); return; }
      paiements = {};
      MODES_PAIEMENT.forEach(m => { const v = parseInt(repart[m.id]) || 0; if (v > 0) paiements[m.id] = v; });
    }

    const rVente = await onSubmit({
      dateOp,
      action: "vente",
      /* L'IDENTIFIANT DE L'ARTICLE EST GARDÉ, PAS SEULEMENT SON NOM.

         Jusqu'au 22 déc. 2026 la ligne ne gardait que le nom. Un article
         renommé coupait donc son propre passé en deux, et l'historique par
         produit ne pouvait rien rapprocher de sûr.

         Le nom RESTE, et il doit rester : les ventes déjà enregistrées
         n'ont que lui, et c'est aussi ce qui s'imprime sur le bon. Un
         article supprimé du catalogue garde ainsi un nom lisible sur ses
         anciens tickets, au lieu d'un identifiant mort. */
      lignes: panier.map(l => ({ produitId: l.produitId, nom: l.nom, quantite: l.qte, prixVente: l.pu })),
      remise: 0,
      isCredit: type === "credit",
      client: client.trim() || (type === "credit" ? "Client Inconnu" : ""),
      clientPhone: clientPhone.trim(),
      avance: avanceValide,
      modePaiement,
      paiements,
    });
    if (rVente?.ok !== false) resetTout();
  };

  const types = estEntrepot
    ? [{ id: "ajout", label: t("reception_stock"), icone: "entrees", color: C.blue }]
    : [
        { id: "vente", label: t("vente"), icone: "panier", color: C.green },
        { id: "ajout", label: t("stock"), icone: "entrees", color: C.blue },
        { id: "credit", label: t("credit"), icone: "credits", color: C.yellow },
        { id: "depense", label: t("depense"), icone: "argent", color: C.red },
      ];

  return (
    <form onSubmit={submit} style={{ ...styleCarte(), padding: 14 }}>
      {scanOuvert && <Scanner onScan={onScan} onClose={() => setScanOuvert(false)} />}

      {/* LE CATALOGUE EN PLEIN ÉCRAN. Il ne sait qu'une chose : désigner un
          article. C'est le panier, ici, qui garde la quantité, le prix, la
          remise et le mode de paiement — et lui seul sait enregistrer. */}
      {catalogueOuvert && (
        <CatalogueArticles
          produits={produits} vignettes={vignettes}
          avecVoix={avecVoix} chargerVoix={chargerVoix}
          /* DEUX USAGES, DEUX COMPORTEMENTS.

             En vente on prend PLUSIEURS articles de suite, et le catalogue
             reste ouvert : c'est tout l'intérêt. En réception de stock on
             enregistre UN article avec son prix d'achat et sa quantité, donc
             le catalogue se referme dès qu'il est pris. Le panier n'existe
             pas dans ce cas : lui envoyer un article le ferait apparaître
             dans une vente. */
          panier={estPanier ? panier : []}
          onAjouter={p => {
            if (estPanier) {
              /* Le badge vert sur la carte confirme pendant qu'on choisit ;
                 le message, lui, reste lisible APRÈS la fermeture du
                 catalogue. On garde les deux : l'un ne remplace pas
                 l'autre. */
              ajouterAuPanier(p, 1);
              msgOk(`${p.nom} ajouté`);
              /* 3 secondes, comme la confirmation du scanner juste au-dessus.
                 C'était 1,5 s ici : le même message, deux durées, et la plus
                 courte des deux pour celui qui lit lentement — or c'est
                 exactement le commerçant pour qui cet écran existe. Une
                 confirmation qu'on n'a pas le temps de lire ne confirme
                 rien. Trouvé le 19 déc. 2026 en vérifiant toute l'app. */
              setTimeout(() => setScanMsg(null), 3000);
              return;
            }
            setProduitId(String(p.id));
            setNouveauNom(""); setCreerOuvert(false);
            /* On reprend les prix de la fiche : à la réception, le prix
               d'achat et le prix de vente sont presque toujours les mêmes
               que la dernière fois. Modifiables juste en dessous. */
            setPrixAchat(String(p.prix_achat || ""));
            setPrixUnit(String(p.prix_vente || ""));
            setCatalogueOuvert(false);
          }}
          onFermer={() => setCatalogueOuvert(false)}
        />
      )}

      {/* TYPE */}
      <div style={{ display: "grid", gridTemplateColumns: estEntrepot ? "1fr" : "1fr 1fr 1fr 1fr", gap: 6, marginBottom: 14 }}>
        {types.map(ty => (
          <button key={ty.id} type="button" onClick={() => { setType(ty.id); resetTout(); }}
            style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3, padding: "9px 4px", borderRadius: R.bouton, fontSize: 11, fontWeight: 600, cursor: "pointer",
              border: "none",
              background: type === ty.id ? ty.color + "1F" : C.surface2,
              color: type === ty.id ? ty.color : C.muted }}>
            <Icone nom={ty.icone} taille={16} />
            {ty.label}
          </button>
        ))}
      </div>

      {/* DATE DE L'OPÉRATION — repliée par défaut.
          Le cas courant (vendre aujourd'hui) ne doit coûter aucun geste et ne
          pas repousser le champ produit vers le bas : une seule ligne discrète.
          Dès que la date n'est pas celle du jour, le bloc s'ouvre et crie, car
          la date n'est PAS remise à zéro après un enregistrement (on saisit un
          jour de rattrapage d'affilée). */}
      <div style={{ marginBottom: dateAutre ? 12 : 10 }}>
        {!dateAutre && !dateOuverte ? (
          <button type="button" data-puce onClick={() => setDateOuverte(true)}
            style={{ display: "flex", alignItems: "center", gap: 5, marginLeft: "auto", background: "transparent", border: "none", padding: "12px 4px", minHeight: 44, color: C.muted, fontSize: 11, cursor: "pointer" }}>
            <Icone nom="heure" taille={13} />Aujourd'hui<span style={{ color: C.blue, fontWeight: 600 }}>· changer</span>
          </button>
        ) : (
          <>
            <label style={labelStyle} htmlFor="date-operation">DATE DE L'OPÉRATION</label>
            <input
              id="date-operation" type="date" value={dateOp} max={aujourdhui} autoFocus
              onChange={e => setDateOp(e.target.value || aujourdhui)}
              style={{ ...inputStyle, ...(dateAutre ? { border: `1px solid ${C.yellow}`, color: C.yellow, fontWeight: 600 } : {}) }}
            />
            {dateAutre ? (
              <div style={{ display: "flex", alignItems: "flex-start", gap: 6, marginTop: 6, padding: "8px 10px", borderRadius: R.champ, background: C.yellow + "1F", color: C.yellow, fontSize: 11, fontWeight: 600 }}>
                <Icone nom="alerte" taille={14} />
                <span style={{ flex: 1 }}>
                  Tu saisis pour le {isoVersFr(dateOp)}, pas pour aujourd'hui. Cette opération ne comptera pas dans la recette du jour.
                </span>
                <button type="button" data-puce onClick={() => { setDateOp(aujourdhui); setDateOuverte(false); }}
                  style={{ background: "transparent", border: `1px solid ${C.yellow}66`, borderRadius: 999, color: C.yellow, fontSize: 11, fontWeight: 700, padding: "2px 8px", cursor: "pointer", flexShrink: 0 }}>
                  Aujourd'hui
                </button>
              </div>
            ) : (
              <div style={{ fontSize: 11, color: C.muted, marginTop: 4 }}>Recule la date pour rattraper un jour qui n'a pas été saisi.</div>
            )}
          </>
        )}
      </div>

      {type === "depense" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div>
            <label style={labelStyle}>DESCRIPTION</label>
            <input value={description} onChange={e => setDescription(e.target.value)} placeholder="Ex: Carburant, loyer..." style={inputStyle} />
          </div>
          <div>
            <label style={labelStyle}>MONTANT (F)</label>
            <input type="number" inputMode="numeric" value={prixUnit} onChange={e => setPrixUnit(e.target.value)} placeholder="0" style={inputStyle} />
          </div>
          <div>
            <label style={labelStyle}>QUI A PRIS L'ARGENT ? (facultatif)</label>
            <input value={beneficiaire} onChange={e => setBeneficiaire(e.target.value)} list="beneficiaires-connus"
              placeholder="Ex: Moussa, le chauffeur, moi-même..." style={inputStyle} />
            <datalist id="beneficiaires-connus">{beneficiairesConnus.map((b, i) => <option key={i} value={b} />)}</datalist>
            <div style={{ fontSize: 11, color: C.muted, marginTop: 4 }}>Laisse vide si c'est toi. Sinon note le nom : chaque sortie d'argent reste tracée.</div>
          </div>
        </div>
      ) : type === "ajout" ? (
        <>
          <div style={{ marginBottom: 10 }}>
            <label style={labelStyle}>PRODUIT (existant ou nouveau)</label>
            <div style={{ display: "flex", gap: 6 }}>
              <div style={{ flex: 1 }}>
                {/* RÉCEPTION DE STOCK : LE MÊME GRAND ÉCRAN QUE LA VENTE.

                    Demandé par le patron le 19 déc. 2026. C'est le moment où
                    le commerçant a les cartons dans les mains et pas de
                    clavier : il doit reconnaître son article à la photo. */}
                <button type="button" onClick={() => setCatalogueOuvert(true)}
                  style={{ width: "100%", display: "flex", alignItems: "center", gap: 9,
                    background: C.surface, border: `1px solid ${produitSel ? C.green + "88" : C.border}`,
                    borderRadius: 9, padding: "9px 11px", cursor: "pointer", textAlign: "left" }}>
                  {produitSel && vignettes[produitSel.id]
                    ? <img src={vignettes[produitSel.id]} alt="" style={{ width: 34, height: 34, borderRadius: 7, objectFit: "cover", flexShrink: 0 }} />
                    : <span style={{ color: C.muted, display: "inline-flex", flexShrink: 0 }}><Icone nom="recherche" taille={16} /></span>}
                  <span style={{ flex: 1, minWidth: 0, fontSize: 14, color: produitSel ? C.text : C.muted,
                    overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {produitSel ? produitSel.nom : "Quel article as-tu reçu ?"}
                  </span>
                  {produitSel && <span style={{ color: C.muted, fontSize: 11, flexShrink: 0 }}>changer</span>}
                </button>
              </div>
              <button type="button" onClick={() => setScanOuvert(true)} title="Scanner" style={scanBtn}><Icone nom="photo" taille={16} /></button>
            </div>
            {!produitId && nouveauNom && (
              <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11, color: C.green, marginTop: 4 }}><Icone nom="saisie" taille={13} />Nouveau produit : « {nouveauNom} »</div>
            )}
            <Message />
          </div>
          {/* L'ARTICLE QUI N'EXISTE PAS ENCORE.

              L'ancien menu proposait de créer un article en tapant son nom.
              En le remplaçant par le catalogue, ce chemin aurait disparu —
              et un commerçant qui reçoit une marchandise nouvelle n'aurait
              plus pu l'enregistrer du tout. Il est donc rétabli, déplié à la
              demande pour ne pas encombrer le choix courant. */}
          {creerOuvert || nouveauNom ? (
            <div style={{ marginBottom: 10 }}>
              <input value={nouveauNom} autoFocus
                onChange={e => { setNouveauNom(e.target.value); if (e.target.value) setProduitId(""); }}
                placeholder="Nom du nouvel article"
                aria-label="Nom du nouvel article" style={inputStyle} />
              <button type="button" onClick={() => { setNouveauNom(""); setCreerOuvert(false); }}
                style={{ background: "none", border: "none", color: C.muted, fontSize: 11,
                  padding: "5px 0 0", cursor: "pointer", textDecoration: "underline" }}>
                Finalement, choisir un article existant
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => setCreerOuvert(true)}
              style={{ background: "none", border: "none", color: C.muted, fontSize: 12,
                padding: "0 0 10px", cursor: "pointer", textDecoration: "underline" }}>
              L'article n'existe pas encore
            </button>
          )}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginBottom: 10 }}>
            <div><label style={labelStyle}>{t("quantite").toUpperCase()}</label><input type="number" inputMode="numeric" min="1" value={quantite} onChange={e => setQuantite(e.target.value)} style={inputStyle} /></div>
            <div><label style={labelStyle}>{t("prix_achat").toUpperCase()}</label><input type="number" inputMode="numeric" value={prixAchat} onChange={e => setPrixAchat(e.target.value)} placeholder="0" style={inputStyle} /></div>
            <div><label style={labelStyle}>{t("prix_vente").toUpperCase()}</label><input type="number" inputMode="numeric" value={prixUnit} onChange={e => setPrixUnit(e.target.value)} placeholder="0" style={inputStyle} /></div>
          </div>
          {/* Source de l'achat (fournisseur) */}
          <div style={{ marginBottom: 10 }}>
            <label style={labelStyle}><Icone nom="fournisseurs" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />FOURNISSEUR (source de l'achat)</label>
            <select value={fournisseurId} onChange={e => setFournisseurId(e.target.value)} style={inputStyle}>
              <option value="">— Aucun / inconnu —</option>
              {fournisseurs.map(f => <option key={f.id} value={f.id}>{f.nom}</option>)}
            </select>
          </div>
          {/* Carton ↔ pièce (produit existant avec conditionnement) */}
          {produitSel?.unites_par_carton > 1 && (
            <div style={{ marginBottom: 10 }}>
              <label style={labelStyle}>UNITÉ DE RÉCEPTION</label>
              <div style={{ display: "flex", gap: 6 }}>
                {[{ id: "piece", label: "Pièce" }, { id: "carton", label: `Carton (×${produitSel.unites_par_carton})` }].map(u => (
                  <button key={u.id} type="button" onClick={() => setUniteSaisie(u.id)}
                    style={{ flex: 1, padding: "8px 0", borderRadius: 8, fontSize: 12, fontWeight: "bold", cursor: "pointer",
                      border: `1px solid ${uniteSaisie === u.id ? C.blue : C.border}`,
                      background: uniteSaisie === u.id ? C.blue + "22" : "transparent",
                      color: uniteSaisie === u.id ? C.blue : C.muted }}>
                    {u.label}
                  </button>
                ))}
              </div>
              {uniteSaisie === "carton" && (
                <div style={{ fontSize: 11, color: C.muted, marginTop: 4, textAlign: "right" }}>
                  = {(parseInt(quantite) || 0) * produitSel.unites_par_carton} pièces ajoutées
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        <>
          {/* CONSTRUCTEUR DE LIGNE */}
          <div style={{ marginBottom: 10 }}>
            <label style={labelStyle}>AJOUTER UN ARTICLE</label>
            <div style={{ display: "flex", gap: 6 }}>
              <button type="button" onClick={() => setCatalogueOuvert(true)}
                style={{
                  flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 8,
                  background: C.surface, border: `1px solid ${C.border}`, borderRadius: 9,
                  padding: "11px 12px", color: C.muted, fontSize: 14, cursor: "pointer",
                  textAlign: "left",
                }}>
                <Icone nom="recherche" taille={16} />
                <span style={{ flex: 1, minWidth: 0 }}>Choisir un article…</span>
              </button>
              <button type="button" onClick={() => setScanOuvert(true)} title="Scanner" style={scanBtn}><Icone nom="photo" taille={16} /></button>
            </div>
            <div style={{ fontSize: 11, color: C.muted, marginTop: 4 }}>Les articles choisis arrivent dans le panier ; la quantité se règle ci-dessous.</div>
            <Message />
          </div>

          {/* PANIER */}
          <div style={{ background: C.surface2, borderRadius: 8, border: `1px solid ${C.border}`, padding: 10, marginBottom: 12 }}>
            <div style={{ fontSize: 11, color: C.muted, fontWeight: "bold", marginBottom: 8 }}><Icone nom="panier" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />PANIER ({panier.length})</div>
            {panier.length === 0 && <div style={{ color: C.muted, fontSize: 12, fontStyle: "italic" }}>Aucun article. Ajoute des produits ci-dessus.</div>}
            {panier.length > 0 && (
              <div style={{ fontSize: 11, color: C.muted, fontWeight: "bold", padding: "0 0 4px", letterSpacing: 0.3 }}>
                ARTICLE · PRIX · QUANTITÉ
              </div>
            )}
            {panier.map(l => (
              <div key={l.produitId} style={{ padding: "6px 0", borderBottom: `1px solid ${C.border}` }}>
                {/* LA PHOTO RESTE JUSQU'À L'ENREGISTREMENT. Le commerçant
                    vient de choisir son article par l'image ; sans elle ici,
                    il ne peut plus vérifier ce qu'il vend sans lire. */}
                <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
                  {vignettes[l.produitId]
                    ? <img src={vignettes[l.produitId]} alt="" style={{ width: 38, height: 38, borderRadius: 7, objectFit: "cover", flexShrink: 0 }} />
                    : <div style={{ width: 38, height: 38, borderRadius: 7, background: C.surface, flexShrink: 0 }} />}
                  <div style={{ flex: 1, minWidth: 0, color: C.text, fontSize: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {l.nom}
                    {l.promo > 0 && <span style={{ marginLeft: 6, fontSize: 11, fontWeight: "bold", color: C.red, background: C.red + "18", borderRadius: 8, padding: "1px 6px" }}><Icone nom="promotions" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />−{l.promo}%</span>}
                  </div>
                  {/* LE RETRAIT S'ÉLOIGNE DU CHIFFRE. Collé à la quantité, un
                      doigt qui glisse effaçait l'article au lieu de le compter. */}
                  <button type="button" onClick={() => retirerLigne(l.produitId)} aria-label="Retirer du panier"
                    style={{ background: "none", border: "none", color: C.muted, padding: "6px 2px 6px 14px",
                             fontSize: 13, cursor: "pointer", flexShrink: 0 }}><Icone nom="fermer" taille={16} /></button>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8, paddingLeft: 47 }}>
                  <input type="number" min="0" inputMode="numeric" title="Prix unitaire (modifiable)"
                    value={puEnCours[l.produitId] ?? l.pu}
                    onFocus={e => e.target.select()}
                    onChange={e => majPu(l.produitId, e.target.value)}
                    onBlur={() => finPu(l.produitId)}
                    style={{ width: 76, padding: "7px 6px", background: C.surface, border: `1px solid ${C.border}`, borderRadius: 7, color: C.text, fontSize: 12, textAlign: "right" }} />
                  {/* LE CHIFFRE EST SÉLECTIONNÉ DÈS QU'ON TOUCHE LE CHAMP :
                      taper 3 remplace le 1, sans avoir à l'effacer d'abord. */}
                  <input type="number" min="1" inputMode="numeric" title="Quantité"
                    value={qteEnCours[l.produitId] ?? l.qte}
                    onFocus={e => e.target.select()}
                    onChange={e => majQte(l.produitId, e.target.value)}
                    onBlur={() => finQte(l.produitId)}
                    style={{ width: 62, padding: "7px 6px", background: C.surface, border: `1px solid ${C.green}66`, borderRadius: 7, color: C.text, fontSize: 15, fontWeight: "bold", textAlign: "center" }} />
                  <span style={{ flex: 1, textAlign: "right", fontSize: 13, fontWeight: "bold",
                    color: alertePrix(l) ? C.red : C.green }}>
                    {fmt(l.pu * l.qte)}
                  </span>
                </div>
                {/* L'ALERTE DE PRIX, SOUS LA LIGNE QU'ELLE CONCERNE.

                    Elle doit être là où le doigt vient de taper. Un
                    message en bas de l'écran arriverait après que le
                    vendeur est passé à l'article suivant. */}
                {alertePrix(l) && (
                  <div style={{ marginTop: 5, padding: "6px 8px", borderRadius: 6,
                    background: C.red + "18", color: C.red, fontSize: 11, fontWeight: 600 }}>
                    <Icone nom="alerte" taille={12} style={{ verticalAlign: -2, marginRight: 5 }} />
                    {alertePrix(l)}
                  </div>
                )}
                {/* Sélecteur de tarif (uniquement si le produit a des prix de gros) */}
                {l.aPaliers && (
                  <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 6 }}>
                    <span style={{ fontSize: 11, color: C.muted, fontWeight: "bold", letterSpacing: 0.3 }}>TARIF</span>
                    <select value={l.mode} onChange={e => setModeLigne(l.produitId, e.target.value)}
                      style={{ padding: "4px 6px", background: C.surface, border: `1px solid ${C.border}`, borderRadius: 6, color: C.text, fontSize: 11 }}>
                      <option value="auto">Auto (quantité)</option>
                      {TARIFS.map(tr => <option key={tr.id} value={tr.id}>{tr.label}</option>)}
                      {l.mode === "manuel" && <option value="manuel">Manuel</option>}
                    </select>
                    <span style={{ fontSize: 11, fontWeight: "bold", color: l.mode === "manuel" ? C.yellow : C.blue, background: (l.mode === "manuel" ? C.yellow : C.blue) + "18", borderRadius: 8, padding: "1px 6px" }}>
                      {l.mode === "manuel" ? "prix manuel" : labelPalier(l.palier)}
                    </span>
                  </div>
                )}
              </div>
            ))}
            {/* DÉTROMPEUR : UN PRIX À ZÉRO SE VOIT AVANT D'ÊTRE ENREGISTRÉ.

                Un article vendu à 0 F passe inaperçu dans un total, et
                fausse la recette du jour ET la marge sans rien signaler.
                Le logiciel que remplace Gollam laisse passer ça sans un
                mot.

                ON PRÉVIENT, ON NE BLOQUE PAS. Donner un article, casser
                un prix pour écouler un fond de stock, offrir la pose :
                ce sont de vraies décisions de commerçant, et ce n'est pas
                à l'application de les refuser. Choix du patron, 19 déc.
                2026. */}
            {panier.some(l => (l.pu || 0) === 0) && (
              <div style={{
                marginTop: 8, padding: "7px 10px", borderRadius: 8,
                background: C.yellow + "18", border: `1px solid ${C.yellow}55`,
                color: C.yellow, fontSize: 12, lineHeight: 1.45,
              }}>
                ⚠️ {panier.filter(l => (l.pu || 0) === 0).length === 1
                  ? "Un article est à 0 F."
                  : `${panier.filter(l => (l.pu || 0) === 0).length} articles sont à 0 F.`}
                {" "}Vérifie le prix — sinon ta recette et ton bénéfice seront faux.
                {/* ON DIT LA VÉRITÉ SUR CE QUI VA SE PASSER.

                    Un article offert au milieu d'autres s'enregistre très
                    bien. Mais une vente dont le TOTAL ENTIER vaut 0 est
                    refusée par l'application — comportement qui existait
                    déjà. Annoncer « tu peux quand même enregistrer » dans
                    ce cas-là ferait chercher au commerçant un bouton qui
                    restera gris. */}
                {" "}{totalPanier > 0
                  ? "Tu peux quand même enregistrer."
                  : "Tant que le total vaut 0, l'enregistrement reste impossible."}
              </div>
            )}

            {panier.length > 0 && (
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 10, fontSize: 14, fontWeight: "bold", color: C.text }}>
                <span>TOTAL</span>
                <span style={{ color: C.green }}>{fmt(totalNet)}</span>
              </div>
            )}
          </div>

          {/* CRÉDIT : client + avance */}
          {type === "credit" && (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 10 }}>
                <div>
                  <label style={labelStyle}>CLIENT</label>
                  <ClientSelect value={client} clients={clientsConnus} style={inputStyle}
                    onChange={v => { setClient(v); const k = v.trim().toLowerCase(); const trouve = clientsConnus.find(c => c.nom.toLowerCase() === k); if (trouve && trouve.phone && !clientPhone) setClientPhone(trouve.phone); }}
                    onPhone={p => setClientPhone(p)} />
                </div>
                <div>
                  <label style={labelStyle}>TÉLÉPHONE</label>
                  <input type="tel" value={clientPhone} onChange={e => setClientPhone(e.target.value)} placeholder="07 00 00 00 00" style={inputStyle} />
                </div>
              </div>
              {/* UN CRÉDIT SANS NUMÉRO EST UNE DETTE QU'ON NE PEUT PAS SUIVRE.
                  On le dit ici, pendant que le client est encore devant le
                  comptoir et que taper son numéro coûte une seconde — pas au
                  moment de la relance, trois semaines plus tard, quand il est
                  trop tard. On ne bloque rien : une vente ne s'empêche pas,
                  et un commerçant qui n'a pas le numéro doit pouvoir
                  enregistrer quand même. */}
              {!clientPhone.trim() && (
                <div style={{ display: "flex", gap: 6, alignItems: "flex-start", marginBottom: 10,
                  background: C.yellow + "14", border: `1px solid ${C.yellow}44`, borderRadius: 10, padding: "8px 10px" }}>
                  <Icone nom="alerte" taille={15} couleur={C.yellow} style={{ flexShrink: 0, marginTop: 1 }} />
                  <span style={{ fontSize: 11, color: C.text, lineHeight: 1.35 }}>
                    Sans numéro, tu ne pourras pas le relancer par WhatsApp, et ses
                    dettes ne se regrouperont pas avec ses autres achats.
                  </span>
                </div>
              )}
              <div style={{ marginBottom: 10 }}>
                <label style={labelStyle}>AVANCE VERSÉE (F)</label>
                <input type="number" inputMode="numeric" value={avance} onChange={e => setAvance(e.target.value)} placeholder="0" style={inputStyle} />
                {totalNet > 0 && avance && <div style={{ fontSize: 11, color: C.red, marginTop: 4, textAlign: "right" }}>Reste : {fmt(totalNet - avanceValide)}</div>}
              </div>
            </>
          )}
        </>
      )}

      {/* MODE DE PAIEMENT (sauf ajout) */}
      {type !== "ajout" && (
        <div style={{ marginBottom: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <label style={labelStyle}>{t("mode_paiement").toUpperCase()}{type === "credit" ? " (avance)" : ""}</label>
            <button type="button" onClick={() => setMixte(v => !v)}
              style={{ background: "transparent", border: "none", color: mixte ? C.green : C.blue, fontSize: 11, fontWeight: "bold", cursor: "pointer" }}>
              {mixte ? "Paiement simple" : "Paiement mixte"}
            </button>
          </div>

          {!mixte ? (
            /* UNE VRAIE GRILLE, PAS UN ENROULEMENT.

               Avant : « prends un tiers, et étire-toi s'il reste de la place ».
               La première rangée tenait trois boutons à un tiers chacun, la
               seconde n'en avait plus que deux — qui s'étiraient à la moitié.
               Les bords ne tombaient pas en face. Signalé le 18 déc. 2026.

               Trois colonnes fixes : MTN et Moov gardent la largeur d'un
               tiers, alignés sous Espèces et Wave, et la dernière case reste
               vide. Tient quel que soit le nombre de modes de paiement. */
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
              {MODES_PAIEMENT.map(m => (
                <button key={m.id} type="button" onClick={() => setModePaiement(m.id)}
                  style={{ flex: "1 1 30%", padding: "8px 4px", borderRadius: 8, fontSize: 11, fontWeight: "bold", cursor: "pointer",
                    display: "flex", alignItems: "center", justifyContent: "center", gap: 4,
                    border: `1px solid ${modePaiement === m.id ? m.color : C.border}`,
                    background: modePaiement === m.id ? m.color + "22" : "transparent",
                    color: modePaiement === m.id ? m.color : C.muted }}>
                  <span style={{ width: 8, height: 8, borderRadius: 999, background: m.color, flexShrink: 0 }} /> {m.label}
                </button>
              ))}
            </div>
          ) : (
            <div style={{ background: C.surface2, borderRadius: 8, border: `1px solid ${C.border}`, padding: 10 }}>
              {MODES_PAIEMENT.map(m => (
                <div key={m.id} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                  <span style={{ flex: 1, fontSize: 12, color: C.text, display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ width: 8, height: 8, borderRadius: 999, background: m.color, flexShrink: 0 }} />{m.label}
                  </span>
                  <input type="number" inputMode="numeric" value={repart[m.id] || ""} placeholder="0"
                    onChange={e => setRepart(r => ({ ...r, [m.id]: e.target.value }))}
                    style={{ width: 100, padding: "6px 8px", background: C.surface, border: `1px solid ${C.border}`, borderRadius: 6, color: m.color, fontSize: 12, textAlign: "right" }} />
                </div>
              ))}
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 6, paddingTop: 6, borderTop: `1px solid ${C.border}`, fontSize: 12, fontWeight: "bold" }}>
                <span style={{ color: C.muted }}>Réparti / à encaisser</span>
                <span style={{ color: sommeRepart === cibleEncaisse && cibleEncaisse > 0 ? C.green : C.red }}>
                  {fmt(sommeRepart)} / {fmt(cibleEncaisse)}
                </span>
              </div>
              {sommeRepart !== cibleEncaisse && cibleEncaisse > 0 && (
                <div style={{ fontSize: 11, color: C.red, marginTop: 3, textAlign: "right" }}>
                  {sommeRepart > cibleEncaisse ? `Trop de ${fmt(sommeRepart - cibleEncaisse)}` : `Manque ${fmt(cibleEncaisse - sommeRepart)}`}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* LE TOTAL DE LA PERTE, AVANT D'ENREGISTRER.

          Ligne par ligne, 300 F ne font pas lever la tête. Sur quinze
          lignes ils font 4500 F, et c'est ce total-là qui arrête le
          geste. Réservé à qui voit les coûts : pour le vendeur, chaque
          ligne fautive est déjà bloquée. */}
      {voirPrixAchat && perte.nb > 0 && (
        <div style={{ padding: "9px 11px", borderRadius: 8, marginBottom: 8,
          background: C.red + "18", border: `1px solid ${C.red}55` }}>
          <div style={{ color: C.red, fontWeight: 700, fontSize: 12, marginBottom: 3 }}>
            <Icone nom="alerte" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />
            VENTE REFUSÉE : {fmt(perte.perte)} DE PERTE
          </div>
          <div style={{ color: C.muted, fontSize: 11 }}>
            {perte.nb} article(s) au coût ou en dessous, transport compris.
            Remonte les prix pour pouvoir enregistrer.
          </div>
        </div>
      )}

      {(() => {
        const venteBloquee = estPanier && (panier.length === 0 || totalPanier <= 0);
        const off = chargement || venteBloquee;
        return (
          <button type="submit" disabled={off}
            style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, width: "100%", padding: 13, marginTop: 4, background: off ? C.muted : C.green, color: "#FFFFFF", border: "none", borderRadius: R.bouton, fontWeight: 600, fontSize: 14, cursor: off ? "not-allowed" : "pointer", opacity: venteBloquee ? 0.7 : 1 }}>
            {chargement ? "…" : <><Icone nom="inventaire" taille={17} />{estPanier ? `${type === "credit" ? t("enregistrer_credit") : t("enregistrer_vente")}${totalPanier > 0 ? ` (${fmt(totalNet)})` : ""}` : t("enregistrer")}</>}
          </button>
        );
      })()}

      {/* CE QUI A DÉJÀ ÉTÉ ENREGISTRÉ CE JOUR-LÀ.
          Demandé par le patron : après avoir enregistré, il ne voyait rien.
          Il fallait quitter l'écran pour vérifier qu'une vente était bien
          passée — donc on ressaisissait par doute, ou on ne vérifiait pas.

          La liste suit la DATE SAISIE, pas la date du jour : en rattrapant
          un jour passé, on voit ce qu'on a déjà rentré pour ce jour-là.
          Elle suit aussi l'onglet ouvert. Un crédit s'enregistre comme une
          vente, donc les deux onglets montrent les mêmes lignes. */}
      {(() => {
        const typeJournal = type === "credit" ? "vente" : type;
        /* Seulement CE QUE J'AI ENREGISTRÉ, moi, sur cet appareil.
           Un vendeur n'a pas besoin de la journée de ses collègues sous
           son bouton : il veut retrouver SA saisie. Pour voir qui a fait
           quoi, l'accueil affiche déjà l'auteur de chaque opération et la
           Clôture permet de filtrer par vendeur.
           « Patron » est la valeur de repli employée partout ailleurs
           pour les lignes anciennes, écrites avant que l'app note l'auteur. */
        const lignes = (journal || [])
          .filter(h => h.date_iso === dateOp && h.type === typeJournal)
          .filter(h => !moi || (h.vendeur_nom || "Patron") === moi)
          .sort((a, b) => (b.heure || "").localeCompare(a.heure || ""));
        if (lignes.length === 0) return null;

        const total = lignes.reduce((n, h) => n + (h.montant || 0), 0);
        const titres = { vente: "MES VENTES", ajout: "MES ENTRÉES DE STOCK", depense: "MES DÉPENSES" };
        const quand = dateOp === todayISO() ? "DU JOUR" : `DU ${isoVersFr(dateOp)}`;
        const COURT = 5;
        const visibles = journalOuvert ? lignes : lignes.slice(0, COURT);
        const reste = lignes.length - visibles.length;

        return (
          <div style={{ ...styleCarte, marginTop: 14, padding: 12 }}>
            <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8, marginBottom: 8 }}>
              <span style={{ fontSize: 11, fontWeight: 600, color: C.muted, letterSpacing: 0.3 }}>
                {titres[typeJournal] || "OPÉRATIONS"} {quand} · {lignes.length}
              </span>
              <span style={{ fontSize: 13, fontWeight: 700, color: typeJournal === "depense" ? C.red : C.text }}>
                {fmt(total)}
              </span>
            </div>

            {visibles.map(h => (
              <div key={h.id}
                style={{ display: "flex", alignItems: "flex-start", gap: 8, padding: "6px 0", borderTop: `1px solid ${C.border}` }}>
                <span style={{ fontSize: 11, color: C.muted, fontVariantNumeric: "tabular-nums", flexShrink: 0, paddingTop: 1 }}>
                  {(h.heure || "").slice(0, 5)}
                </span>
                {/* minWidth: 0 — sans lui, un nom d'article long pousse le
                    montant hors de l'écran au lieu d'être coupé. */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12, color: C.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {h.texte || "—"}
                  </div>
                  {/* LES ACTEURS : qui a fait l'opération, et pour quel client.
                      Sans eux, le patron voit sa journée mais pas qui l'a
                      faite — or c'est souvent la question qu'il se pose en
                      regardant une vente. Le client n'apparaît que s'il a été
                      nommé : « Client Comptoir » est un passant, on le tait. */}
                  {(() => {
                    /* Le vendeur n'est plus écrit : toutes ces lignes sont
                       les miennes. Reste le client, qui lui change à chaque
                       vente. « Client Comptoir » est un passant : le montrer
                       n'apprend rien et vole la place au nom de l'article. */
                    const client = h.details_facture?.client;
                    if (!client || client === "Client Comptoir" || client === "Client") return null;
                    return (
                      <div style={{ fontSize: 11, color: C.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", marginTop: 1 }}>
                        {client}
                      </div>
                    );
                  })()}
                </div>
                <span style={{ fontSize: 12, fontWeight: 600, color: typeJournal === "depense" ? C.red : C.text, flexShrink: 0, fontVariantNumeric: "tabular-nums" }}>
                  {fmt(h.montant || 0)}
                </span>
              </div>
            ))}

            {(reste > 0 || journalOuvert) && (
              <button type="button" data-puce onClick={() => setJournalOuvert(o => !o)}
                style={{ width: "100%", marginTop: 8, padding: "6px 0", background: "transparent", border: "none", color: C.blue, fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                {journalOuvert ? "Réduire" : `Voir les ${reste} autres`}
              </button>
            )}
          </div>
        );
      })()}

      {/* ══════════════════════════════════════════════════════════════
          « PAS ASSEZ EN STOCK » — LES DEUX SORTIES DU PATRON.

          Demandé le 25 décembre 2026, dans ses mots : « me proposer de
          corriger le stock », et « descendre à zéro et s'arrêter là ».
          Il a choisi les deux, et elles ne servent pas au même moment :

          · « JE N'AI QUE ÇA » quand le chiffre est juste. La vente se
            ramène à ce qu'il reste, les articles à zéro sortent du
            panier, et la vente part. Rien n'est inventé.

          · « C'EST FAUX, VOICI CE QUE J'AI » quand le chiffre ment —
            le cas courant ici : 747 articles sur 943 sont à zéro dans la
            base, souvent parce qu'un carton reçu le matin n'est pas
            encore saisi. Il tape le vrai nombre, le stock se corrige,
            et la vente repart de là. Son stock se répare pendant qu'il
            vend, au lieu d'attendre un inventaire qui n'arrive jamais.

          AUCUN BOUTON NE FERME SANS RIEN FAIRE SAUF « RETOUR » : on ne
          ferme pas un écran qui parle d'argent en devinant l'intention.

          LE PANIER N'EST JAMAIS VIDÉ ICI. C'est tout le sens de la
          correction de ce matin. */}
      {ruptures && (
        <>
          <div onClick={() => setRuptures(null)}
            style={{ position: "fixed", inset: 0, zIndex: 200, background: "rgba(0,0,0,0.5)" }} />
          <div role="dialog" aria-modal="true" aria-label="Pas assez en stock"
            style={{ position: "fixed", bottom: "calc(60px + var(--marge-bas))", left: "50%", transform: "translateX(-50%)",
              width: "100%", maxWidth: 440, zIndex: 201, padding: "0 12px", boxSizing: "border-box" }}>
            <div style={{ background: C.surface, borderRadius: R.carte, padding: 14, boxShadow: "0 8px 30px rgba(0,0,0,0.25)", maxHeight: "72vh", overflowY: "auto" }}>
              <div style={{ color: C.orange, fontWeight: 800, fontSize: 14, marginBottom: 4 }}>
                <Icone nom="alerte" taille={15} style={{ verticalAlign: -3, marginRight: 6 }} />
                Pas assez en stock
              </div>
              <div style={{ color: C.muted, fontSize: 12, marginBottom: 10 }}>
                Regarde dans le magasin. Si la marchandise est là, c'est le stock qui est en retard — corrige-le ici.
              </div>

              {ruptures.map(m => (
                <div key={m.nom} style={{ padding: "8px 0", borderBottom: `1px solid ${C.border}` }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                    <span style={{ color: C.text, fontSize: 12, fontWeight: 700, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {m.nom}
                    </span>
                    <span style={{ color: C.muted, fontSize: 12, whiteSpace: "nowrap" }}>
                      demandé <b style={{ color: C.orange }}>{m.demande}</b> · dispo <b style={{ color: m.dispo <= 0 ? C.red : C.text }}>{m.dispo}</b>
                    </span>
                  </div>
                  {onCorrigerStock && (
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6 }}>
                      <label style={{ fontSize: 11, color: C.muted, fontWeight: 600 }} htmlFor={`vrai-${m.nom}`}>
                        J'ai vraiment
                      </label>
                      <input id={`vrai-${m.nom}`} type="number" min="0" inputMode="numeric"
                        aria-label={`Vrai stock de ${m.nom}`}
                        value={stocksVrais[m.nom] ?? ""}
                        placeholder={String(m.dispo)}
                        onFocus={e => e.target.select()}
                        onChange={e => setStocksVrais(v => ({ ...v, [m.nom]: e.target.value }))}
                        style={{ width: 74, padding: "6px 8px", background: C.surface2, border: `1px solid ${C.border}`,
                          borderRadius: 8, color: C.text, fontSize: 13, textAlign: "center" }} />
                    </div>
                  )}
                </div>
              ))}

              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 14 }}>
                {onCorrigerStock && (
                  <button type="button" disabled={corrigeEnCours || !auMoinsUnVraiStock}
                    onClick={corrigerPuisVendre}
                    style={{ width: "100%", minHeight: 44, background: auMoinsUnVraiStock ? C.green : C.surface2,
                      color: auMoinsUnVraiStock ? "#fff" : C.muted, border: "none", borderRadius: 10,
                      fontSize: 14, fontWeight: 700, cursor: auMoinsUnVraiStock ? "pointer" : "default" }}>
                    {corrigeEnCours ? "Correction en cours..." : "C'est faux, voici ce que j'ai"}
                  </button>
                )}
                <button type="button" disabled={corrigeEnCours} onClick={vendreLeDisponible}
                  style={{ width: "100%", minHeight: 44, background: "transparent", color: C.text,
                    border: `1px solid ${C.border}`, borderRadius: 10, fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
                  Je n'ai que ça — vendre {totalDisponible} au lieu de {totalDemande}
                </button>
                <button type="button" disabled={corrigeEnCours} onClick={() => setRuptures(null)}
                  style={{ width: "100%", minHeight: 40, background: "transparent", color: C.muted,
                    border: "none", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                  Retour — je corrige moi-même
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </form>
  );
}

const labelStyle = { display: "block", fontSize: 11, color: "var(--muted)", fontWeight: 500, marginBottom: 4 };
const inputStyle = { width: "100%", padding: "9px 12px", background: "var(--surface2)", border: "1px solid var(--border)", borderRadius: 12, color: "var(--text)", fontSize: 13, boxSizing: "border-box", outline: "none" };
const scanBtn = { flexShrink: 0, width: 44, background: "#4FB5FF22", color: "#4FB5FF", border: "1px solid #4FB5FF44", borderRadius: 8, fontSize: 18, cursor: "pointer" };
