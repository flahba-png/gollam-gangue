import { useState, useEffect, useCallback, useMemo } from "react";
import ClientSelect from "./ClientSelect";
import CatalogueArticles from "./CatalogueArticles";
import Scanner from "./Scanner";
import { TARIFS, labelPalier, aDesPaliers, palierAuto, prixDuPalier, tarifsEffectifs } from "../tarifs";
import { sortirStockDocument, rendreStockDocument, lignesSuivies, encaisserDocument, encaisserVersement } from "../operations";
import { C, fmt, today , styleCarte, MODES_PAIEMENT} from "../theme";
import { Icone } from "../icones";
import { BandeCompteurs } from "./Compteurs";
import { taxeApplicable, calculerDocument } from "../taxes";
import { supabase } from "../supabase";
import { fusionnerParTel, normNom } from "../clients";
import { lireTout } from "../pagination";
import { partagerDocumentImage, PAS_DE_PARTAGE } from "../imageDocument";
import { useCouche } from "../couches";
import { imprimerDocument, envoyerDocumentWhatsApp, envoyerDocumentSMS, LIBELLE_DOC, PLURIEL_DOC, texteDocument } from "../documents";
import { t } from "../i18n";
import { verdictPrix, messagePrix, estBloque } from "../prixPlancher";

const PREFIX = { devis: "DEV", facture: "FAC", bon_livraison: "BL" };

export default function Documents({ produits, taxes = [], vignettes = {}, avecVoix, chargerVoix, boutiqueActive, boutique, boutiqueIds = null, nomsBoutiques = {}, tranches = [], credits = [], historique = [], clientsExtra = [], monNom = "", onStatut, onRefresh, prefill, onPrefillDone, voirPrixAchat = false, peutEmettre = true }) {
  const TYPES = [
    { id: "devis", label: t("devis"), icone: "devis" },
    { id: "facture", label: t("facture"), icone: "recu" }, // identifiant "facture" conservé en base
    { id: "bon_livraison", label: t("bon_livr"), icone: "livraison" },
  ];
  const [type, setType] = useState("facture");
  const [creation, setCreation] = useState(false);
  const [docs, setDocs] = useState([]);

  // Form
  /* EN GLOBAL ON LIT, ON N'ÉCRIT PAS. `cleIds` est une chaîne et non un
     tableau : un tableau neuf à chaque rendu relancerait la lecture sans
     fin dans les dépendances de charger(). */
  const estGlobal = Array.isArray(boutiqueIds) && boutiqueIds.length > 0;
  const cleIds = estGlobal ? boutiqueIds.join(",") : (boutiqueActive ? String(boutiqueActive.id) : "");

  const [client, setClient] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [lignes, setLignes] = useState([]);
  const [libreNom, setLibreNom] = useState("");
  const [scanOuvert, setScanOuvert] = useState(false);
  const [catalogueOuvert, setCatalogueOuvert] = useState(false);
  const [remise, setRemise] = useState("");
  const [validite, setValidite] = useState("");
  const [notes, setNotes] = useState("");
  /* La taxe choisie pour CE document. Vide = celle par défaut de la
     boutique. Déclarée ici, avec les autres champs du formulaire : le
     calcul des totaux la lit plus bas et ne peut pas la lire avant. */
  const [taxeId, setTaxeId] = useState("");
  const [enCours, setEnCours] = useState(false);


  // Clients connus (crédits + ventes nominatives + documents existants)
  const clientsConnus = useMemo(() => {
    const map = new Map();
    const add = (nom, phone) => {
      if (!nom || nom === "Client Comptoir" || nom === "Client") return;
      const k = nom.trim().toLowerCase();
      if (!map.has(k)) map.set(k, { nom: nom.trim(), phone: phone || "" });
      else if (phone && !map.get(k).phone) map.get(k).phone = phone;
    };
    credits.forEach(c => add(c.client, c.client_phone));
    historique.forEach(h => add(h.details_facture?.client, h.details_facture?.clientPhone));
    docs.forEach(d => add(d.client, d.client_phone));
    clientsExtra.forEach(c => add(c.nom, c.phone));
    /* Même règle que partout ailleurs : le numéro fait foi. Sans ça, la
       personne notée sous deux orthographes apparaît deux fois dans le
       champ client, et choisir celle qui n'a pas le numéro produit un devis
       ou une facture sans numéro — un document qu'on ne peut ni envoyer ni
       rattacher à qui que ce soit. */
    return fusionnerParTel([...map.values()]).sort((a, b) => a.nom.localeCompare(b.nom));
  }, [credits, historique, docs, clientsExtra]);

  /* TOUTES LES BOUTIQUES D'UN COUP. Cet écran répondait « Choisis une
     boutique précise » en vue globale : impossible de savoir combien de
     factures impayées on avait EN TOUT. On lit maintenant l'ensemble, et
     l'écran se met en lecture seule — créer, encaisser ou supprimer demande
     de savoir dans QUELLE boutique on agit. */
  const charger = useCallback(async () => {
    const ids = cleIds ? cleIds.split(",") : [];
    if (ids.length === 0) return;
    const { data, error } = await supabase.from("documents").select("*").in("boutique_id", ids).order("created_at", { ascending: false });
    // Une liste vide par panne réseau se lisait comme « aucun document ».
    if (error) { onStatut("⚠️ Documents illisibles (réseau ?). La liste peut être incomplète."); return; }
    setDocs(data || []);
  }, [cleIds]);

  useEffect(() => { charger(); }, [charger]);

  // Préremplissage depuis un autre écran (ex: bouton Devis du Suivi Client)
  useEffect(() => {
    if (!prefill) return;
    if (prefill.type) setType(prefill.type);
    if (prefill.client) setClient(prefill.client);
    if (prefill.phone) setClientPhone(prefill.phone);
    setCreation(true);
    onPrefillDone && onPrefillDone();
  }, [prefill]); // eslint-disable-line react-hooks/exhaustive-deps

  const reset = () => { setClient(""); setClientPhone(""); setLignes([]); setLibreNom(""); setRemise(""); setValidite(""); setNotes(""); };

  /* LES LIGNES SE CONSTRUISENT COMME DANS L'ÉCRAN DE VENTE.
     Avant, Documents avait sa propre manière : une liste déroulante portant
     TOUS les articles à faire défiler, puis la quantité et le prix tapés à
     la main. L'écran de vente, lui, était passé au panier depuis longtemps.
     Deux façons de saisir le même geste dans la même application.

     Le prix est le vrai motif du changement. Ici il prenait TOUJOURS le prix
     de détail, alors que la vente applique les paliers selon la quantité. Un
     devis pour 50 bidons sortait au détail, le client acceptait, et le bon de
     vente appliquait le gros : le papier remis au client ne correspondait plus
     à la vente. Les deux écrans partagent maintenant tarifs.js. */
  /* `tarifs` garde les NOMS DE CHAMPS DE LA BASE. palierAuto et prixDuPalier
     lisent prix_vente / prix_demi_gros / seuil_gros… : leur passer d'autres
     noms ne lève aucune erreur, chaque lecture vaut simplement 0 et toutes
     les lignes sortent à 0 F. L'écran de vente, lui, reconvertit ses noms à
     chaque recalcul ; ici on ne les renomme jamais, il n'y a rien à reconvertir. */
  const recalcLigne = (l) => {
    if (l.mode === "manuel" || !l.tarifs) return l;
    const palier = l.mode === "auto" ? palierAuto(l.tarifs, l.qte) : l.mode;
    return { ...l, palier, pu: prixDuPalier(l.tarifs, palier) };
  };

  const ajouterProduit = (brut) => {
    if (!brut) return;
    /* Même règle qu'à la vente : la tranche complète l'article AVANT que la
       ligne n'emporte sa photo des tarifs. Un bon imprimé ne doit pas
       changer parce qu'on a modifié une tranche le lendemain. */
    const p = tarifsEffectifs(brut, tranches);
    setLignes(prev => {
      const i = prev.findIndex(l => l.produitId === p.id);
      if (i >= 0) {
        const copie = [...prev];
        copie[i] = recalcLigne({ ...copie[i], qte: copie[i].qte + 1 });
        return copie;
      }
      const ligne = {
        produitId: p.id, nom: p.nom, qte: 1, mode: "auto", palier: "detail", pu: 0,
        aPaliers: aDesPaliers(p),
        tarifs: { prix_vente: p.prix_vente || 0, prix_demi_gros: p.prix_demi_gros || 0, prix_gros: p.prix_gros || 0, seuil_demi_gros: p.seuil_demi_gros || 0, seuil_gros: p.seuil_gros || 0 },
      };
      return [...prev, recalcLigne(ligne)];
    });
  };

  /* La désignation libre reste. Un devis porte souvent une ligne qui n'est pas
     un article du stock — « main d'œuvre », « transport ». La supprimer pour
     uniformiser aurait retiré une possibilité utile. */
  const ajouterLibre = () => {
    const nom = libreNom.trim();
    if (!nom) { onStatut("⚠️ Choisis un article ou tape une désignation."); return; }
    setLignes(prev => [...prev, { nom, qte: 1, pu: 0, mode: "manuel", palier: "detail", aPaliers: false, tarifs: null }]);
    setLibreNom("");
  };

  const majQte = (i, v) => setLignes(prev => prev.map((l, j) => j === i ? (l.tarifs ? recalcLigne({ ...l, qte: Math.max(1, parseInt(v) || 1) }) : { ...l, qte: Math.max(1, parseInt(v) || 1) }) : l));
  const majPu = (i, v) => setLignes(prev => prev.map((l, j) => j === i ? { ...l, pu: Math.max(0, parseInt(v) || 0), mode: "manuel" } : l));
  const onScan = (code) => {
    setScanOuvert(false);
    const p = produits.find(x => x.code_barre && x.code_barre === code);
    if (!p) { onStatut(`⚠️ Code ${code} non reconnu. Associe-le dans l'onglet Stock.`); return; }
    ajouterProduit(p);
    onStatut(`✅ ${p.nom} ajouté au document.`);
  };

  const majMode = (i, mode) => setLignes(prev => prev.map((l, j) => j === i ? recalcLigne({ ...l, mode }) : l));

  /* LE CALCUL EST DANS taxes.js, PAS ICI.

     Avant le 22 déc. 2026, cet écran ajoutait la taxe par-dessus le prix
     (`ttc = ht + tva`) alors que la comptabilité, les statistiques et le
     rapport mensuel la RETIRAIENT du prix (`ht = ttc / 1,18`). Deux
     conventions opposées dans la même application : un article à 10 000 au
     comptoir se facturait 11 800 sur un bon.

     On garde la convention majoritaire, et la seule juste pour du détail :
     le prix de l'étagère est ce que le client paie. Un seul calcul, un
     seul endroit — deux calculs du même nombre finissent par diverger. */
  const taxeChoisie = taxeApplicable(taxes, taxeId, boutiqueActive);
  const calc = calculerDocument({ lignes, remise, taxe: taxeChoisie });
  const remiseF = calc.remise;
  const ht = calc.ht;
  const tvaF = calc.taxe;
  const ttc = calc.ttc;

  // Numérotation conforme : séquence continue par type, jamais réutilisée
  // (même après suppression), avec l'année. Ex : FA-2026-0012.
  /* TROIS TROUS DANS CETTE FONCTION, ET ELLE FABRIQUE UN JUSTIFICATIF
     DE VENTE. Elle lisait TOUS les numéros du type, puis en cherchait le
     plus grand côté téléphone :

       1. L'erreur était ignorée. Réseau faible — le quotidien ici — et
          `data` arrivait vide : le maximum tombait à 0 et le numéro
          REPARTAIT À 0001, sur un document déjà émis.
       2. Aucune borne. PostgREST coupe à 1 000 lignes : au-delà de
          1 000 documents, le maximum était cherché dans 1 000 lignes
          arbitraires, donc plus bas que le vrai.
       3. Rien en base. `numero text`, sans contrainte d'unicité : la
          base acceptait deux fois le même numéro sans broncher.

     Deux « BON DE VENTE » au même numéro, c'est une comptabilité fausse
     et un justificatif qui ne prouve plus rien.

     Le tri et la limite se font maintenant EN BASE : une seule ligne
     revient, le plafond des 1 000 ne s'applique plus, et c'est moins de
     données sur le réseau. Le tri est alphabétique sur un numéro à
     chiffres cadrés sur quatre positions (0001 … 9999), donc l'ordre du
     texte suit l'ordre des nombres. Au-delà de 9999 il cesserait de le
     suivre : on retombe alors sur la lecture complète, bornée.

     Et SURTOUT : en cas d'erreur, on ne devine pas. On refuse. */
  const prochainNumero = async (t) => {
    const prefixe = `${PREFIX[t]}-${new Date().getFullYear()}`;
    const numeroDe = (v) => parseInt(String(v || "").match(/(\d+)\s*$/)?.[1] || "0", 10);

    const { data, error } = await supabase.from("documents").select("numero")
      .eq("boutique_id", boutiqueActive.id).eq("type", t)
      .order("numero", { ascending: false }).limit(1);

    // Pas de numéro inventé sur une lecture ratée : l'appelant renonce.
    if (error) return null;

    const dernier = numeroDe(data?.[0]?.numero);
    if (dernier < 9999) {
      return `${prefixe}-${String(dernier + 1).padStart(4, "0")}`;
    }

    /* Passé 9999, le tri texte ne suit plus les nombres (« 10000 » se
       classe avant « 9999 »). On relit tout, par tranches. */
    const r = await lireTout(() => supabase.from("documents").select("numero")
      .eq("boutique_id", boutiqueActive.id).eq("type", t).order("numero"));
    if (r.error) return null;
    const max = (r.data || []).reduce((m, d) => Math.max(m, numeroDe(d.numero)), 0);
    return `${prefixe}-${String(max + 1).padStart(4, "0")}`;
  };

  /* LE STOCK BAISSE À LA LIVRAISON, PAS À LA VENTE.

     Règle posée par le patron le 18 déc. 2026, après qu'un commerçant a
     signalé que son stock ne bougeait pas. Elle suit la réalité physique
     de la boutique, et c'est pour ça qu'elle est juste :

       · le DEVIS ne vend rien ;
       · le BON DE VENTE est un engagement — la marchandise est encore sur
         l'étagère, le client ne l'a pas emportée ;
       · le BON DE LIVRAISON est le moment où elle sort vraiment.

     Donc un seul document fait bouger le stock, et il le fait une seule
     fois : celui qui constate le départ de la marchandise. */
  /* ON DEMANDE COMMENT LE CLIENT A PAYÉ, on ne le suppose pas.

     Sans mode de paiement, l'application compte la vente EN ESPÈCES par
     défaut. La clôture de caisse attend alors cet argent dans le tiroir :
     un client qui règle par mobile money, et le commerçant voit un manquant
     le soir même, pour une vente qu'il a bien encaissée. Il chercherait de
     l'argent qui n'a jamais dû être là. */
  const [aEncaisser, setAEncaisser] = useState(null);
  const [versement, setVersement] = useState("");
  /* Posée par-dessus l'écran : le retour la referme au lieu de changer
     d'écran pendant qu'on choisit le mode de paiement. Voir couches.js. */
  useCouche("encaissement", !!aEncaisser, () => setAEncaisser(null));

  const SORT_LE_STOCK = ["bon_livraison"];

  // Message commun : le stock a bougé, donc il ne faut PAS ressaisir la vente.
  const direStock = (r, libelle, num) => {
    if (r.rien) return `✅ ${libelle} ${num} créé.`;
    if (r.deja) return `✅ ${libelle} ${num} créé. Le stock avait déjà été sorti pour ce document.`;
    if (!r.ok) return `⚠️ ${libelle} ${num} créé, MAIS le stock n'a pas bougé — ${r.err} Corrige le stock à la main.`;
    return `✅ ${libelle} ${num} créé. Stock sorti : ${r.resume}.`;
  };

  /* LE PRIX PLANCHER, ICI AUSSI — 23 déc. 2026.

     Il n'avait été branché que sur l'écran de vente. Le bon de vente et
     le bon de commande fixent pourtant les mêmes prix sur les mêmes
     articles, et n'avaient AUCUN contrôle : le patron a fait son essai
     par là, et tout est passé.

     Une protection qui ne couvre qu'un chemin sur deux est pire qu'une
     absence de protection, parce qu'on se croit couvert. */
  const produitDeLigne = (l) => produits.find(p => String(p.id) === String(l?.produitId));

  const alertePrix = (l) => {
    const p = produitDeLigne(l);
    if (!p) return null;
    return messagePrix(verdictPrix(l.pu, p), voirPrixAchat);
  };

  const lignesBloquees = lignes.filter(l => {
    const p = produitDeLigne(l);
    return p && estBloque(verdictPrix(l.pu, p));
  });

  const enregistrer = async () => {
    /* LE GARDE EST DANS LA FONCTION, pas seulement sur le bouton.
       Masquer un bouton ne protège de rien : la fonction reste
       appelable. Voir permissions.js — `documents_emettre` est VRAI par
       défaut pour un vendeur, parce qu'il le fait déjà aujourd'hui ; le
       patron la décoche personne par personne. */
    if (!peutEmettre) { onStatut("⚠️ Tu n'as pas le droit d'émettre un document."); return; }
    if (lignes.length === 0) { onStatut("⚠️ Ajoute au moins une ligne."); return; }

    if (lignesBloquees.length > 0) {
      const un = lignesBloquees.length === 1;
      onStatut(voirPrixAchat
        ? (un
            ? `⚠️ « ${lignesBloquees[0].nom} » est au coût ou en dessous. Remonte le prix.`
            : `⚠️ ${lignesBloquees.length} lignes sont au coût ou en dessous. Remonte les prix.`)
        : (un
            ? `⚠️ « ${lignesBloquees[0].nom} » : prix trop bas. Demande au patron.`
            : `⚠️ ${lignesBloquees.length} lignes sont à un prix trop bas. Demande au patron.`));
      return;
    }
    setEnCours(true);
    const numero = await prochainNumero(type);
    /* Mieux vaut un document non créé qu'un document au numéro d'un
       autre : le commerçant réessaie, il ne découvre pas un doublon
       dans sa comptabilité six mois plus tard. */
    if (!numero) {
      setEnCours(false);
      onStatut("❌ Numéro introuvable (réseau ?). Rien n'a été enregistré — réessaie.");
      return;
    }
    /* L'ERREUR DE L'INSERTION ÉTAIT IGNORÉE, et l'écran annonçait
       « ✅ créé » quoi qu'il arrive. Réseau coupé : le commerçant
       rangeait son téléphone, convaincu d'avoir son justificatif, et le
       document n'existait nulle part.

       LE CODE 23505 EST LE REFUS DE LA CONTRAINTE D'UNICITÉ (migration
       57). Il signifie que quelqu'un d'autre a pris ce numéro entre
       notre lecture et notre écriture — deux caisses au même instant.
       Ce n'est pas une panne : il suffit de redemander un numéro. On
       réessaie une fois, puis on renonce en le disant, pour ne pas
       boucler si le refus vient d'autre chose. */
    const ecrire = (num) => supabase.from("documents").insert({
      boutique_id: boutiqueActive.id, type, numero: num,
      client: client.trim() || "Client", client_phone: clientPhone.trim(),
      /* ON N'ENREGISTRE QUE CE QUI SE LIT SUR LE PAPIER.
         Le palier, le mode et la grille de tarifs servent à construire la
         ligne à l'écran ; une fois le prix fixé, ils ne regardent plus le
         document. Les stocker changerait la forme des lignes en base et les
         anciens documents n'auraient pas ces champs. */
      /* ON GARDE AUSSI L'IDENTIFIANT DE L'ARTICLE, pour que le stock vise
         la bonne fiche même si le commerçant renomme l'article plus tard.
         Le nom reste la seule clé des documents déjà créés et des lignes
         libres (« transport »), d'où le repli par nom à la lecture. */
      lignes: lignes.map(l => ({ nom: l.nom, qte: l.qte, pu: l.pu, ...(l.produitId ? { produitId: l.produitId } : {}) })),
      remise: remiseF, taux_tva: calc.taux,
      total_ht: ht, total_ttc: ttc,
      statut: type === "devis" ? "en_attente" : type === "facture" ? "impayee" : "a_livrer",
      date: today(), validite: validite || null, notes: notes.trim() || null,
    }).select().single();

    let num = numero;
    let { data, error } = await ecrire(num);

    if (error?.code === "23505") {
      const autre = await prochainNumero(type);
      if (autre) { num = autre; ({ data, error } = await ecrire(num)); }
    }

    setEnCours(false);
    if (error) {
      onStatut(`❌ ${LIBELLE_DOC[type]} NON enregistré (${error.message}). Rien n'a été écrit — réessaie.`);
      return;
    }
    reset(); setCreation(false);

    /* LE STOCK SORT APRÈS que le document existe, jamais avant : si
       l'insertion rate, rien n'a bougé. L'inverse laisserait du stock
       retiré pour un document inexistant. */
    let message = `✅ ${LIBELLE_DOC[type]} ${num} créé.`;
    if (data && SORT_LE_STOCK.includes(type)) {
      const r = await sortirStockDocument({ doc: data, produits, boutiqueId: boutiqueActive.id, monNom });
      message = direStock(r, LIBELLE_DOC[type], num);
      if (r.ok && !r.rien) onRefresh && onRefresh();
    }
    onStatut(message);
    charger();
    if (data) ouvrir(data);
  };

  /* L'image part AVEC le message : navigator.share accepte les deux, et
     WhatsApp pose le texte sous l'image. Le patron : « on peut garder le
     message en même temps ». */
  const partagerImage = (d) => () =>
    partagerDocumentImage(d, boutique, texteDocument(d, boutique), onStatut);

  const ouvrir = (d) => imprimerDocument(d, boutique, { partager: partagerImage(d) });

  const changerStatut = async (doc, statut, mode) => {
    if (!peutEmettre) { onStatut("⚠️ Tu n'as pas le droit de changer le statut d'un document."); return; }
    // Marquer une facture payée sans vérifier, c'est croire qu'un client a
    // réglé alors que rien n'a bougé en base.
    const { error } = await supabase.from("documents").update({ statut }).eq("id", doc.id);
    if (error) { onStatut(`❌ Le statut de ${doc.numero} n'a pas changé (${error.message}).`); return; }

    /* « PAYÉE » EST LE MOMENT OÙ L'ARGENT ARRIVE : on l'enregistre.

       L'étiquette ne changeait rien avant — la vente n'entrait ni dans la
       recette du jour ni dans la marge, et le commerçant voyait sa journée
       plus pauvre qu'elle ne l'était.

       On enregistre APRÈS que le statut a changé : si la mise à jour rate,
       le bon est toujours impayé et aucun argent ne doit entrer. L'inverse
       gonflerait la recette pour une vente encore due. */
    if (statut === "payee" && doc.type === "facture") {
      const r = await encaisserDocument({ doc, produits, boutiqueId: boutiqueActive.id, monNom, modePaiement: mode });
      if (r.deja) onStatut(`✅ ${doc.numero} payé. Cette vente était déjà enregistrée dans la recette.`);
      else if (!r.ok) onStatut(`⚠️ ${doc.numero} marqué payé, MAIS la vente n'est PAS entrée dans ta recette (${r.err}). Saisis-la à la main sur l'écran Vente, sinon ta journée sera fausse.`);
      else if (!r.rien) {
        const note = r.libres > 0 ? ` La marge ne compte pas ${r.libres === 1 ? "la ligne libre" : `les ${r.libres} lignes libres`} : leur coût est inconnu.` : "";
        onStatut(`✅ ${doc.numero} payé. ${fmt(r.recette)} entré dans la recette du jour, marge ${fmt(r.gain)}.${note}`);
      }
      onRefresh && onRefresh();
    }
    charger();
  };

  /* ENCAISSER — EN UNE FOIS OU EN PLUSIEURS.

     DEUX CHEMINS, ET C'EST VOULU :
       - payé d'un coup, dès le premier versement → l'ancien chemin
         (encaisserDocument), inchangé et déjà éprouvé ;
       - payé en plusieurs fois → encaisserVersement, qui enregistre
         l'argent reçu ce jour-là et garde le reste dû.

     Faire passer le cas courant par le nouveau chemin aurait été plus
     élégant, et aurait mis en jeu un comportement qui marche depuis des
     mois pour un gain nul. */
  const encaisser = async (doc, montantBrut, mode) => {
    /* ENCAISSER, C'EST DIRE QUE L'ARGENT EST ARRIVÉ. Même clé que
       l'émission : qui ne peut pas émettre ne peut pas encaisser. */
    if (!peutEmettre) { onStatut("⚠️ Tu n'as pas le droit d'encaisser un document."); return; }
    const total = doc.total_ht || 0;
    const deja = doc.paye || 0;
    const reste = Math.max(0, total - deja);
    const verse = Math.max(0, parseInt(montantBrut) || 0);

    if (verse <= 0) { onStatut("Entre le montant versé."); return; }

    /* Tout d'un coup et rien avant : l'ancien chemin. */
    if (deja === 0 && verse >= reste) { changerStatut(doc, "payee", mode); return; }

    const apres = deja + verse;
    const solde = apres >= total;
    /* LA CLÉ ANTI-DOUBLON EST LE MONTANT DÉJÀ PAYÉ.

       Première version : un calcul compliqué mêlant un compteur et une
       division. Il ne garantissait rien. Ce qui marche est plus simple —
       tant que la facture n'a pas été mise à jour, `deja` ne bouge pas,
       donc recliquer après une coupure retombe sur LA MÊME clé et la base
       refuse le doublon. Une fois la mise à jour passée, `deja` a changé
       et le versement suivant a naturellement sa propre clé. */
    const rang = String(deja);

    const r = await encaisserVersement({
      doc, produits, boutiqueId: boutiqueActive.id, monNom, modePaiement: mode,
      montant: verse, dejaPaye: deja, rang,
    });

    if (!r.ok) { onStatut(`❌ Versement non enregistré (${r.err}). Rien n'a changé, recommence.`); return; }
    if (r.deja) { onStatut("Ce versement était déjà enregistré."); charger(); return; }

    /* L'argent est entré : on met la facture à jour APRÈS. Si cette
       écriture rate, l'argent reste compté dans la recette (il est bien
       dans le tiroir) et le commerçant le voit encore comme dû — gênant,
       mais jamais de l'argent perdu. */
    const { error } = await supabase.from("documents")
      .update({ paye: apres, statut: solde ? "payee" : "partielle" })
      .eq("id", doc.id);

    if (error) {
      onStatut(`⚠️ ${fmt(verse)} est bien entré dans la recette, mais ${doc.numero} est resté marqué impayé. Reviens dessus.`);
    } else {
      onStatut(solde
        ? `✅ ${doc.numero} soldé. ${fmt(verse)} entré dans la recette.`
        : `✅ ${fmt(verse)} reçu sur ${doc.numero}. Reste ${fmt(Math.max(0, total - apres))}.`);
    }
    onRefresh && onRefresh();
    charger();
  };

  // Transforme un document en un autre type (devis→facture/bon, bon→facture, facture→bon…)
  const convertir = async (doc, nouveauType) => {
    const numero = await prochainNumero(nouveauType);
    const statutInit = nouveauType === "facture" ? "impayee" : nouveauType === "bon_livraison" ? "a_livrer" : "en_attente";
    const { data: cree, error: errNouveau } = await supabase.from("documents").insert({
      boutique_id: boutiqueActive.id, type: nouveauType, numero,
      client: doc.client, client_phone: doc.client_phone,
      lignes: doc.lignes, remise: doc.remise, taux_tva: doc.taux_tva,
      total_ht: doc.total_ht, total_ttc: doc.total_ttc,
      statut: statutInit, date: today(), notes: doc.notes,
    }).select().single();
    if (errNouveau) {
      onStatut(`❌ La conversion a échoué (${errNouveau.message}). ${doc.numero} est resté tel quel.`);
      return;
    }
    // On marque la source comme traitée. Si ce marquage échoue, le devis
    // reste « en attente » et peut être converti une seconde fois : deux
    // factures pour une seule vente, avec deux numéros différents.
    if (doc.type === "devis") {
      const { error: errSource } = await supabase.from("documents").update({ statut: "accepte" }).eq("id", doc.id);
      if (errSource) {
        onStatut(`⚠️ ${LIBELLE_DOC[nouveauType]} ${numero} bien créé, MAIS ${doc.numero} est resté « en attente » (${errSource.message}). Ne le reconvertis pas, tu aurais deux documents pour une seule vente.`);
        setType(nouveauType); charger();
        return;
      }
    }
    /* LE STOCK NE SORT QU'UNE FOIS DANS LA VIE D'UNE VENTE.

       Le stock part au moment où un bon de livraison existe pour cette
       marchandise. Transformer un devis OU un bon de vente en bon de
       livraison le fait donc sortir — c'est le cas que le patron décrit.
       Repartir d'un bon de livraison vers un bon de vente, en revanche,
       ne le ressort pas : la marchandise est déjà partie, et la resortir
       la ferait baisser deux fois.

       L'index unique de la migration 51 ne protège pas ce cas : le document
       créé ici a un nouvel id, donc un nouveau numéro d'opération. C'est
       cette règle-ci qui protège, pas la base. */
    let messageConv = `✅ ${LIBELLE_DOC[doc.type]} → ${LIBELLE_DOC[nouveauType].toLowerCase()} ${numero}.`;
    if (SORT_LE_STOCK.includes(nouveauType) && !SORT_LE_STOCK.includes(doc.type)) {
      /* ON NE RELIT PAS LE DOCUMENT POUR LE RETROUVER : l'insertion le
         rend. La relecture pouvait rater — réseau, filtre — et alors aucun
         stock ne bougeait pendant que le message annonçait la conversion
         réussie. Un défaut de la même famille que ceux corrigés aujourd'hui,
         introduit en les corrigeant. Sans relecture, le cas n'existe plus. */
      if (cree) {
        const r = await sortirStockDocument({ doc: cree, produits, boutiqueId: boutiqueActive.id, monNom });
        messageConv = direStock(r, LIBELLE_DOC[nouveauType], numero);
        if (r.ok && !r.rien) onRefresh && onRefresh();
      } else {
        messageConv = `⚠️ ${LIBELLE_DOC[nouveauType]} ${numero} créé, mais le stock n'a PAS pu être sorti (document introuvable juste après sa création). Corrige le stock à la main.`;
      }
    }
    onStatut(messageConv);
    setType(nouveauType);
    charger();
  };

  const supprimer = async (doc) => {
    // Conformité fiscale : une facture émise ne se supprime pas (numérotation
    // ininterrompue) — elle s'annule par un avoir ou se marque annulée.
    if (doc.type === "facture") {
      onStatut("⚠️ Un bon de vente ne peut pas être supprimé (numérotation continue). Marque-le annulé ou fais un avoir.");
      return;
    }
    const suivies = SORT_LE_STOCK.includes(doc.type) ? lignesSuivies(doc, produits) : [];
    const avertir = suivies.length
      ? ` Le stock sorti pour ce document (${suivies.map(x => `${x.ligne.qte}x ${x.ligne.nom}`).join(", ")}) sera rendu.`
      : "";
    if (!confirm(`Supprimer ${doc.numero} ?${avertir}`)) return;
    const { error } = await supabase.from("documents").delete().eq("id", doc.id);
    if (error) { onStatut(`❌ ${doc.numero} n'a pas été supprimé (${error.message}). Il est toujours là.`); return; }

    /* LE STOCK REVIENT APRÈS la suppression, jamais avant : si la
       suppression rate, le document existe encore et son stock doit rester
       sorti. L'inverse rendrait du stock pour un document toujours vivant. */
    if (suivies.length) {
      const r = await rendreStockDocument({ doc, produits });
      onRefresh && onRefresh();
      onStatut(r.ok
        ? `🗑️ ${doc.numero} supprimé, stock rendu.`
        : `⚠️ ${doc.numero} supprimé, MAIS le stock n'a pas pu être rendu pour : ${r.rates.join(", ")}. Corrige-le à la main.`);
    }
    charger();
  };

  /* UNE SEULE TABLE DES STATUTS. Le badge de ligne et les compteurs du haut
     doivent dire le même mot avec la même couleur : deux copies dériveraient
     au premier ajout de statut, et « Impayée » en rouge d'un côté se lirait
     « impayee » en gris de l'autre. */
  const badgeStatut = (s) => {
    const map = STATUTS[s] || { c: C.muted, t: s };
    return <span style={{ background: map.c + "22", color: map.c, border: `1px solid ${map.c}55`, borderRadius: 12, padding: "2px 8px", fontSize: 11, fontWeight: "bold" }}>{map.t}</span>;
  };
  const LIBELLE_STATUT = Object.fromEntries(Object.entries(STATUTS).map(([k, v]) => [k, v.t.toUpperCase()]));
  const COULEUR_STATUT = (s) => (STATUTS[s] || { c: C.muted }).c;

  const docsFiltres = docs.filter(d => d.type === type);

  /* CE QUI N'EST PAS ENCORE RENTRÉ. Une facture payée ne demande rien ;
     une impayée, si. On ne somme donc que celles-là — un total « toutes
     factures confondues » ne dit rien à personne. */
  const compteurs = useMemo(() => {
    const statuts = {};
    let restant = 0;
    docsFiltres.forEach(d => {
      const st = d.statut || "—";
      statuts[st] = (statuts[st] || 0) + 1;
      /* CE QUI RESTE À RENTRER, pas le total brassé. Sur une facture
         partiellement réglée, l'argent déjà reçu n'est plus à attendre :
         le compter deux fois ferait croire à une créance qui n'existe
         plus, et le patron relancerait un client qui a déjà payé. */
      if (st === "partielle") restant += Math.max(0, (d.total_ttc || 0) - (d.paye || 0));
      else if (st === "impayee" || st === "a_livrer" || st === "en_attente") restant += d.total_ttc || 0;
    });
    return { statuts, restant };
  }, [docsFiltres]);

  return (
    <div style={{ padding: "0 12px 12px" }}>
      {scanOuvert && <Scanner onScan={onScan} onClose={() => setScanOuvert(false)} />}
      {catalogueOuvert && (
        <CatalogueArticles
          produits={produits} vignettes={vignettes}
          avecVoix={avecVoix} chargerVoix={chargerVoix}
          panier={lignes}
          onAjouter={ajouterProduit}
          onFermer={() => setCatalogueOuvert(false)}
        />
      )}

      {/* COMMENT LE CLIENT A-T-IL PAYÉ ? Voir le commentaire sur aEncaisser :
          supposer « espèces » fait mentir la clôture de caisse. */}
      {aEncaisser && (
        <div onClick={() => setAEncaisser(null)}
             style={{ position: "fixed", inset: 0, background: "#000a", zIndex: 60,
                      display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
          <div onClick={(e) => e.stopPropagation()}
               style={{ ...styleCarte(), width: "100%", maxWidth: 420, margin: 0,
                        borderRadius: "14px 14px 0 0", padding: 16 }}>
            <div style={{ fontSize: 13, fontWeight: "bold", color: C.text, marginBottom: 4 }}>
              {aEncaisser.numero} — {fmt(aEncaisser.total_ht || 0)}
            </div>
            {/* COMBIEN IL DONNE AUJOURD'HUI.

                Pré-rempli avec le reste à payer : le cas courant reste de
                tout régler, et il ne doit coûter aucune frappe de plus.
                Mais le champ est modifiable — un client qui donne la
                moitié n'a plus à choisir entre « impayée » et « payée ». */}
            {(() => {
              const total = aEncaisser.total_ht || 0;
              const deja = aEncaisser.paye || 0;
              const reste = Math.max(0, total - deja);
              return (
                <>
                  {deja > 0 && (
                    <div style={{ fontSize: 11, color: C.muted, marginBottom: 8 }}>
                      Déjà versé {fmt(deja)} · reste <strong style={{ color: C.red }}>{fmt(reste)}</strong>
                    </div>
                  )}
                  <input type="number" inputMode="numeric" value={versement}
                    onChange={e => setVersement(e.target.value)}
                    aria-label="Montant versé aujourd'hui"
                    style={{ width: "100%", boxSizing: "border-box", padding: "10px 11px",
                      background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 8,
                      color: C.text, fontSize: 15, fontWeight: "bold", marginBottom: 4 }} />
                  <div style={{ fontSize: 11, color: C.muted, marginBottom: 12 }}>
                    {(parseInt(versement) || 0) >= reste
                      ? "Soldé. Comment le client a-t-il payé ?"
                      : `Acompte · restera ${fmt(Math.max(0, reste - (parseInt(versement) || 0)))} à payer. Comment a-t-il payé ?`}
                  </div>
                </>
              );
            })()}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {MODES_PAIEMENT.map(m => (
                <button key={m.id} type="button"
                  onClick={() => { const d = aEncaisser; const v = versement; setAEncaisser(null); encaisser(d, v, m.id); }}
                  style={{ flex: "1 1 30%", padding: "10px 4px", borderRadius: 8, fontSize: 11,
                           fontWeight: "bold", cursor: "pointer", display: "flex", alignItems: "center",
                           justifyContent: "center", gap: 4, border: `1px solid ${m.color}`,
                           background: m.color + "22", color: m.color }}>
                  <span style={{ width: 8, height: 8, borderRadius: 999, background: m.color, flexShrink: 0 }} />
                  {m.label}
                </button>
              ))}
            </div>
            <button type="button" onClick={() => setAEncaisser(null)}
              style={{ width: "100%", marginTop: 10, padding: 9, borderRadius: 8, fontSize: 12,
                       border: `1px solid ${C.border}`, background: "transparent", color: C.muted,
                       cursor: "pointer" }}>Annuler</button>
          </div>
        </div>
      )}
      {/* SÉLECTEUR TYPE */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6, marginBottom: 12 }}>
        {TYPES.map(ty => (
          <button key={ty.id} onClick={() => { setType(ty.id); setCreation(false); }}
            style={{ padding: "9px 4px", borderRadius: 8, fontSize: 12, fontWeight: "bold", cursor: "pointer",
              border: `1px solid ${type === ty.id ? C.green : C.border}`, background: type === ty.id ? C.green + "22" : "transparent", color: type === ty.id ? C.green : C.muted }}>
            <Icone nom={ty.icone} taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />
            {ty.label}
          </button>
        ))}
      </div>

      {estGlobal && (
        <div style={{ background: C.surface, borderRadius: 8, border: `1px solid ${C.border}`, padding: 10, marginBottom: 10, fontSize: 12, color: C.muted }}>
          <Icone nom="boutique" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />
          Vue d'ensemble de tes boutiques. Pour créer ou encaisser, choisis la boutique en haut.
        </div>
      )}

      {estGlobal ? null : !creation ? (
        <button onClick={() => setCreation(true)}
          style={{ width: "100%", padding: 12, background: C.green, color: C.bg, border: "none", borderRadius: 10, fontWeight: "bold", fontSize: 14, cursor: "pointer", marginBottom: 12 }}>
          <Icone nom="ajouter" taille={16} style={{ verticalAlign: -3, marginRight: 6 }} />
          Nouveau {LIBELLE_DOC[type].toLowerCase()}
        </button>
      ) : (
        <div style={{ ...styleCarte(), padding: 14, marginBottom: 12 }}>
          <div style={{ color: C.muted, fontWeight: "bold", fontSize: 11, marginBottom: 10 }}>NOUVEAU {LIBELLE_DOC[type]}</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 10 }}>
            <ClientSelect value={client} clients={clientsConnus} style={inp}
              placeholder="Client (choisir ou taper)"
              onChange={v => { setClient(v); const k = clientsConnus.find(c => (c.noms || [c.nom]).some(n => normNom(n) === normNom(v))); if (k && k.phone) setClientPhone(k.phone); }}
              onPhone={p => setClientPhone(p)} />
            <input value={clientPhone} onChange={e => setClientPhone(e.target.value)} placeholder="Téléphone" type="tel" style={inp} />
          </div>

          {/* LE MEME ECRAN DE CHOIX QUE LA SAISIE DE VENTE.

              Ce commentaire disait « le même que l'écran de vente ». Il a
              cessé d'être vrai le 18 déc. 2026, quand la vente est passée au
              grand catalogue en photos : ici restait le petit menu déroulant.
              Le patron l'a vu le 21 déc. 2026 — « bon des ventes, c'est
              différent de l'écran saisie de vente ». Deux écrans pour le même
              geste, c'est deux apprentissages pour celui qui ne lit pas.
              Le catalogue RESTE OUVERT : un bon porte plusieurs lignes, et la
              barre du bas compte au fur et à mesure. */}
          <div style={{ display: "flex", gap: 6, marginBottom: 6, alignItems: "flex-start" }}>
            <button type="button" onClick={() => setCatalogueOuvert(true)}
              style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 9,
                background: C.surface, border: `1px solid ${lignes.length ? C.green + "88" : C.border}`,
                borderRadius: 10, padding: "9px 11px", cursor: "pointer", textAlign: "left" }}>
              <span style={{ color: C.muted, display: "inline-flex", flexShrink: 0 }}><Icone nom="recherche" taille={16} /></span>
              <span style={{ flex: 1, minWidth: 0, fontSize: 14, color: C.muted,
                overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                Choisir des articles
              </span>
              {lignes.length > 0 && (
                <span style={{ color: C.green, fontSize: 11, fontWeight: "bold", flexShrink: 0 }}>
                  {lignes.length} ligne{lignes.length > 1 ? "s" : ""}
                </span>
              )}
            </button>
            <button type="button" onClick={() => setScanOuvert(true)} aria-label="Scanner un code-barres"
              style={{ background: C.blue + "18", color: C.blue, border: `1px solid ${C.blue}44`, borderRadius: 10, padding: "9px 11px", cursor: "pointer", display: "inline-flex", alignItems: "center" }}>
              <Icone nom="photo" taille={18} />
            </button>
          </div>
          <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
            <input value={libreNom} onChange={e => setLibreNom(e.target.value)} placeholder="… ou une désignation libre (transport, main d'œuvre…)"
              onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); ajouterLibre(); } }} style={{ ...inp, flex: 1 }} />
            <button type="button" onClick={ajouterLibre} aria-label="Ajouter la désignation libre"
              style={{ padding: "0 14px", background: C.green + "22", color: C.green, border: `1px solid ${C.green}55`, borderRadius: 8, fontWeight: "bold", cursor: "pointer", display: "inline-flex", alignItems: "center" }}>
              <Icone nom="ajouter" taille={16} />
            </button>
          </div>

          {/* Lignes */}
          {lignes.map((l, i) => (
            <div key={i} style={{ padding: "6px 0", borderBottom: `1px solid ${C.border}`, fontSize: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                <span style={{ color: C.text, flex: 1 }}>{l.nom}</span>
                <input type="number" inputMode="numeric" value={l.qte} onChange={e => majQte(i, e.target.value)} aria-label={`Quantité de ${l.nom}`}
                  style={{ ...inp, width: 52, padding: "4px 6px", textAlign: "center" }} />
                <input type="number" inputMode="numeric" value={l.pu} onChange={e => majPu(i, e.target.value)} aria-label={`Prix unitaire de ${l.nom}`}
                  style={{ ...inp, width: 76, padding: "4px 6px", textAlign: "right" }} />
                <button onClick={() => setLignes(prev => prev.filter((_, j) => j !== i))} aria-label={`Retirer ${l.nom}`} style={{ background: C.red + "22", color: C.red, border: "none", borderRadius: 8, padding: "8px 11px", cursor: "pointer", fontSize: 13 }}><Icone nom="fermer" taille={16} /></button>
              </div>
              {/* L'ALERTE SOUS LA LIGNE QU'ELLE CONCERNE, là où le doigt
                  vient de taper. Un message en bas de l'écran arriverait
                  après que le commerçant est passé à l'article suivant. */}
              {alertePrix(l) && (
                <div style={{ marginTop: 5, padding: "6px 8px", borderRadius: 6,
                  background: C.red + "18", color: C.red, fontSize: 11, fontWeight: 600 }}>
                  <Icone nom="alerte" taille={12} style={{ verticalAlign: -2, marginRight: 5 }} />
                  {alertePrix(l)}
                </div>
              )}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 3 }}>
                <span style={{ color: C.muted }}>{l.qte} × {fmt(l.pu)} = <strong style={{ color: C.text }}>{fmt(l.qte * l.pu)}</strong></span>
                {l.aPaliers && (
                  <span style={{ display: "flex", gap: 5, alignItems: "center" }}>
                    <select value={l.mode} onChange={e => majMode(i, e.target.value)} aria-label={`Tarif de ${l.nom}`}
                      style={{ padding: "3px 5px", background: C.surface, border: `1px solid ${C.border}`, borderRadius: 6, color: C.text, fontSize: 11 }}>
                      <option value="auto">Auto (quantité)</option>
                      {TARIFS.map(tr => <option key={tr.id} value={tr.id}>{tr.label}</option>)}
                      {l.mode === "manuel" && <option value="manuel">Manuel</option>}
                    </select>
                    <span style={{ fontSize: 11, fontWeight: "bold", color: l.mode === "manuel" ? C.yellow : C.blue, background: (l.mode === "manuel" ? C.yellow : C.blue) + "18", borderRadius: 8, padding: "1px 6px" }}>
                      {l.mode === "manuel" ? "prix manuel" : labelPalier(l.palier)}
                    </span>
                  </span>
                )}
              </div>
            </div>
          ))}

          {/* Remise + totaux */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 10 }}>
            <span style={{ color: C.muted, fontSize: 12 }}>Remise (F)</span>
            <input type="number" value={remise} onChange={e => setRemise(e.target.value)} placeholder="0" style={{ ...inp, width: 90, textAlign: "right" }} />
          </div>
          {/* QUELLE TAXE. Visible seulement s'il y a un choix à faire :
              une boutique qui n'a qu'un taux n'a pas à voir un menu d'un
              seul élément. */}
          {taxes.filter(t => t.actif !== false).length > 0 && (
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 10 }}>
              <span style={{ color: C.muted, fontSize: 12 }}>Taxe</span>
              <select value={taxeId} onChange={e => setTaxeId(e.target.value)}
                aria-label="Taxe appliquée au document"
                style={{ ...inp, width: 170 }}>
                <option value="">
                  {taxeChoisie ? `Par défaut — ${taxeChoisie.libelle}` : "Aucune"}
                </option>
                {taxes.filter(t => t.actif !== false).map(t => (
                  <option key={t.id} value={t.id}>{t.libelle} ({t.taux} %)</option>
                ))}
              </select>
            </div>
          )}
          <div style={{ textAlign: "right", fontSize: 12, color: C.muted, marginTop: 6 }}>
            {calc.rabais > 0 && `${calc.libelleTaxe} : -${fmt(calc.rabais)} · `}
            HT : {fmt(ht)}{calc.taux > 0 ? ` · ${calc.libelleTaxe} ${calc.taux}% : ${fmt(tvaF)}` : ""}
          </div>
          <div style={{ textAlign: "right", fontSize: 16, fontWeight: "bold", color: C.green, marginTop: 2 }}>TOTAL : {fmt(ttc)}</div>

          {type === "devis" && (
            <input type="date" value={validite} onChange={e => setValidite(e.target.value)} title="Valable jusqu'au" style={{ ...inp, marginTop: 10 }} />
          )}
          <textarea value={notes} onChange={e => setNotes(e.target.value)} placeholder="Notes (optionnel)" rows={2} style={{ ...inp, marginTop: 8, resize: "vertical" }} />

          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <button onClick={enregistrer} disabled={enCours} style={{ flex: 1, padding: 11, background: enCours ? C.muted : C.green, color: C.bg, border: "none", borderRadius: 8, fontWeight: "bold", cursor: "pointer" }}>
              {enCours ? "..." : <><Icone nom="imprimer" taille={15} style={{ verticalAlign: -3, marginRight: 6 }} />Créer + imprimer</>}
            </button>
            <button onClick={() => { reset(); setCreation(false); }} style={{ padding: "11px 16px", background: C.surface2, color: C.muted, border: `1px solid ${C.border}`, borderRadius: 8, cursor: "pointer" }}>Annuler</button>
          </div>
        </div>
      )}

      {/* LES COMPTEURS AVANT LA LISTE.

          Le concurrent affiche au-dessus de chaque liste : combien au total,
          combien réglés, combien impayés, et le reste à payer. Le patron a
          le chiffre AVANT d'ouvrir quoi que ce soit. Ici, le montant qui
          compte n'est pas le total facturé mais CE QUI N'EST PAS ENCORE
          RENTRÉ : c'est le seul qui change une décision. */}
      <BandeCompteurs
        tuiles={[
          { libelle: "TOTAL", valeur: docsFiltres.length, couleur: C.text },
          ...Object.entries(compteurs.statuts).map(([st, n]) => ({
            libelle: LIBELLE_STATUT[st] || st, valeur: n, couleur: COULEUR_STATUT(st),
          })),
        ]}
        montant={compteurs.restant > 0 ? fmt(compteurs.restant) : null}
        libelleMontant="Pas encore encaissé" />

      {/* LISTE */}
      <div style={{ ...styleCarte(), padding: 14 }}>
        <div style={{ color: C.muted, fontWeight: "bold", fontSize: 11, marginBottom: 10 }}>{PLURIEL_DOC[type]} ({docsFiltres.length})</div>
        {docsFiltres.length === 0 && <div style={{ color: C.muted, fontSize: 12, fontStyle: "italic" }}>Aucun document{estGlobal ? "." : ". Crée le premier ci-dessus."}</div>}
        {docsFiltres.map(d => (
          <div key={d.id} style={{ padding: "10px 0", borderBottom: `1px solid ${C.border}` }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <div>
                <div style={{ color: C.text, fontSize: 13, fontWeight: "bold" }}>{d.numero} · {d.client}</div>
                <div style={{ color: C.muted, fontSize: 11 }}>{d.date} · {fmt(d.total_ttc)}</div>
                {/* Une liste mélangée sans le nom de la boutique est illisible :
                    on voit une facture impayée sans savoir où elle est. */}
                {estGlobal && (
                  <div style={{ color: C.muted, fontSize: 11, marginTop: 2 }}>
                    <Icone nom="boutique" taille={11} style={{ verticalAlign: -2, marginRight: 4 }} />
                    {nomsBoutiques[String(d.boutique_id)] || "Boutique"}
                  </div>
                )}
              </div>
              {badgeStatut(d.statut)}
            </div>
            {!estGlobal && <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <Icone nom="documents" taille={13} style={{ verticalAlign: -2, marginRight: 4 }} />
              <button onClick={() => ouvrir(d)} style={act(C.blue)}> PDF</button>
              <button onClick={async () => {
                /* L'image d'abord. Là où le téléphone ne sait pas partager
                   un fichier — ordinateur, vieux navigateur — on retombe
                   sur le message texte : le commerçant n'est jamais bloqué. */
                const r = await partagerDocumentImage(d, boutique, texteDocument(d, boutique), onStatut);
                if (r === PAS_DE_PARTAGE) envoyerDocumentWhatsApp(d, boutique);
              <Icone nom="whatsapp" taille={13} style={{ verticalAlign: -2, marginRight: 4 }} />
              }} style={act("#25D366")}> WhatsApp</button>
              <Icone nom="sms" taille={13} style={{ verticalAlign: -2, marginRight: 4 }} />
              <button onClick={() => envoyerDocumentSMS(d, boutique)} style={act(C.yellow)}> SMS</button>
              {/* TRANSFORMATIONS */}
              {d.type === "devis" && (
                <>
                  <button onClick={() => convertir(d, "facture")} style={act(C.green)}>→ {t("facture")}</button>
                  <button onClick={() => convertir(d, "bon_livraison")} style={act(C.purple)}>→ {t("bon_livr")}</button>
                  {d.statut === "en_attente" && <button onClick={() => changerStatut(d, "refuse")} style={act(C.red)}>Refuser</button>}
                </>
              )}
              {d.type === "bon_livraison" && (
                <>
                  <button onClick={() => convertir(d, "facture")} style={act(C.green)}>→ {t("facture")}</button>
                  {d.statut === "a_livrer" && <button onClick={() => changerStatut(d, "livre")} style={act(C.green)}><Icone nom="valide" taille={12} style={{ verticalAlign: -2, marginRight: 3 }} />{t("livre_statut")}</button>}
                </>
              )}
              {d.type === "facture" && (
                <>
                  <button onClick={() => convertir(d, "bon_livraison")} style={act(C.purple)}>→ {t("bon_livr")}</button>
                  {(d.statut === "impayee" || d.statut === "partielle") && <button
                    aria-label={`Encaisser ${d.numero}`}
                    onClick={() => { setVersement(String(Math.max(0, (d.total_ht || 0) - (d.paye || 0)))); setAEncaisser(d); }} style={act(C.green)}><Icone nom="valide" taille={12} style={{ verticalAlign: -2, marginRight: 3 }} />{t("payee")}</button>}
                </>
              )}
              <button aria-label="Supprimer ce document" title="Supprimer ce document" onClick={() => supprimer(d)} style={act(C.red)}><Icone nom="supprimer" taille={16} /></button>
            </div>}
          </div>
        ))}
      </div>
    </div>
  );
}

const inp = { width: "100%", padding: "9px 12px", background: "var(--surface2)", border: "1px solid var(--border)", borderRadius: 12, color: "var(--text)", fontSize: 13, boxSizing: "border-box", outline: "none" };
const act = (c) => ({ background: c + "22", color: c, border: `1px solid ${c}44`, padding: "5px 10px", borderRadius: 6, fontSize: 11, fontWeight: "bold", cursor: "pointer" });

/* Les statuts, une fois pour toutes. C.* est lu à l'appel et non au
   chargement du fichier, pour que le changement de thème suive. */
const STATUTS = {
  get en_attente() { return { c: C.yellow, t: "En attente" }; },
  get accepte() { return { c: C.green, t: "Accepté" }; },
  get refuse() { return { c: C.red, t: "Refusé" }; },
  get impayee() { return { c: C.red, t: "Impayée" }; },
  get partielle() { return { c: C.orange, t: "Partielle" }; },
  get payee() { return { c: C.green, t: "Payée" }; },
  get a_livrer() { return { c: C.yellow, t: "À livrer" }; },
  get livre() { return { c: C.green, t: "Livré" }; },
};


