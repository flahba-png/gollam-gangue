import { useState, useEffect, useCallback, useMemo } from "react";
import ClientSelect from "./ClientSelect";
import CatalogueArticles from "./CatalogueArticles";
import Scanner from "./Scanner";
import { TARIFS, labelPalier, aDesPaliers, palierAuto, prixDuPalier, tarifsEffectifs } from "../tarifs";
import { sortirStockDocument, rendreStockDocument, lignesSuivies, encaisserDocument, encaisserVersement, lignesEnRupture } from "../operations";
import { C, fmt, today , styleCarte, MODES_PAIEMENT, R, TAILLES, OMBRE} from "../theme";
import { escImage } from "../securite";
import { estIndisponible } from "../fallback";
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

export default function Documents({ produits, taxes = [], vignettes = {}, avecVoix, chargerVoix, boutiqueActive, boutique, boutiqueIds = null, nomsBoutiques = {}, tranches = [], credits = [], historique = [], clientsExtra = [], monNom = "", onStatut, onRefresh, prefill, onPrefillDone, voirPrixAchat = false, peutEmettre = true, boutiquesDuCompte = [], vueGlobale = false, onChoisirBoutique }) {
  const TYPES = [
    { id: "devis", label: t("devis"), icone: "devis" },
    { id: "facture", label: t("facture"), icone: "recu" }, // identifiant "facture" conservé en base
    { id: "bon_livraison", label: t("bon_livr"), icone: "livraison" },
  ];
  /* ══════════════════════════════════════════════════════════════
     DEUX QUESTIONS, DEUX ÉTATS — 24 décembre 2026.

     « Il faut avoir une colonne de filtrage par un bon de livraison,
     un bon de devis, un bon de vente. »

     Il me l'a dit trois fois, et je ne l'avais pas entendu. Pire : à
     ma question, je l'ai poussé vers un filtre par date.

     LA RAISON DU MALENTENDU EST DANS LE CODE. `type` servait à DEUX
     choses à la fois : ce que je m'apprête à CRÉER, et ce que
     j'affiche dans la LISTE. Tant que c'est le même état, il ne peut
     pas exister de vue « tous les documents » — les onglets forcent à
     en choisir un. Et c'est précisément ce qui lui manquait : voir
     ses devis, ses bons de vente et ses bons de livraison ENSEMBLE,
     comme le logiciel qu'il m'a montré.

     `type` reste la question « qu'est-ce que je crée ? ».
     `filtreType` répond à « qu'est-ce que je regarde ? », et lui peut
     valoir « tout ». */
  const [type, setType] = useState("facture");
  const [filtreType, setFiltreType] = useState("");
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
  /* CE QU'ON S'APPRÊTE À VENDRE SANS L'AVOIR. `null` = pas de question
     en cours ; un tableau = l'écran d'avertissement est ouvert. */
  const [rupturesAConfirmer, setRupturesAConfirmer] = useState(null);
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
  useCouche("ruptures", !!rupturesAConfirmer, () => setRupturesAConfirmer(null));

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

  /* ══════════════════════════════════════════════════════════════
     POURQUOI UN OBJET ET UN `=== true` — 24 décembre 2026.

     Première version : `enregistrer(confirmeSansStock = false)`, et le
     bouton écrit `onClick={enregistrer}`. React passe alors
     L'ÉVÉNEMENT DU CLIC en premier argument : le drapeau valait un
     objet, donc toujours vrai, et le garde était sauté à chaque fois.
     Le bon partait exactement comme avant — j'avais écrit un contrôle
     que rien n'exécutait.

     Deux verrous plutôt qu'un, parce que ce piège se retend tout seul
     dès qu'on rebranche un bouton :
       · un OBJET nommé — un événement n'a pas de champ `sansStock` ;
       · un `=== true` — rien d'autre qu'un vrai booléen ne passe. */
  const enregistrer = async (options) => {
    const confirmeSansStock = options?.sansStock === true;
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
    /* ══════════════════════════════════════════════════════════════
       VENDRE CE QU'ON N'A PAS — 24 décembre 2026.

       « J'ai choisi un article en rupture et ça a passé. » Vrai : un
       bon de vente ne regardait le stock à aucun moment.

       POURQUOI AVERTIR ET NON REFUSER, alors qu'on refuse NET une vente
       sous le prix plancher ? Parce que les deux erreurs n'ont pas la
       même nature :

       · Une vente à perte est TOUJOURS fausse. Le coût est dans
         l'application, le calcul est certain, refuser ne bloque jamais
         une vente légitime.

       · Un stock à zéro est souvent faux DANS LA BASE, pas dans le
         magasin. Les 3 719 articles viennent d'un import, et un carton
         reçu le matin et pas encore saisi affiche zéro. Refuser net,
         c'est renvoyer un client alors que la marchandise est là.

       Et les conséquences ne se valent pas : un bon erroné se corrige,
       une vente perdue ne revient pas.

       MAIS CE N'EST PAS UN « OK » QU'ON TAPE PAR RÉFLEXE : l'écran
       nomme chaque article, le demandé et le disponible, et le bouton
       dit « Créer quand même ». Et ça laisse une trace au journal :
       une tolérance sans trace est une porte sans serrure.

       LE BON DE LIVRAISON NE PASSE PAS PAR LÀ : il sort la marchandise
       pour de bon, donc `retirerDuStock` le refuse net, et c'est
       justement là que le stock ne ment plus. */
    /* CALCULÉ UNE SEULE FOIS, ICI. La première version le recalculait
       plus bas pour le journal — après `reset()`, qui vide les lignes.
       Ça marchait par accident (la fermeture garde l'ancienne valeur),
       et un accident n'est pas une garantie : il suffit d'extraire ce
       bloc dans une fonction pour que le journal se mette à écrire des
       listes vides, sans que rien n'échoue. */
    const manquants = lignesEnRupture(lignes, produits);
    if (!confirmeSansStock && manquants.length > 0) {
      setRupturesAConfirmer(manquants);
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
    const ecrire = (num, avecVendeur = true) => supabase.from("documents").insert({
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
      /* QUI A FAIT CE DOCUMENT — 24 décembre 2026.

         On écrit LE NOM, pas l'identifiant : un bon peut être réimprimé
         des mois plus tard, et si l'employé a quitté la boutique un
         `user_id` ne dira plus rien à personne. Même choix que les
         mouvements de stock, qui enregistrent déjà `monNom`. */
      ...(avecVendeur && monNom ? { vendeur: monNom } : {}),
    }).select().single();

    let num = numero;
    let { data, error } = await ecrire(num);

    if (error?.code === "23505") {
      const autre = await prochainNumero(type);
      if (autre) { num = autre; ({ data, error } = await ecrire(num)); }
    }

    /* SI LA COLONNE N'EXISTE PAS ENCORE, ON ÉCRIT SANS ELLE.

       La migration 68 s'applique à la main dans Supabase. Entre le
       déploiement du code et ce clic, perdre le NOM du vendeur est
       regrettable ; perdre LA VENTE serait grave. On réessaie donc
       une fois sans le champ, et on le dit. */
    if (error && estIndisponible(error)) {
      ({ data, error } = await ecrire(num, false));
      if (!error) onStatut("⚠️ Vente enregistrée, mais le nom du vendeur n'a pas pu être gardé (migration 68 pas encore appliquée).");
    }

    setEnCours(false);
    if (error) {
      onStatut(`❌ ${LIBELLE_DOC[type]} NON enregistré (${error.message}). Rien n'a été écrit — réessaie.`);
      return;
    }
    reset(); setCreation(false);

    /* ══════════════════════════════════════════════════════════════
       LA TRACE DU DÉPASSEMENT.

       Une tolérance sans trace est une porte sans serrure : si vendre
       à découvert ne laisse rien derrière, plus personne ne saurait
       dire qui l'a fait ni combien de fois. Le patron doit pouvoir
       ouvrir son journal et le voir.

       APRÈS L'ÉCRITURE DU DOCUMENT, et dans un `try` muet : la vente
       est faite et validée, elle ne doit pas échouer parce qu'une
       table d'audit est absente ou refusée. On garde la trace quand
       on peut, on ne perd jamais la vente. */
    if (confirmeSansStock && data) {
      try {
        if (manquants.length > 0) {
          await supabase.from("journal_audit").insert({
            boutique_id: boutiqueActive.id,
            proprietaire_id: boutiqueActive.proprietaire_id || null,
            user_nom: monNom,
            action: "vente_sans_stock",
            details: {
              document: num, type,
              lignes: manquants.map(m => ({ nom: m.nom, demande: m.demande, dispo: m.dispo })),
            },
          });
        }
      } catch { /* journal absent : la vente reste faite */ }
    }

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

  /* ══════════════════════════════════════════════════════════════
     CHAQUE DOCUMENT APPARTIENT À SA BOUTIQUE — 24 décembre 2026.

     « Pourquoi quand on filtre, on n'a pas l'icône de l'œil ?
     Surtout les boutiques. »

     J'avais caché l'œil en vue globale, et ma raison était réelle :
     ces actions lisaient toutes `boutiqueActive`, qui vaut alors un
     objet FABRIQUÉ (« Toutes les boutiques »). Imprimer aurait sorti
     un en-tête inventé ; convertir aurait créé le papier dans le
     vide.

     Mais cacher l'œil soignait le symptôme. LE VRAI DÉFAUT est que
     ces fonctions demandaient « quelle boutique est affichée ? » au
     lieu de « à quelle boutique ce papier appartient-il ? ». Les deux
     questions ont la même réponse dans une boutique — c'est pour ça
     que le défaut ne se voyait pas — et des réponses différentes dès
     qu'on regarde tout.

     On lit donc le document lui-même. Et ça corrige au passage un
     défaut qui existait AVANT la vue globale. */
  const boutiqueDe = (d) =>
    (boutiquesDuCompte || []).find(b => String(b.id) === String(d?.boutique_id)) || boutique;

  const ouvrir = (d) => imprimerDocument(d, boutiqueDe(d), { partager: partagerImage(d) });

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
      const r = await encaisserDocument({ doc, produits, boutiqueId: doc.boutique_id || boutiqueActive.id, monNom, modePaiement: mode });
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
      /* LA BOUTIQUE DU PAPIER D'ORIGINE, pas celle qu'on regarde :
         un devis de KLA devient un bon de vente DE KLA. */
      boutique_id: doc.boutique_id || boutiqueActive.id, type: nouveauType, numero,
      client: doc.client, client_phone: doc.client_phone,
      lignes: doc.lignes, remise: doc.remise, taux_tva: doc.taux_tva,
      total_ht: doc.total_ht, total_ttc: doc.total_ttc,
      statut: statutInit, date: today(), notes: doc.notes,
      /* LE VENDEUR SUIT LE PAPIER. Convertir un devis en bon de vente
         ne change pas qui a fait l'affaire : on recopie le nom
         d'origine, et on ne met le sien que si la source n'en avait
         pas (documents d'avant la migration 68). */
      ...(doc.vendeur || monNom ? { vendeur: doc.vendeur || monNom } : {}),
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

  /* QUELLE CARTE A SES ACTIONS DÉPLIÉES — 24 déc. 2026.

     UNE SEULE À LA FOIS, volontairement. Tout déplier rendrait la grille
     aussi haute qu'avant, et c'est précisément ce qu'on corrige. */
  const [actionsDe, setActionsDe] = useState(null);

  /* ON GARDE L'IDENTIFIANT, PAS L'OBJET. Après un encaissement, la
     liste se recharge et l'objet qu'on aurait mis de côté montrerait
     encore l'ancien montant — on relit donc le document à chaque
     rendu. */
  const docVu = useMemo(() => docs.find(x => x.id === actionsDe) || null, [docs, actionsDe]);
  useCouche("document", !!docVu, () => setActionsDe(null));

  /* ══════════════════════════════════════════════════════════════
     LA BARRE DE FILTRES — 24 décembre 2026.

     Le patron, en décrivant le logiciel qu'il remplace : « boutique,
     clients, état, statut, et le bouton filtrer même. »

     Jusqu'ici cette liste n'avait AUCUN filtre : seulement l'onglet du
     type. Avec 1 658 documents comme chez eux, c'est inutilisable — et
     lui en aura autant.

     CE QU'ON FAIT ET CE QU'ON NE FAIT PAS, chaque fois pour une raison :

     · CLIENT et STATUT : ajoutés. Ce sont les deux questions qu'on se
       pose devant une pile de papiers — « qui me doit ? » et « lesquels
       ne sont pas payés ? ».

     · BOUTIQUE : PAS ICI. Gollam a déjà le choix du lieu en haut de
       l'écran, et il change TOUT — stock, caisse, crédits. Un second
       sélecteur sur cet écran seul créerait le piège qu'ils ont : une
       liste filtrée sur une boutique pendant que la caisse en montre
       une autre. Ce serait copier leur défaut, pas leur idée.

     · « ÉTAT » séparé de « STATUT » : PAS NON PLUS. Chez eux un papier
       porte deux marques (PAYÉE et VALIDÉE). Un document Gollam n'a
       qu'un statut : pas d'étape de validation. Afficher deux menus
       dont un ne filtrerait rien serait mentir sur l'application.

     · LE BOUTON « FILTRER » : PAS DE BOUTON. On filtre pendant qu'on
       choisit. Un bouton ajoute un geste et une attente pour un
       résultat qu'on peut montrer tout de suite — et sur un téléphone
       au bord de réseau, « j'ai cliqué, rien ne vient » est la plainte
       qu'on entend le plus.
     ══════════════════════════════════════════════════════════════ */
  const [filtreClient, setFiltreClient] = useState("");
  const [filtreStatut, setFiltreStatut] = useState("");
  const [filtrePeriode, setFiltrePeriode] = useState("");

  const duType = useMemo(() => docs.filter(d => filtreType === "" || d.type === filtreType), [docs, filtreType]);

  /* LES CLIENTS QUI ONT VRAIMENT UN PAPIER DE CE TYPE. Lister tout le
     carnet d'adresses donnerait des choix qui ne ramènent rien. */
  const clientsDuType = useMemo(() => {
    const vus = new Set();
    for (const d of duType) if (d.client) vus.add(d.client);
    return [...vus].sort((a, b) => a.localeCompare(b, "fr"));
  }, [duType]);

  /* TOUS LES STATUTS POSSIBLES DE CE TYPE — corrigé le 24 déc. 2026.

     Première version : je ne listais que les statuts PRÉSENTS dans les
     données. Le patron l'a vu tout de suite — « en attente » manquait,
     parce qu'aucun de ses bons n'est dans cet état aujourd'hui.

     C'ÉTAIT FAUX, et d'une manière traître. Un menu qui change de
     contenu selon les données n'apprend jamais ce que le logiciel sait
     faire : on ne découvre « En attente » que le jour où il y en a
     un — c'est-à-dire trop tard pour aller le chercher. Un filtre
     vide qui dit « aucun document » est une RÉPONSE ; un choix absent
     est un mystère.

     La liste vient donc du type de papier, pas du contenu. */
  /* QUAND ON REGARDE TOUT, ON PROPOSE TOUT. Sinon le menu des
     statuts serait vide sur « tous les types », et on croirait qu'il
     est cassé. L'union garde l'ordre de déclaration et ne répète
     rien. */
  const statutsDuType = filtreType === ""
    ? [...new Set(Object.values(STATUTS_PAR_TYPE).flat())]
    : (STATUTS_PAR_TYPE[filtreType] || []);

  /* `boutiquesDuType` a été retirée le 24 déc. 2026. Elle servait à un
     filtre LOCAL par boutique ; ce menu pilote maintenant le choix de
     boutique de l'application, donc la liste vient du compte, pas des
     documents affichés. */
  const filtreActif = filtreClient !== "" || filtreStatut !== "" || filtrePeriode !== "";

  const docsFiltres = useMemo(() => duType.filter(d =>
    (filtreClient === "" || d.client === filtreClient) &&
    (filtreStatut === "" || d.statut === filtreStatut) &&
    (filtrePeriode === "" || dansLaPeriode(d.date, filtrePeriode))
  ), [duType, filtreClient, filtreStatut, filtrePeriode]);

  /* UN FILTRE QUI SURVIT À UN CHANGEMENT D'ONGLET EST UN PIÈGE : on
     revient sur « Devis », la liste est vide, et on croit avoir perdu
     ses documents. On remet donc tout à zéro en changeant de type. */
  useEffect(() => {
    setFiltreClient(""); setFiltreStatut(""); setFiltrePeriode("");
  }, [filtreType]);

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
      {/* ══════════════════════════════════════════════════════════
          « CES ARTICLES NE SONT PAS EN STOCK » — 24 décembre 2026.

          IL NOMME CHAQUE ARTICLE, le demandé et le disponible. Un
          « stock insuffisant » global laisserait chercher lequel sur
          douze lignes, et on finit par cliquer sans regarder.

          DEUX BOUTONS QUI NE SE RESSEMBLENT PAS. « Corriger » est
          plein et vert, « Créer quand même » est discret : le geste
          facile est celui qui protège. Et le texte dit ce qu'il fait,
          jamais « OK » — on tape OK par réflexe, on ne tape pas
          « Créer quand même » par réflexe. */}
      {/* ══════════════════════════════════════════════════════════
          L'ÉCRAN DU DOCUMENT — 24 décembre 2026.

          « Tu dois ouvrir un autre écran avec le petit œil là. »

          J'avais d'abord déplié un panneau SOUS la carte. Mais déplier
          n'est pas visionner : la carte s'allongeait, poussait ses
          voisines, et on lisait le contenu d'un document par le trou
          d'une vignette de 220 px. Le patron voulait une PORTE, et une
          porte donne sur une pièce.

          Ici, le document occupe l'écran : les articles tiennent sur
          toute la largeur, les noms ne se coupent plus, et les actions
          sont en bas, là où le pouce arrive.

          LE FOND NOIR SE FERME AU CLIC, et le bouton retour du
          téléphone aussi (`useCouche`) — sinon on quitterait Gollam en
          croyant fermer une fiche.
          ══════════════════════════════════════════════════════════ */}
      {docVu && (
        <>
          <div onClick={() => setActionsDe(null)}
            style={{ position: "fixed", inset: 0, zIndex: 200, background: "rgba(0,0,0,0.5)" }} />
          <div role="dialog" aria-modal="true" aria-label={`Document ${docVu.numero}`}
            style={{
              position: "fixed", bottom: 0, left: "50%", transform: "translateX(-50%)",
              width: "100%", maxWidth: 480, zIndex: 201, padding: "0 10px 10px",
              boxSizing: "border-box",
            }}>
            <div style={{
              background: C.surface, borderRadius: `${R.carte}px ${R.carte}px 0 0`,
              boxShadow: OMBRE.douce, maxHeight: "88vh", overflowY: "auto",
              paddingBottom: "calc(10px + var(--marge-bas))",
            }}>

              {/* L'EN-TÊTE, collé en haut quand on fait défiler une
                  longue liste d'articles : on sait toujours quel
                  papier on regarde. */}
              <div style={{
                position: "sticky", top: 0, zIndex: 1, background: C.surface,
                padding: "12px 14px 10px", borderBottom: `1px solid ${C.border}`,
              }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ color: C.muted, fontSize: 11, fontWeight: 600 }}>
                      <Icone nom={ICONE_TYPE(docVu.type)} taille={11} style={{ verticalAlign: -2, marginRight: 4 }} />
                      {NOM_TYPE(docVu.type, t)} · {docVu.numero}
                    </div>
                    <div style={{ color: C.text, fontSize: TAILLES.moyen, fontWeight: 800, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis" }}>
                      {docVu.client}
                    </div>
                  </div>
                  <button type="button" onClick={() => setActionsDe(null)} aria-label="Fermer"
                    style={{ ...oeil, width: 34, height: 34 }}>
                    <Icone nom="fermer" taille={15} />
                  </button>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
                  {badgeStatut(docVu.statut)}
                  <span style={{ color: C.muted, fontSize: 11 }}>
                    <Icone nom="date" taille={11} style={{ verticalAlign: -2, marginRight: 3 }} />{docVu.date}
                  </span>
                  {docVu.vendeur && (
                    <span style={{ color: C.muted, fontSize: 11 }}>
                      <Icone nom="profil" taille={11} style={{ verticalAlign: -2, marginRight: 3 }} />{docVu.vendeur}
                    </span>
                  )}
                  {docVu.client_phone && (
                    <span style={{ color: C.muted, fontSize: 11 }}>
                      <Icone nom="appeler" taille={11} style={{ verticalAlign: -2, marginRight: 3 }} />{docVu.client_phone}
                    </span>
                  )}
                  {/* EN VUE GLOBALE, DIRE DE QUELLE BOUTIQUE IL SORT :
                      cinq boutiques mélangées, un bon de vente seul à
                      l'écran, et plus rien ne dit d'où il vient. */}
                  {estGlobal && (
                    <span style={{ color: C.muted, fontSize: 11 }}>
                      <Icone nom="boutique" taille={11} style={{ verticalAlign: -2, marginRight: 3 }} />
                      {nomsBoutiques[String(docVu.boutique_id)] || "Boutique"}
                    </span>
                  )}
                </div>
              </div>

              {/* LES ARTICLES — la raison d'ouvrir. */}
              <div style={{ padding: "10px 14px 0" }}>
                {(docVu.lignes || []).length === 0
                  ? <div style={{ color: C.muted, fontSize: 12 }}>Aucun article dans ce document.</div>
                  : (docVu.lignes || []).map((l, i) => (
                      <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "7px 0", borderBottom: `1px solid ${C.border}` }}>
                        <span style={{ color: C.text, fontSize: 12, fontWeight: 600, minWidth: 0 }}>
                          {l.nom}
                          <span style={{ display: "block", color: C.muted, fontSize: 11, fontWeight: 400, marginTop: 1 }}>
                            {l.qte} × {fmt(l.pu)}
                          </span>
                        </span>
                        <span style={{ color: C.text, fontSize: 12, fontWeight: 700, whiteSpace: "nowrap", flexShrink: 0 }}>
                          {fmt((l.qte || 0) * (l.pu || 0))}
                        </span>
                      </div>
                    ))}

                {(docVu.remise || 0) > 0 && (
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "7px 0", color: C.orange, fontSize: 12, fontWeight: 600 }}>
                    <span>Remise</span><span>− {fmt(docVu.remise)}</span>
                  </div>
                )}
                <div style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "9px 0", borderTop: `2px solid ${C.border}`, marginTop: 2 }}>
                  <span style={{ color: C.text, fontSize: 13, fontWeight: 800 }}>TOTAL</span>
                  <span style={{ color: COULEUR_STATUT(docVu.statut), fontSize: TAILLES.gros, fontWeight: 800 }}>{fmt(docVu.total_ttc)}</span>
                </div>
                {(docVu.paye || 0) > 0 && (
                  <>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 10, paddingBottom: 4 }}>
                      <span style={{ color: C.muted, fontSize: 12 }}>Déjà encaissé</span>
                      <span style={{ color: C.green, fontSize: 12, fontWeight: 700 }}>{fmt(docVu.paye)}</span>
                    </div>
                    {(docVu.total_ttc || 0) - (docVu.paye || 0) > 0 && (
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, paddingBottom: 4 }}>
                        <span style={{ color: C.muted, fontSize: 12 }}>Reste à payer</span>
                        <span style={{ color: C.orange, fontSize: 12, fontWeight: 800 }}>{fmt((docVu.total_ttc || 0) - (docVu.paye || 0))}</span>
                      </div>
                    )}
                  </>
                )}
                {docVu.notes && (
                  <div style={{ color: C.muted, fontSize: 11, marginTop: 8, paddingTop: 8, borderTop: `1px solid ${C.border}`, whiteSpace: "pre-wrap" }}>{docVu.notes}</div>
                )}
              </div>

              {/* LES ACTIONS, EN BAS : le pouce y arrive sans se
                  déplacer, et on les lit APRÈS avoir vu le contenu. */}
              <div style={{ padding: "12px 14px 0" }}>
                {docVu.type === "bon_livraison" && docVu.statut === "a_livrer" && (
                  <button onClick={() => changerStatut(docVu, "livre")} style={{ ...principal(C.green), marginTop: 0, marginBottom: 8 }}>
                    <Icone nom="valide" taille={14} style={{ verticalAlign: -3, marginRight: 5 }} />{t("livre_statut")}
                  </button>
                )}
                {docVu.type === "facture" && (docVu.statut === "impayee" || docVu.statut === "partielle") && (
                  <button aria-label={`Encaisser ${docVu.numero}`}
                    onClick={() => { setVersement(String(Math.max(0, (docVu.total_ht || 0) - (docVu.paye || 0)))); setAEncaisser(docVu); }}
                    style={{ ...principal(C.green), marginTop: 0, marginBottom: 8 }}>
                    <Icone nom="valide" taille={14} style={{ verticalAlign: -3, marginRight: 5 }} />{t("payee")}
                  </button>
                )}
                <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                  <button onClick={() => ouvrir(docVu)} style={act(C.text)} aria-label={`Ouvrir le PDF de ${docVu.numero}`}>
                    <Icone nom="imprimer" taille={14} style={{ verticalAlign: -3, marginRight: 3 }} />PDF
                  </button>
                  <button style={act(C.green)} aria-label={`Envoyer ${docVu.numero} par WhatsApp`}
                    onClick={async () => {
                      /* L'image d'abord. Là où le téléphone ne sait pas
                         partager un fichier — ordinateur, vieux navigateur —
                         on retombe sur le message texte : le commerçant
                         n'est jamais bloqué. */
                      const r = await partagerDocumentImage(docVu, boutiqueDe(docVu), texteDocument(docVu, boutiqueDe(docVu)), onStatut);
                      if (r === PAS_DE_PARTAGE) envoyerDocumentWhatsApp(docVu, boutiqueDe(docVu));
                    }}>
                    <Icone nom="whatsapp" taille={14} style={{ verticalAlign: -3, marginRight: 3 }} />WhatsApp
                  </button>
                  <button onClick={() => envoyerDocumentSMS(docVu, boutiqueDe(docVu))} style={act(C.text)} aria-label={`Envoyer ${docVu.numero} par SMS`}>
                    <Icone nom="sms" taille={14} style={{ verticalAlign: -3, marginRight: 3 }} />SMS
                  </button>
                  {docVu.type === "devis" && (
                    <>
                      <button onClick={() => convertir(docVu, "facture")} style={act(C.text)}>→ {t("facture")}</button>
                      <button onClick={() => convertir(docVu, "bon_livraison")} style={act(C.text)}>→ {t("bon_livr")}</button>
                      {docVu.statut === "en_attente" && <button onClick={() => changerStatut(docVu, "refuse")} style={act(C.red)}>Refuser</button>}
                    </>
                  )}
                  {docVu.type === "bon_livraison" && (
                    <button onClick={() => convertir(docVu, "facture")} style={act(C.text)}>→ {t("facture")}</button>
                  )}
                  {docVu.type === "facture" && (
                    <button onClick={() => convertir(docVu, "bon_livraison")} style={act(C.text)}>→ {t("bon_livr")}</button>
                  )}
                  <button aria-label={`Supprimer ${docVu.numero}`} title="Supprimer ce document"
                    onClick={() => supprimer(docVu)} style={act(C.red)}>
                    <Icone nom="supprimer" taille={14} style={{ verticalAlign: -3, marginRight: 3 }} />Supprimer
                  </button>
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {rupturesAConfirmer && (
        <>
          <div onClick={() => setRupturesAConfirmer(null)}
            style={{ position: "fixed", inset: 0, zIndex: 200, background: "rgba(0,0,0,0.5)" }} />
          <div role="dialog" aria-modal="true" aria-label="Articles en rupture"
            style={{ position: "fixed", bottom: "calc(60px + var(--marge-bas))", left: "50%", transform: "translateX(-50%)",
              width: "100%", maxWidth: 440, zIndex: 201, padding: "0 12px", boxSizing: "border-box" }}>
            <div style={{ background: C.surface, borderRadius: R.carte, padding: 14, boxShadow: OMBRE.douce, maxHeight: "70vh", overflowY: "auto" }}>
              <div style={{ color: C.orange, fontWeight: 800, fontSize: TAILLES.texte, marginBottom: 4 }}>
                <Icone nom="alerte" taille={15} style={{ verticalAlign: -3, marginRight: 6 }} />
                Pas assez en stock
              </div>
              <div style={{ color: C.muted, fontSize: 12, marginBottom: 10 }}>
                Vérifie que la marchandise est bien là. Le stock peut être en retard sur la réalité.
              </div>

              {rupturesAConfirmer.map(m => (
                <div key={m.nom} style={{ display: "flex", justifyContent: "space-between", gap: 10,
                  padding: "7px 0", borderBottom: `1px solid ${C.border}` }}>
                  <span style={{ color: C.text, fontSize: 12, fontWeight: 700, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {m.nom}
                  </span>
                  <span style={{ color: C.muted, fontSize: 12, whiteSpace: "nowrap" }}>
                    demandé <b style={{ color: C.orange }}>{m.demande}</b> · dispo <b style={{ color: m.dispo <= 0 ? C.red : C.text }}>{m.dispo}</b>
                  </span>
                </div>
              ))}

              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 14 }}>
                <button onClick={() => setRupturesAConfirmer(null)}
                  style={{ width: "100%", minHeight: 44, background: C.green, color: "#fff", border: "none",
                    borderRadius: 10, fontSize: 14, fontWeight: 700, cursor: "pointer" }}>
                  Corriger les quantités
                </button>
                <button onClick={() => { setRupturesAConfirmer(null); enregistrer({ sansStock: true }); }}
                  style={{ width: "100%", minHeight: 44, background: "transparent", color: C.muted,
                    border: `1px solid ${C.border}`, borderRadius: 10, fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
                  Créer quand même
                </button>
              </div>
            </div>
          </div>
        </>
      )}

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
        {/* L'ONGLET RÈGLE LES DEUX D'UN COUP : il dit ce qu'on regarde
            ET ce qu'on créera. C'est le geste de tous les jours, il ne
            doit pas en demander deux. La colonne de filtrage, elle,
            peut élargir à « tous les types » — ce qu'un onglet ne sait
            pas dire. */}
        {TYPES.map(ty => (
          <button key={ty.id} onClick={() => { setType(ty.id); setFiltreType(ty.id); setCreation(false); }}
            style={{ padding: "9px 4px", borderRadius: 8, fontSize: 12, fontWeight: "bold", cursor: "pointer",
              border: `1px solid ${filtreType === ty.id ? C.green : C.border}`, background: filtreType === ty.id ? C.green + "22" : "transparent", color: filtreType === ty.id ? C.green : C.muted }}>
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
            <button onClick={() => enregistrer()} disabled={enCours} style={{ flex: 1, padding: 11, background: enCours ? C.muted : C.green, color: C.bg, border: "none", borderRadius: 8, fontWeight: "bold", cursor: "pointer" }}>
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
        <div style={{ color: C.muted, fontWeight: "bold", fontSize: 11, marginBottom: 10 }}>
          {filtreType === "" ? "TOUS LES DOCUMENTS" : PLURIEL_DOC[filtreType]} ({docsFiltres.length}{filtreActif ? ` sur ${duType.length}` : ""})
        </div>

{/* ══════════════════════════════════════════════════════
            LA BOUTIQUE — 24 déc. 2026, corrigé après trois rappels.

            Je l'avais d'abord refusée, puis cachée derrière la vue
            « toutes les boutiques ». Le patron ne la voyait donc
            jamais depuis sa boutique, et il avait raison de le
            redire : un superviseur veut changer de boutique SANS
            quitter la liste qu'il consulte.

            MA RÉSERVE ÉTAIT BONNE, MA SOLUTION MAUVAISE. Un filtre
            LOCAL aurait montré les documents d'une boutique pendant
            que la caisse en affichait une autre — deux écrans qui
            se contredisent, c'est ainsi qu'on se trompe de caisse.

            Alors ce menu ne filtre pas : IL PILOTE LE MÊME CHOIX
            QUE LE SÉLECTEUR DU HAUT. Un seul lieu de vérité, tous
            les écrans d'accord, et le geste est là où il le
            cherchait.

            RÉSERVÉ AU PATRON ET AUX GÉRANTS : App ne passe la liste
            qu'à eux. Un vendeur n'a rien à faire dans les documents
            d'une autre boutique.

            ET IL EST HORS DE LA BARRE DE FILTRES, exprès. Je l'y
            avais mis ; la barre se cache sous deux documents, donc
            en basculant sur une boutique vide le menu disparaissait
            AVEC elle — plus moyen de revenir depuis cet écran. Un
            moyen de naviguer ne doit jamais dépendre de ce qu'il y
            a à voir une fois arrivé. */}
        {boutiquesDuCompte.length > 1 && onChoisirBoutique && (
          <select
            value={vueGlobale ? "*" : String(boutiqueActive?.id || "")}
            onChange={e => {
              const v = e.target.value;
              onChoisirBoutique(v === "*" ? "*" : boutiquesDuCompte.find(b => String(b.id) === v));
            }}
            aria-label="Choisir la boutique" style={menuFiltre}>
            <option value="*">Toutes les boutiques</option>
            {boutiquesDuCompte.map(b => (
              <option key={b.id} value={String(b.id)}>{b.nom}</option>
            ))}
          </select>
        )}


        {/* LA BARRE DE FILTRES, dès DEUX documents.

            Je l'avais cachée sous cinq, en me disant qu'en dessous on
            voit toute la liste d'un coup. Mauvais calcul : le patron a
            ouvert l'onglet Devis et la barre avait disparu. Un outil
            qui apparaît et s'évanouit selon le nombre de lignes ne
            s'apprend pas — on ne sait jamais s'il existe.

            En dessous de deux, il n'y a rien à filtrer : là, c'est une
            vraie raison, pas une estimation de ce qui encombre. */}
        {docs.length >= 2 && (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
            {/* ══════════════════════════════════════════════════════
                LA COLONNE DU TYPE, DEMANDÉE TROIS FOIS.

                « Il faut avoir une colonne de filtrage par un bon de
                livraison, un bon de devis, un bon de vente. »

                Elle vient EN PREMIER parce que c'est la question la
                plus large : de quelle sorte de papier je parle. Les
                trois autres menus la précisent.

                ELLE SAIT DIRE « TOUS », ce que les onglets ne savent
                pas faire — et c'est tout l'intérêt : voir ses devis,
                ses bons de vente et ses bons de livraison ensemble.

                `docs.length` et non `duType.length` : sinon, en se
                filtrant sur un type qui n'a qu'un document, la barre
                disparaîtrait et on ne pourrait plus revenir à
                « tous ». Un filtre qui s'efface lui-même enferme. */}
            <select value={filtreType}
              onChange={e => {
                const v = e.target.value;
                setFiltreType(v);
                /* Choisir un type dit AUSSI ce qu'on créera ensuite.
                   « Tous » ne dit rien là-dessus : on garde le
                   dernier choix pour le bouton « Nouveau ». */
                if (v !== "") setType(v);
              }}
              aria-label="Filtrer par type de document" style={menuFiltre}>
              <option value="">Tous les types</option>
              {TYPES.map(ty => <option key={ty.id} value={ty.id}>{ty.label}</option>)}
            </select>

            <select value={filtreClient} onChange={e => setFiltreClient(e.target.value)}
              aria-label="Filtrer par client" style={menuFiltre}>
              <option value="">Tous les clients</option>
              {clientsDuType.map(c => <option key={c} value={c}>{c}</option>)}
            </select>

            <select value={filtreStatut} onChange={e => setFiltreStatut(e.target.value)}
              aria-label="Filtrer par statut" style={menuFiltre}>
              <option value="">Tous les statuts</option>
              {statutsDuType.map(st => <option key={st} value={st}>{LIBELLE_STATUT[st] || st}</option>)}
            </select>

            {/* ══════════════════════════════════════════════════════
                LA PÉRIODE, À LA PLACE DE « L'ÉTAT » — 24 déc. 2026.

                « Je crois que tu as mélangé les filtres des statuts et
                les états. »

                Il avait raison, et c'était pire qu'un mélange : mes
                deux menus disaient LA MÊME CHOSE. Sur l'onglet Bon de
                vente, « statut » proposait IMPAYÉE / PARTIELLE /
                PAYÉE, et « état » proposait Soldé / Partiellement
                payé / Rien encaissé. Deux commandes, un seul
                renseignement.

                Le type du document, lui, vit dans les trois onglets du
                haut — on l'y laisse : deux façons de choisir la même
                chose, et on ne sait plus laquelle on a touchée.

                Reste ce qui manquait vraiment avec 1 658 papiers :
                QUAND. */}
            <select value={filtrePeriode} onChange={e => setFiltrePeriode(e.target.value)}
              aria-label="Filtrer par période" style={menuFiltre}>
              <option value="">Toutes les dates</option>
              {Object.entries(LIBELLE_PERIODE).map(([k, lib]) => <option key={k} value={k}>{lib}</option>)}
            </select>

            {/* « RÉINITIALISER » N'APPARAÎT QUE S'IL Y A QUELQUE CHOSE À
                REMETTRE À ZÉRO. Un bouton toujours visible qui ne fait
                rien neuf fois sur dix finit par ne plus être lu. */}
            {filtreActif && (
              <button onClick={() => { setFiltreClient(""); setFiltreStatut(""); setFiltrePeriode(""); }}
                style={{ minHeight: 36, padding: "0 12px", background: "transparent",
                  border: `1px solid ${C.border}`, borderRadius: R.bouton,
                  color: C.muted, fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                <Icone nom="restaurer" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />
                Réinitialiser
              </button>
            )}
          </div>
        )}

        {docsFiltres.length === 0 && (
          <div style={{ color: C.muted, fontSize: 12, fontStyle: "italic" }}>
            {/* QUAND UN FILTRE CACHE TOUT, ON LE DIT. Sinon le commerçant
                croit que ses documents ont disparu. */}
            {filtreActif ? "Aucun document ne correspond à ce filtre." : `Aucun document${estGlobal ? "." : ". Crée le premier ci-dessus."}`}
          </div>
        )}
        {/* ══════════════════════════════════════════════════════════
            DES CARTES, PAS UNE LISTE — 24 décembre 2026

            Demandé par le patron après avoir regardé le logiciel qu'il
            veut remplacer : « leur liste de factures en carte avec le
            logo de l'entreprise tamponné sur chacune, avec les
            informations — si c'est livré, si c'est en attente. »

            CE QUE ÇA CHANGE VRAIMENT, et ce n'est pas que du style : la
            première question devant un document n'est jamais « quel
            numéro ? », c'est « est-ce que c'est payé ? ». Le statut
            passe donc en tête et colore le bord de la carte. On le
            trouve d'un coup d'œil sur vingt cartes, ce qu'une liste de
            lignes grises ne permet pas.

            UNE COLONNE SUR TÉLÉPHONE. `minmax(250px, 1fr)` donne une
            seule colonne sous 520 px : deux cartes côte à côte sur un
            écran de 375 px tasseraient le texte sous la limite de
            lisibilité de 11 px qu'on s'impose partout. L'écran large,
            lui, en met trois ou quatre.
            ══════════════════════════════════════════════════════════ */}
        {/* 220 px, PAS 190 — 24 décembre 2026. « La carte est plus
            rectangulaire que le tien. » Elle l'est de deux façons à la
            fois : plus large ici, et moins haute depuis que les quatre
            boutons sont passés derrière l'œil. */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 8 }}>
        {docsFiltres.map(d => (
          <div key={d.id} style={{
            position: "relative", overflow: "hidden",
            borderRadius: R.carte, padding: 10,
            /* ══════════════════════════════════════════════════════
               LA CARTE ENTIÈRE PORTE LE STATUT — 24 décembre 2026.

               Deuxième passe, après que le patron a comparé au logiciel
               qu'il remplace : « le statut du document, c'est par
               couleur DE LA CARTE. Si c'est un devis, blanc ; si c'est
               impayé, rouge. »

               Un liseré sur le côté se repère ; un fond se repère
               SANS CHERCHER. Sur vingt cartes, on voit le bloc rouge
               avant d'avoir lu un seul mot.

               UNE TEINTE, PAS UN APLAT. `+ "14"` est une couche à 8 %
               d'opacité : assez pour que la carte soit rouge, assez peu
               pour que le texte noir reste net dessus. Un aplat saturé
               obligerait à écrire en blanc, et le montant deviendrait
               moins lisible qu'avant — on aurait embelli en abîmant.

               ET LE MOT RESTE ÉCRIT. La couleur ne porte jamais
               l'information toute seule : « Impayée » est dans le badge.
               Quelqu'un qui confond le rouge et le vert — c'est un homme
               sur douze — lit quand même sa carte.
               ══════════════════════════════════════════════════════ */
            background: teinteStatut(d.statut),
            border: `1px solid ${COULEUR_STATUT(d.statut)}55`,
          }}>
            {/* ── LE FILIGRANE ──────────────────────────────────────
                LE LOGO DE SA BOUTIQUE, JAMAIS CELUI DE GOLLAM. Le
                document appartient à son entreprise ; notre marque n'a
                rien à faire dessus. Même règle que receipt.js, où un
                commerçant sans logo voyait la marque de son logiciel
                s'imprimer à la place de la sienne.

                ET IL NE DOIT JAMAIS GÊNER LA LECTURE : très pâle,
                derrière le texte, et `pointerEvents: none` pour qu'il
                n'avale pas les clics sur les boutons. Un tampon qui
                rend un montant difficile à lire est un défaut, pas une
                décoration. */}
            {/* LE TAMPON EST À DROITE, PAS AU MILIEU — 24 déc. 2026, 4ᵉ passe.

                Centré derrière le texte, il fallait le descendre à 10 %
                pour qu'il ne gêne pas : on le voyait à peine. Le
                concurrent le pose à DROITE, là où le texte ne va pas,
                et il peut donc être franc.

                C'est la bonne solution, et elle est plus simple :
                le problème n'était pas l'opacité, c'était la place. */}
            <div aria-hidden="true" style={{
              /* LA TAILLE DU TAMPON — 24 décembre 2026, réglé en direct
                 dans la page avec le patron : « le logo en arrière-plan
                 est trop petit ».

                 TROIS CHOSES LE BRIDAIENT, et j'en voyais une seule :

                 1. LA LARGEUR, pas la hauteur. Son logo est CARRÉ
                    (240×240) : avec `objectFit: contain`, c'est le côté
                    le plus court qui décide. À 46 % de large, le logo ne
                    peignait que 136 px sur une carte de 228. Augmenter
                    la hauteur ne changeait rien — je l'ai essayé.

                 2. LE BOUTON PRINCIPAL. « Payée » occupait toute la
                    largeur en bas : le tampon y disparaissait derrière.
                    D'où `height: 78%` à l'époque — il vivait dans la
                    zone libre du haut.

                    CE N'EST PLUS VRAI DEPUIS LE SOIR MÊME : toutes les
                    actions sont passées derrière l'œil, la carte n'a
                    plus de gros bouton, et le tampon peut prendre
                    TOUTE la hauteur. Je l'ai laissée à 78 % par
                    inertie, et c'est ce qui le rognait : la boîte
                    faisait 145 de large pour 116 de haut, donc un logo
                    carré de 145 perdait sa tête et ses pieds.

                    LE BRIDAGE A CHANGÉ DE CÔTÉ en cours de route. Ma
                    note disait « c'est la largeur » ; depuis que la
                    carte a raccourci, c'était la hauteur. Un réglage
                    juste hier peut être faux aujourd'hui — mesurer
                    vaut mieux que se souvenir.

                 3. L'OPACITÉ, en dernier seulement. 30 % reste sous le
                    texte sans le gêner ; c'est le réglage le moins
                    important des trois, et c'était mon premier réflexe. */
              position: "absolute", top: 0, right: 0, bottom: 0, width: "70%",
              display: "flex", alignItems: "center", justifyContent: "center",
              pointerEvents: "none", opacity: 0.30, overflow: "hidden",
            }}>
              {/* EN VUE GLOBALE, LE TAMPON DIT LA BOUTIQUE DE LA LIGNE.

                 Sans ça, `boutique` vaut l'objet fabriqué « Toutes les
                 boutiques » : chaque carte portait « TOU », partout le
                 même, sans aucun sens. Un tampon identique sur tout
                 l'écran n'apprend rien — autant ne rien mettre.

                 Le logo appartient à la boutique active ; en global on
                 n'a que les noms, donc on tamponne les initiales de LA
                 boutique du document. Ce que le tampon dit reste vrai. */}
              {!estGlobal && escImage(boutique?.logo)
                ? <img src={escImage(boutique.logo)} alt=""
                    /* `translateX(5%)` le laisse mordre le bord droit :
                       un tampon posé à la main n'est jamais centré au
                       millimètre, et ça gagne de la place à gauche, là
                       où le texte doit rester lisible.

                       RAMENÉ DE 10 % À 5 % : à 10 %, seize pixels du
                       logo sortaient du cadre et étaient coupés pour
                       rien. On déborde encore, mais moins bêtement. */
                    style={{ width: "100%", height: "auto", objectFit: "contain", transform: "translateX(5%)" }} />
                : <span style={{ fontSize: 64, fontWeight: 900, color: C.text, letterSpacing: 1 }}>
                    {((estGlobal ? nomsBoutiques[String(d.boutique_id)] : boutique?.nom) || "").trim().slice(0, 3).toUpperCase() || "—"}
                  </span>}
            </div>

            <div style={{ position: "relative" }}>
            {/* ══════════════════════════════════════════════════════
                LA CARTE, 4ᵉ PASSE — 24 décembre 2026.

                Le patron m'a demandé de reconnaître que la carte du
                concurrent est plus propre que la mienne, et de
                travailler avec. Elle l'est, pour des raisons précises :

                1. SA HIÉRARCHIE EST JUSTE. Chez eux le NOM DU CLIENT
                   est le plus gros texte ; le numéro est pâle au-dessus.
                   On cherche un papier par son client, pas par son
                   numéro. Moi j'avais mis l'étiquette du TYPE en
                   couleur tout en haut — l'endroit le plus voyant —
                   pour une information qu'on connaît déjà, puisqu'on
                   est dans l'onglet de ce type.

                2. ILS ONT UNE SEULE ZONE CALME. Texte à gauche, logo à
                   droite, actions en bas. J'empilais une étiquette
                   colorée, un fond teinté, un badge et quatre boutons
                   de couleurs différentes : quatre choses qui se
                   disputaient l'attention.

                3. LEUR PASTILLE COLLE AU MONTANT. L'œil attrape le
                   chiffre et son état d'un seul coup, sans aller-retour.

                CE QU'ON GARDE DE NOTRE CÔTÉ, et pourquoi :

                · LE MOT DU STATUT reste écrit. Un homme sur douze
                  confond le rouge et le vert ; une pastille seule ne
                  lui dit rien.
                · LE TYPE reste sur la carte, mais en gris et en bas,
                  avec le numéro. Il sert quand on imprime ou qu'on
                  regarde la vue « toutes les boutiques » — pas assez
                  pour voler la première ligne.
                ══════════════════════════════════════════════════════ */}

            {/* LE NUMÉRO, pâle, au-dessus. */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 2 }}>
              <span style={{ color: C.muted, fontSize: 11, fontWeight: 600, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {d.numero}
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5, flexShrink: 0 }}>
                <span style={{ color: COULEUR_STATUT(d.statut), fontSize: TAILLES.moyen, fontWeight: 800, whiteSpace: "nowrap" }}>
                  {fmt(d.total_ttc)}
                </span>
                {/* LA PASTILLE COLLÉE AU MONTANT. Décorative : le mot est
                    écrit plus bas, donc un lecteur d'écran l'ignore. */}
                <span aria-hidden="true" style={{
                  width: 16, height: 16, borderRadius: 999, flexShrink: 0,
                  display: "inline-flex", alignItems: "center", justifyContent: "center",
                  background: COULEUR_STATUT(d.statut), color: "#fff",
                }}>
                  <Icone nom={ICONE_STATUT(d.statut)} taille={10} />
                </span>
              </span>
            </div>

            {/* LE CLIENT, LE PLUS GROS TEXTE DE LA CARTE. */}
            <div style={{ color: C.text, fontSize: TAILLES.texte + 2, fontWeight: 800, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", marginBottom: 4 }}>
              {d.client}
            </div>

            <div style={{ color: C.muted, fontSize: 11, marginBottom: 3 }}>
              <Icone nom="date" taille={11} style={{ verticalAlign: -2, marginRight: 5 }} />
              {d.date}
              <span style={{ margin: "0 6px", opacity: 0.5 }}>·</span>
              <Icone nom={ICONE_TYPE(d.type)} taille={11} style={{ verticalAlign: -2, marginRight: 4 }} />
              {NOM_TYPE(d.type, t)}
            </div>

            {/* QUI A VENDU. Affiché seulement s'il est renseigné : les
                documents d'avant la migration 68 n'ont pas ce champ, et
                une ligne « Vendeur : — » sur un papier remis au client
                ferait croire à une erreur. */}
            {d.vendeur && (
              <div style={{ color: C.muted, fontSize: 11, marginBottom: 3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                <Icone nom="profil" taille={11} style={{ verticalAlign: -2, marginRight: 5 }} />
                {d.vendeur}
              </div>
            )}

            {/* Une liste mélangée sans le nom de la boutique est illisible :
                on voit une facture impayée sans savoir où aller la régler. */}
            {estGlobal && (
              <div style={{ color: C.muted, fontSize: 11, marginBottom: 3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                <Icone nom="boutique" taille={11} style={{ verticalAlign: -2, marginRight: 5 }} />
                {nomsBoutiques[String(d.boutique_id)] || "Boutique"}
              </div>
            )}

            {/* CE QUI RESTE DÛ. Un total payé à moitié affiché seul fait
                croire que tout est rentré. */}
            {(d.paye || 0) > 0 && (d.total_ttc || 0) - (d.paye || 0) > 0 && (
              <div style={{ color: C.orange, fontSize: 11, fontWeight: 700, marginBottom: 3 }}>
                Reste {fmt((d.total_ttc || 0) - (d.paye || 0))}
              </div>
            )}

            {/* LE BADGE ET L'ŒIL SUR LA MÊME RANGÉE : l'œil ne coûte
                pas un millimètre de hauteur, et il tombe là où le
                pouce arrive déjà. */}
            <div style={{ marginTop: 5, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              {badgeStatut(d.statut)}
              {/* PLUS DE `!estGlobal` ICI : regarder un document est
                  précisément ce qu'un superviseur vient faire quand il
                  rassemble ses cinq boutiques. */}
              {(
                <button type="button" style={oeil}
                  aria-haspopup="dialog"
                  aria-label={`Voir le contenu de ${d.numero}`}
                  title="Voir les articles, imprimer, envoyer"
                  onClick={() => setActionsDe(d.id)}>
                  <Icone nom="oeil" taille={15} />
                </button>
              )}
            </div>

            {!estGlobal && <>
              {/* ══════════════════════════════════════════════════════
                  LA BARRE D'ACTIONS — refaite le 24 décembre 2026.

                  « Les boutons, tu n'as pas une autre façon ? Je vois
                  que c'est un peu vilain. » Il avait raison, et il y
                  avait une VRAIE CAUSE, pas seulement du goût :

                  DEUX ICÔNES ÉTAIENT POSÉES HORS DE LEURS BOUTONS. Une
                  icône WhatsApp se trouvait même À L'INTÉRIEUR du
                  gestionnaire de clic — du JSX évalué puis jeté — et
                  une icône SMS flottait entre deux boutons. Ce sont ces
                  symboles orphelins qu'il voyait traîner. Le défaut
                  était là avant les cartes ; les cartes l'ont rendu
                  visible.

                  ET ON ARRÊTE LES PASTILLES COLORÉES. Quatre pavés
                  rouge, vert, jaune, bleu qui se replient sur trois
                  rangées font un arc-en-ciel, pas une carte. Une barre
                  plate, séparée par un filet, l'icône qui porte la
                  couleur et le mot écrit dessous : c'est plus calme, et
                  surtout ça tient sur UNE rangée.

                  LE MOT RESTE SOUS CHAQUE ICÔNE. Une barre d'icônes
                  nues aurait été plus courte encore, et illisible
                  derrière un comptoir — leçon déjà apprise dans l'écran
                  Crédits.

                  44 px DE HAUT : c'est un bouton qu'on touche au pouce.
                  ══════════════════════════════════════════════════════ */}

              {/* ══════════════════════════════════════════════════════
                  L'ŒIL EST UNE PORTE SUR LE DOCUMENT, PAS UN TIROIR
                  À BOUTONS — 24 décembre 2026.

                  Première version : l'œil ouvrait cinq boutons et rien
                  d'autre. On ne savait toujours pas CE QU'IL Y A DANS
                  LE PAPIER. Le patron a redressé :

                  « Être la porte de visionnage de ce qui se trouve
                  dans le document. C'est-à-dire les articles qu'on a
                  sélectionnés, et si c'est à transformer pour faire
                  bon de livraison […] si ça envoie par WhatsApp […]
                  c'est pour dire que c'est payé, si ça peut imprimer.
                  PAS DEVANT ET ARRIÈRE. »

                  Donc : les articles d'abord — c'est la raison
                  d'ouvrir — puis TOUTES les actions au même endroit,
                  encaissement compris. La carte fermée ne porte plus
                  que ce qu'on vient lire : qui, combien, payé ou non.

                  CE QUE ÇA COÛTE, et il faut le dire : encaisser
                  demande un clic de plus qu'avant. J'avais gardé ce
                  bouton dehors pour cette raison ; « pas devant et
                  arrière » a tranché, et la règle du patron vaut mieux
                  qu'un demi-rangement. */}
            </>}
            </div>
          </div>
        ))}
        </div>
      </div>
    </div>
  );
}

const inp = { width: "100%", padding: "9px 12px", background: "var(--surface2)", border: "1px solid var(--border)", borderRadius: 12, color: "var(--text)", fontSize: 13, boxSizing: "border-box", outline: "none" };
/* L'ACTION PRINCIPALE : pleine largeur, pleine couleur, 44 px. */
const principal = (c) => ({
  width: "100%", minHeight: 44, marginTop: 8, background: c, color: "#fff",
  border: "none", borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: "pointer",
});


/* L'ŒIL : discret, mais 32 px de côté — c'est la plus petite cible
   qu'un pouce trouve du premier coup. Plus petit serait plus joli et
   raterait une fois sur trois. */
const oeil = {
  width: 32, height: 32, flexShrink: 0, display: "inline-flex",
  alignItems: "center", justifyContent: "center",
  background: "transparent", border: `1px solid ${C.border}`,
  borderRadius: 999, color: C.muted, cursor: "pointer", padding: 0,
};

/* TROIS COULEURS, PAS CINQ — 24 décembre 2026.

   Le panneau de l'œil était devenu un arc-en-ciel : PDF sombre,
   WhatsApp vert, SMS bleu, transformation violette, Supprimer rouge.
   C'est le défaut que j'avais moi-même écrit qu'il fallait éviter,
   dix lignes plus haut, en refaisant la barre.

   Maintenant : neutre pour ce qui est ordinaire, VERT pour WhatsApp
   (on le reconnaît à sa couleur avant de lire le mot), ROUGE pour
   Supprimer seulement. Une couleur qui sert à tout ne prévient de
   rien. */
const act = (c) => ({ background: c + "22", color: c, border: `1px solid ${c}44`, padding: "5px 10px", borderRadius: 6, fontSize: 11, fontWeight: "bold", cursor: "pointer" });

/* Les statuts, une fois pour toutes. C.* est lu à l'appel et non au
   chargement du fichier, pour que le changement de thème suive. */
/* LES STATUTS POSSIBLES DE CHAQUE TYPE DE PAPIER.

   Écrits ici une fois pour toutes, et PAS DÉDUITS DES DONNÉES : un
   menu qui ne montre que ce qui existe déjà n'apprend jamais ce que le
   logiciel sait faire. Un devis peut être refusé même si aucun ne l'a
   encore été.

   Un bon de livraison n'est jamais « impayé », une facture jamais « à
   livrer » : chaque type n'offre que ses propres états. */
const STATUTS_PAR_TYPE = {
  devis: ["en_attente", "accepte", "refuse"],
  facture: ["impayee", "partielle", "payee"],
  bon_livraison: ["a_livrer", "livre"],
};

/* ══════════════════════════════════════════════════════════════
   DANS QUELLE PÉRIODE TOMBE CE PAPIER — 24 décembre 2026.

   LA DATE EST STOCKÉE EN FRANÇAIS, « jj/mm/aaaa », pas en ISO. On ne
   peut donc pas la comparer comme du texte : « 01/12/2026 » est plus
   petit que « 02/01/2026 » caractère par caractère, alors que c'est
   onze mois plus tard. Il faut la découper.

   ON NE FAIT PAS CONFIANCE AU FORMAT. Les documents d'avant la
   normalisation des dates peuvent porter de l'ISO, et une saisie
   abîmée peut porter n'importe quoi. Une date qu'on ne sait pas lire
   est GARDÉE plutôt que jetée : filtrer sur « ce mois » ne doit pas
   faire disparaître un bon de vente en silence.

   LE MOIS DERNIER PASSE L'ANNÉE. En janvier, « le mois dernier » est
   décembre de l'année d'avant — d'où la soustraction sur un objet
   Date plutôt qu'un `mois - 1`. */
const dansLaPeriode = (dateFr, periode) => {
  if (!periode) return true;

  let a, m, j;
  const fr = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dateFr || "");
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateFr || "");
  if (fr) { j = +fr[1]; m = +fr[2]; a = +fr[3]; }
  else if (iso) { a = +iso[1]; m = +iso[2]; j = +iso[3]; }
  else return true;   // illisible : on la garde

  const maintenant = new Date();
  if (periode === "annee") return a === maintenant.getFullYear();
  if (periode === "mois") return a === maintenant.getFullYear() && m === maintenant.getMonth() + 1;
  if (periode === "mois_dernier") {
    const d = new Date(maintenant.getFullYear(), maintenant.getMonth() - 1, 1);
    return a === d.getFullYear() && m === d.getMonth() + 1;
  }
  if (periode === "semaine") {
    const le = new Date(a, m - 1, j);
    if (Number.isNaN(le.getTime())) return true;
    const ecart = (maintenant - le) / 86400000;
    return ecart >= -1 && ecart <= 7;
  }
  return true;
};

const LIBELLE_PERIODE = {
  semaine: "7 derniers jours",
  mois: "Ce mois-ci",
  mois_dernier: "Le mois dernier",
  annee: "Cette année",
};

/* UN MENU DE FILTRE. 36 px : on le touche au pouce. */
const menuFiltre = {
  minHeight: 36, maxWidth: 170, padding: "0 10px",
  background: "var(--surface2)", color: "var(--text)",
  border: "1px solid var(--border)", borderRadius: 10,
  fontSize: 12, fontWeight: 600, cursor: "pointer",
};

/* CE QUE DIT CHAQUE TYPE DE PAPIER.

   Les couleurs ne sont pas décoratives, elles rappellent le poids :
   le devis est gris (il n'engage rien), le bon de vente est vert (il
   réclame de l'argent), le bon de livraison est violet (la marchandise
   est sortie). Ce sont déjà les couleurs des boutons « → Bon de vente »
   et « → Bon livr. » : un geste et son résultat portent la même
   couleur. */
/* COULEUR_TYPE a été retirée ici le 24 déc. 2026 : l'étiquette du type
   était colorée et posée en tête de carte, c'est-à-dire à l'endroit le
   plus voyant, pour une information qu'on connaît déjà — on est dans
   l'onglet de ce type. Elle est maintenant en gris, en bas, avec la
   date. Ce qui mérite la couleur sur une carte, c'est le statut. */

/* LA PASTILLE COLLÉE AU MONTANT. Une coche quand c'est fini (payé,
   livré, accepté), une croix quand c'est refusé, un sablier quand ça
   attend encore. Elle ne remplace jamais le mot : elle le double. */
const ICONE_STATUT = (st) =>
  st === "payee" || st === "livre" || st === "accepte" ? "valide"
    : st === "refuse" ? "fermer"
      : "attente";

const ICONE_TYPE = (type) =>
  type === "devis" ? "devis" : type === "bon_livraison" ? "livraison" : "recu";

/* « facture » est l'identifiant conservé en base ; à l'écran le papier
   s'appelle un BON DE VENTE. Gollam n'imprime pas de facture homologuée
   DGI, et on ne laisse pas l'écran le laisser croire. */
const NOM_TYPE = (type, t) =>
  type === "devis" ? t("devis") : type === "bon_livraison" ? t("bon_livr") : t("facture");

/* LA TEINTE DE FOND D'UNE CARTE.

   UN DEVIS EN ATTENTE RESTE BLANC, et c'est l'exemple que le patron a
   donné lui-même : « si c'est un devis, c'est couleur blanc ». Il a
   raison au-delà du goût — un devis n'attend rien de personne. Colorer
   ce qui ne demande aucune action, c'est habituer l'œil à ignorer les
   couleurs, et le jour où une facture passe en rouge, elle se noie dans
   un écran déjà bariolé.

   « 14 » en hexadécimal = 8 % d'opacité. */
const teinteStatut = (s) => (s === "en_attente" ? C.surface2 : (STATUTS[s] || { c: C.muted }).c + "14");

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


