import React, { useState, useEffect, useCallback, useMemo, useRef, lazy, Suspense } from "react";
import { morceau } from "./morceau";
import { supabase, protegerStockageLocal } from "./supabase";
import { noterEcran } from "./usage";
import { fusionnerParTel } from "./clients";
import { construireSauvegarde, messageSauvegarde } from "./sauvegarde";
import { lireTout } from "./pagination";
import { echapperLike } from "./like";
import { trouverArticle, trouverArticleParNom, raisonIntrouvable } from "./articleParNom";
import { sessionDeSecours } from "./session";
import { preparerInsertions, resumeRestauration, TABLES_RESTAURATION, norm } from "./restauration";
import { C, fmt, todayISO, heure, envoyerWhatsApp, appliquerTheme, themeActuel, DEVISE, appliquerDevise, PAYS, appliquerPays, DEGRADE, R, OMBRE, styleCarte, isoVersFr } from "./theme";
import { Icone, Pastille } from "./icones";
import { t, setLangue, langueActuelle } from "./i18n";
import { permsDe } from "./permissions";
import { accesAdminSuspendu as calcAccesAdminSuspendu } from "./adminAcces";
import { useBloquerFond, DEFILEMENT_CONTENU } from "./defilement";
import { useRetour, usePileOnglets } from "./retour";
// Eager : écrans du démarrage / fréquents
import Auth from "./components/Auth";
import Dashboard from "./components/Dashboard";
import Stock from "./components/Stock";
import Credits from "./components/Credits";
import SaisieForm from "./components/SaisieForm";
import Compte from "./components/Compte";
import Paywall from "./components/Paywall";
import SousCle from "./components/SousCle";
import Onboarding, { onboardingVu } from "./components/Onboarding";
import PremiereBoutique from "./components/PremiereBoutique";
const ModifierVente = lazy(morceau(() => import("./components/ModifierVente"), "ModifierVente"));
// Lazy : onglets secondaires (chargés à la demande → bundle initial plus léger)
const Historique = lazy(morceau(() => import("./components/Historique"), "Historique"));
const Stats = lazy(morceau(() => import("./components/Stats"), "Stats"));
const Graphiques = lazy(morceau(() => import("./components/Graphiques"), "Graphiques"));
const Transferts = lazy(morceau(() => import("./components/Transferts"), "Transferts"));
const Equipe = lazy(morceau(() => import("./components/Equipe"), "Equipe"));
const Fournisseurs = lazy(morceau(() => import("./components/Fournisseurs"), "Fournisseurs"));
const DettesFournisseurs = lazy(morceau(() => import("./components/DettesFournisseurs"), "DettesFournisseurs"));
const MouvementsStock = lazy(morceau(() => import("./components/MouvementsStock"), "MouvementsStock"));
const Cloture = lazy(morceau(() => import("./components/Cloture"), "Cloture"));
const Inventaire = lazy(morceau(() => import("./components/Inventaire"), "Inventaire"));
const Admin = lazy(morceau(() => import("./components/Admin"), "Admin"));
const RechercheGlobale = lazy(morceau(() => import("./components/RechercheGlobale"), "RechercheGlobale"));
const Surveillance = lazy(morceau(() => import("./components/Surveillance"), "Surveillance"));
const Messages = lazy(morceau(() => import("./components/Messages"), "Messages"));
const Journal = lazy(morceau(() => import("./components/Journal"), "Journal"));
const Documents = lazy(morceau(() => import("./components/Documents"), "Documents"));
const BonsCommande = lazy(morceau(() => import("./components/BonsCommande"), "BonsCommande"));
const Promotions = lazy(morceau(() => import("./components/Promotions"), "Promotions"));
const TranchesPrix = lazy(morceau(() => import("./components/TranchesPrix"), "TranchesPrix"));
const Taxes = lazy(morceau(() => import("./components/Taxes"), "Taxes"));
const FacturesFournisseurs = lazy(morceau(() => import("./components/FacturesFournisseurs"), "FacturesFournisseurs"));
import { bipVente, bipErreur } from "./feedback";
import { ADMIN_EMAIL, DUREE_ESSAI_JOURS, ADMIN_WHATSAPP } from "./config";
import { prixMensuel, planEffectif, planAutorise } from "./plans";
import { notifier, dernierLu, marquerLu, apercuMessage } from "./notifications";
import { imprimerFacture, envoyerRecuWhatsApp } from "./receipt";
import { lireOutbox, ajouterOutbox, retirerOutbox, tailleOutbox } from "./outbox";
import { nouvelIdOperation, nettoyerVieillesEtapes } from "./idempotence";
import { estPanneReseau } from "./reseau";
import { sauverCache, lireCache, ageCache } from "./cache";
import { compterReassort } from "./reassort";
/* La pastille Crédits compte les dettes OUVERTES, jamais les fiches :
   une dette soldée reste au carnet comme dossier du client. Même
   définition que l'écran, pour qu'elles ne divergent pas. */
import { compterDettesOuvertes } from "./dettes";
/* La pastille des transferts pose la MÊME question que l'écran, et la
   question change avec la vue : sur une boutique « ce qui m'attend »,
   sur toutes « ce qui attend quelque part ». */
import { compterReceptionsEnAttente } from "./transferts";
import { msgErreur } from "./erreurs";
import { synchroniserFilets, tailleFilet } from "./fallback";
import { ecrireOperation, choisirCreditAAnnuler, corrigerStocksComptes, retirerDuStock, rendreAuStock } from "./operations";
import { Squelette, SqueletteKpi } from "./components/Etats";
import Verrou from "./components/Verrou";
import { ContexteCouches, usePileCouches, useCouche } from "./couches";
import {
  verrouPose, verrouPossible, retirerVerrou, poserVerrou,
  listeComptes, retirerCompte, compteActif, oublierCompteActif,
  ouvrirVerrou, rafraichirVerrou, memoriserCode, oublierCode, codeMemorise,
  DELAI_REVERROUILLAGE_MS,
} from "./verrou";

// Pastilles et boutons ronds du header en dégradé
const pastilleHeader = {
  display: "inline-flex", alignItems: "center", gap: 4,
  background: "rgba(255,255,255,0.18)", color: "#FFFFFF",
  padding: "4px 10px", borderRadius: 999, fontSize: 11, fontWeight: 600, whiteSpace: "nowrap",
};
// Créances clients : toujours en rouge, c'est de l'argent qui n'est pas rentré
const boutonHeader = {
  width: 34, height: 34, borderRadius: 999, flexShrink: 0,
  background: "rgba(255,255,255,0.18)", border: "none", color: "#FFFFFF",
  display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer",
};

// Colonnes du catalogue chargées partout, SAUF `photo` (voir chargerProduitsSansPhoto)
// Profondeur d'historique chargée par défaut, en jours. 180 = 6 mois, la
// période la plus longue que l'app calcule (statistiques sur 6 mois). Au-delà,
// l'écran Historique propose de tout charger à la demande.
const JOURS_HISTORIQUE = 180;

const COLS_PRODUIT = "id, boutique_id, nom, marque, categorie, prix_achat, prix_vente, prix_demi_gros, prix_gros, seuil_demi_gros, seuil_gros, stock, seuil_alerte, fournisseur_id, code_barre, reference_oem, compatibilite, frais_unitaire, unites_par_carton, created_at";

export default function App() {
  const [session, setSession] = useState(null);
  // PROFONDEUR DE L'HISTORIQUE. L'app chargeait TOUT l'historique à chaque
  // ouverture. Invisible la première semaine, fatal au bout de six mois :
  // une boutique qui fait 50 opérations par jour accumule 9 000 lignes, et
  // chacune porte sa facture complète en JSON. Plusieurs mégaoctets à chaque
  // ouverture, sur un téléphone en 3G.
  // 180 jours couvre tout ce que l'app calcule — les statistiques remontent
  // à 6 mois (caMensuel(historique, 6)) et les exports comptables au mois en
  // cours — donc aucun chiffre ne change. Au-delà, le commerçant demande.
  const [toutHistorique, setToutHistorique] = useState(false);
  // Supabase relit la session sur le disque de façon asynchrone. Tant qu'elle
  // n'a pas répondu, `session` vaut null — et sans ce drapeau l'app affichait
  // l'écran de connexion à CHAQUE ouverture, le temps de la lecture. Le
  // commerçant croyait être déconnecté et se remettait à taper son mot de
  // passe. On attend la réponse avant de décider quoi montrer.
  const [sessionVerifiee, setSessionVerifiee] = useState(false);
  const [boutiques, setBoutiques] = useState([]);
  // Offre de fin d'essai deja ecartee, par date d'echeance : une nouvelle
  // expiration la remontre, un rechargement de page non.
  const [voirOffres, setVoirOffres] = useState(false);
  const [msgNonLus, setMsgNonLus] = useState(0);
  const [offreVue, setOffreVue] = useState(() => {
    try { return localStorage.getItem("gollam_offre_vue") || ""; } catch { return ""; }
  });
  const [mesMembres, setMesMembres] = useState([]); // boutiques où je suis employé
  const [boutiqueActive, setBoutiqueActive] = useState(null);
  const [vueGlobale, setVueGlobale] = useState(false);
  const [monRole, setMonRole] = useState("proprietaire"); // proprietaire | gerant | vendeur
  const [monNom, setMonNom] = useState("Patron");
  const [estProprio, setEstProprio] = useState(false);   // possède au moins 1 boutique
  const [venteAModifier, setVenteAModifier] = useState(null); // vente ouverte en correction
  const [jourCloture, setJourCloture] = useState(false);      // sa journée est-elle déjà clôturée ?
  const [boutiquesChargees, setBoutiquesChargees] = useState(false); // évite l'écran vide au démarrage
  /* LECTURE DES BOUTIQUES IMPOSSIBLE — ET ON NE FAIT PLUS SEMBLANT.
     « Je n'ai pas pu lire tes boutiques » et « tu n'as aucune boutique »
     sont deux choses différentes. Voir le commentaire du repli plus bas. */
  const [boutiquesIllisibles, setBoutiquesIllisibles] = useState(false);
  const [rechargerBoutiques, setRechargerBoutiques] = useState(0);   // relance la recherche de boutiques
  const [abonnement, setAbonnement] = useState(null);
  // Plan de la boutique ouverte quand elle appartient à QUELQU'UN D'AUTRE.
  // Un employé n'a pas le droit de lire la ligne d'abonnement de son
  // patron (email, montant payé) : une fonction en base ne rend que le
  // plan et la date de fin. Sans cela l'employé tournait en gratuit
  // alors que son patron paie — défaut signalé le 10 déc. 2026.
  const [planBoutique, setPlanBoutique] = useState(null);
  const [produits, setProduits] = useState([]);
  /* Vignettes des articles (id -> petite image). Volontairement HORS du
     chargement du catalogue : une requête à part, lancée après, dont l'échec
     ne prive de rien d'autre que des images. Le catalogue doit arriver vite
     même quand le réseau est mauvais — c'est lui qui permet de vendre. */
  const [vignettes, setVignettes] = useState({});
  /* Quels articles ONT une étiquette vocale — rien que leurs identifiants.
     Le son lui-même (~16 Ko) n'est jamais chargé d'avance : on ne veut pas
     télécharger des méga-octets que personne n'écoutera. */
  const [avecVoix, setAvecVoix] = useState(() => new Set());
  const [historique, setHistorique] = useState([]);
  const [credits, setCredits] = useState([]);
  const [transferts, setTransferts] = useState([]);
  const [fournisseurs, setFournisseurs] = useState([]);
  // L'app rouvre sur le dernier écran utilisé. La personne qui saisit les ventes
  // comptoir toute la journée retrouve la saisie directement, sans repasser par
  // le tableau de bord à chaque ouverture.
  const [onglet, setOnglet] = useState(() => {
    try { return localStorage.getItem("gollam_dernier_onglet") || "dashboard"; }
    catch { return "dashboard"; }
  });
  useEffect(() => {
    try { localStorage.setItem("gollam_dernier_onglet", onglet); } catch { /* mode privé */ }
  }, [onglet]);

  /* QUELS ÉCRANS SERVENT — 29 décembre 2026.
     Un compteur par boutique et par jour, sans heure et sans personne
     (migration 75), annoncé en clair dans l'écran Crédits. Volontairement
     sans `await` : un compteur de statistiques n'a pas le droit de
     retarder une vente, ni d'afficher une erreur. S'il rate, il rate en
     silence. */
  useEffect(() => {
    if (!boutiqueActive?.id || !onglet) return;
    noterEcran(boutiqueActive.id, onglet);
  }, [onglet, boutiqueActive?.id]);
  // Une ref, pas une dépendance : l'écoute des messages ne doit pas se
  // réabonner à chaque changement d'onglet.
  const ongletRef = useRef(onglet);
  useEffect(() => { ongletRef.current = onglet; }, [onglet]);

  /* Quel onglet est ouvert DANS l'écran Messages : "clients" (le carnet
     de clients) ou "equipe" (le chat). Jusqu'ici l'app considérait que
     l'écran entier valait le chat. Depuis qu'on peut atterrir sur le
     carnet de clients, ce raccourci ferait disparaître un message
     d'équipe sans que personne ne l'ait lu. */
  const [msgVue, setMsgVue] = useState("equipe");
  const msgVueRef = useRef(msgVue);
  useEffect(() => { msgVueRef.current = msgVue; }, [msgVue]);

  // Le pays est posé sur la boutique (migration 48), pour que TOUT LE MONDE en
  // hérite : le patron, ses vendeurs, et chaque nouvel appareil. C'est lui qui
  // décide l'indicatif ajouté devant les numéros locaux (WhatsApp, SMS, appels).
  // Si la colonne n'existe pas encore, boutiqueActive.pays est vide et on garde
  // le réglage enregistré sur l'appareil : rien ne casse.
  useEffect(() => {
    const p = boutiqueActive?.pays;
    if (p && p !== PAYS.code) appliquerPays(p);
  }, [boutiqueActive?.pays]);
  // La mémoire des écrans visités vit dans retour.js, avec le geste lui-même.
  const { pile: pileOnglets, retourOnglet } = usePileOnglets(onglet, setOnglet);

  const [menuPlus, setMenuPlus] = useState(false);
  const [choixLieu, setChoixLieu] = useState(false);
  // Le menu « Plus » recouvre l'écran : le fond ne doit plus bouger sous le doigt.
  useBloquerFond(menuPlus || choixLieu);

  const [statut, setStatut] = useState("");
  const [chargement, setChargement] = useState(false);
  // Tout premier chargement des données : on montre la forme des cartes à venir
  // (squelettes) au lieu d'un écran vide qui ressemble à une app cassée.
  const [premierChargement, setPremierChargement] = useState(true);
  // VERROU PAR CODE : si un code existe sur cet appareil, la session n'est pas
  // sur le disque — il faut l'ouvrir avec le code avant de voir quoi que ce soit.
  const [verrouille, setVerrouille] = useState(() => { try { return verrouPose(); } catch { return false; } });
  const [creationCode, setCreationCode] = useState(false);
  const [msgVerrou, setMsgVerrou] = useState("");
  // Vrai quand on traverse l'écran de connexion POUR INSCRIRE quelqu'un de
  // plus sur cet appareil : il faut alors passer outre le verrou sans rien
  // effacer des autres personnes.
  const [ajoutPersonne, setAjoutPersonne] = useState(false);
  // On vient d'inscrire quelqu'un de plus sur l'appareil du comptoir : il est
  // connecté, mais sans code il n'apparaîtra pas dans « Qui travaille ? ».
  // On l'envoie donc choisir son code tout de suite.
  useEffect(() => {
    if (!ajoutPersonne || !session?.user?.email || creationCode) return;
    const moi = session.user.email.toLowerCase();
    const deja = listeComptes().some(c => (c.email || "").toLowerCase() === moi);
    if (!deja) { setAjoutPersonne(false); setCreationCode(true); }
  }, [ajoutPersonne, session, creationCode]);
  const [essaisVerrou, setEssaisVerrou] = useState(0);
  const [enLigne, setEnLigne] = useState(navigator.onLine);
  const [enAttente, setEnAttente] = useState(tailleOutbox());
  const [enAttenteFilet, setEnAttenteFilet] = useState(0); // clients/promos/bons gardés en local
  // Grand écran (ordinateur) : mise en page « application de bureau »
  const [estBureau, setEstBureau] = useState(() => typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const maj = (e) => setEstBureau(e.matches);
    mq.addEventListener ? mq.addEventListener("change", maj) : mq.addListener(maj);
    return () => { mq.removeEventListener ? mq.removeEventListener("change", maj) : mq.removeListener(maj); };
  }, []);
  const [recovery, setRecovery] = useState(false); // l'utilisateur a cliqué un lien de réinitialisation
  const [nouveauMdp, setNouveauMdp] = useState("");
  const [voirMdp, setVoirMdp] = useState(false);
  const [compteOuvert, setCompteOuvert] = useState(false);
  const [rechercheOuverte, setRechercheOuverte] = useState(false);

  /* LES PANNEAUX POSÉS PAR-DESSUS LES ÉCRANS S'INSCRIVENT TOUT SEULS.

     Le geste de retour n'a qu'un seul gardien : le compteur de retour.js.
     Un panneau qui s'en occupe lui-même le fait mentir, et un panneau qui
     ne s'annonce pas du tout le laisse croire que rien n'est ouvert — dans
     les deux cas le retour quitte l'écran en emportant ce qui était en
     train d'être fait. C'est arrivé le 19 déc. 2026 avec le catalogue
     d'articles, puis on l'a retrouvé sur le scanner et huit autres
     panneaux. Chacun s'inscrit maintenant depuis chez lui, en une ligne
     (voir couches.js). */
  const { couches: couchesPosees, api: apiCouches } = usePileCouches();

  /* Le geste « retour » (glisser depuis le bord, ou le bouton d'Android).
     Avant, ce geste QUITTAIT l'app, même avec un panneau ouvert en pleine
     vente. Les couches sont listées du dessous vers le dessus : le retour
     ferme toujours celle du dessus. L'onglet compte comme la couche la plus
     basse, pour qu'un retour depuis Stock ou Crédits ramène à l'accueil au
     lieu de sortir — jamais plus d'un pas, un commerçant ne doit pas avoir
     à faire dix retours. */
  /* Depuis l'accueil, un seul geste quitte l'app. Il y avait avant un
     garde-fou qui demandait un second geste en affichant « Appuie encore
     une fois pour quitter ». Le patron l'a fait retirer le 9 déc. 2026 :
     il le trouvait inutile, et son texte parlait d'appuyer alors qu'on
     glisse. Conséquence assumée : un geste de trop depuis l'accueil sort
     sans prévenir. */
  useRetour(
    [
      { nom: "onglet", actif: pileOnglets.length > 0, fermer: retourOnglet },
      { nom: "menuPlus", actif: menuPlus, fermer: () => setMenuPlus(false) },
      { nom: "choixLieu", actif: choixLieu, fermer: () => setChoixLieu(false) },
      { nom: "compte", actif: compteOuvert, fermer: () => setCompteOuvert(false) },
      { nom: "recherche", actif: rechercheOuverte, fermer: () => setRechercheOuverte(false) },
      /* Puis les panneaux inscrits par les écrans eux-mêmes, dans leur
         ordre d'ouverture : le dernier ouvert est le plus haut, c'est donc
         lui que le retour ferme en premier. */
      ...couchesPosees.map(c => ({ nom: c.nom, actif: true, fermer: c.fermer })),
    ],
    () => true
  );
  const [surveillanceOuverte, setSurveillanceOuverte] = useState(false);
  /* La surveillance est posée par-dessus l'écran : un geste de retour doit
     la refermer, pas changer d'écran derrière elle. */
  useCouche("surveillance", surveillanceOuverte, () => setSurveillanceOuverte(false));
  const [docPrefill, setDocPrefill] = useState(null);
  const [clientsManuels, setClientsManuels] = useState([]);
  const [promotions, setPromotions] = useState([]);
  const [dernierBackup, setDernierBackup] = useState(() => { try { return parseInt(localStorage.getItem("gollam_last_backup")) || 0; } catch { return 0; } });
  const [rappelBackupMasque, setRappelBackupMasque] = useState(false);
  const [montrerOnboarding, setMontrerOnboarding] = useState(!onboardingVu());
  const [theme, setTheme] = useState(themeActuel());
  const [langue, setLangueState] = useState(langueActuelle());

  const changerTheme = (nom) => { appliquerTheme(nom); setTheme(nom); };
  const changerLangue = (l) => { setLangue(l); setLangueState(l); };

  // Sauvegarde : exporte toutes les données du propriétaire en JSON
  const exporterDonnees = async () => {
    if (boutiques.length === 0) { setStatut("⚠️ Aucune donnée à exporter."); return; }
    setStatut("⏳ Préparation de la sauvegarde...");
    const sauvegarde = await construireSauvegarde(boutiques, session.user.email);

    const blob = new Blob([JSON.stringify(sauvegarde, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `gollam_sauvegarde_${todayISO()}.json`; a.click();
    URL.revokeObjectURL(url);
    try { localStorage.setItem("gollam_last_backup", String(Date.now())); } catch { /* ignore */ }
    setDernierBackup(Date.now());
    setStatut(messageSauvegarde(sauvegarde));
  };

  // Restauration : fusionne une sauvegarde JSON SANS créer de doublons.
  // - boutiques manquantes recréées (rattachées au compte courant)
  // - lignes ré-insérées seulement si absentes (signature unique)
  const restaurerSauvegarde = async (fichier) => {
    let data;
    try {
      data = JSON.parse(await fichier.text());
    } catch { setStatut("❌ Fichier illisible (JSON invalide)."); return; }
    if (!data || !Array.isArray(data.boutiques) || !Array.isArray(data.produits)) {
      setStatut("❌ Ce n'est pas une sauvegarde Gollam valide."); return;
    }
    setStatut("⏳ Restauration en cours...");
    try {
      // 1. Boutiques : on réutilise celle du même nom, sinon on la recrée (rattachée à moi)
      const locales = [...boutiques];
      const map = {}; // ancien id -> id cible
      for (const b of data.boutiques) {
        let cible = locales.find(x => norm(x.nom) === norm(b.nom));
        if (!cible) {
          const { id, proprietaire_id, parent_id, created_at, ...reste } = b; // eslint-disable-line no-unused-vars
          const { data: cree, error } = await supabase.from("boutiques")
            .insert({ ...reste, proprietaire_id: session.user.id }).select().single();
          if (error) throw error;
          cible = cree; locales.push(cree);
        }
        map[b.id] = cible.id;
      }
      // 2ᵉ passe : recâble les parent_id (entrepôts) sur les nouveaux ids
      for (const b of data.boutiques) {
        if (b.parent_id && map[b.parent_id] && map[b.id]) {
          await supabase.from("boutiques").update({ parent_id: map[b.parent_id] }).eq("id", map[b.id]);
        }
      }

      const cibleIds = [...new Set(Object.values(map))];

      /* 2. Les PARENTS d'abord. Trois tables (dettes, commandes, bons de
         commande) pointent vers un fournisseur par son identifiant.
         Celui-ci change à la restauration : il faut donc connaître les
         fournisseurs cibles AVANT d'insérer ce qui les référence, sinon
         la ligne pointe dans le vide ou l'insertion échoue. */
      const mapParents = { fournisseurs: {} };
      const { data: fExist } = await supabase.from("fournisseurs")
        .select("id, nom, boutique_id").in("boutique_id", cibleIds);
      for (const f of (fExist || [])) mapParents.fournisseurs[`${f.boutique_id}|${norm(f.nom)}`] = f.id;

      const fAInserer = (data.fournisseurs || [])
        .map(f => ({ ligne: f, bid: map[f.boutique_id] }))
        .filter(({ ligne, bid }) => bid && !mapParents.fournisseurs[`${bid}|${norm(ligne.nom)}`]);
      // Un même fournisseur peut figurer deux fois dans le fichier.
      const vus = new Set();
      const fNouveaux = [];
      for (const { ligne, bid } of fAInserer) {
        const cle = `${bid}|${norm(ligne.nom)}`;
        if (vus.has(cle)) continue;
        vus.add(cle);
        const { id, created_at, ...reste } = ligne; // eslint-disable-line no-unused-vars
        fNouveaux.push({ ...reste, boutique_id: bid });
      }
      if (fNouveaux.length > 0) {
        const { data: crees, error } = await supabase.from("fournisseurs").insert(fNouveaux).select();
        if (error) throw error;
        for (const f of (crees || [])) mapParents.fournisseurs[`${f.boutique_id}|${norm(f.nom)}`] = f.id;
      }

      // 3. L'existant de chaque table, pour ne rien créer en double.
      const existants = {};
      for (const { table, cle } of TABLES_RESTAURATION) {
        if (table === "fournisseurs") continue;   // déjà traités ci-dessus
        const { data: dejaLa } = await supabase.from(table)
          .select(["boutique_id", ...cle].join(", ")).in("boutique_id", cibleIds);
        existants[table] = dejaLa || [];
      }

      // 4. Préparation (logique pure, éprouvée séparément)
      const { aImporter, ignorees } = preparerInsertions({
        data, mapBoutiques: map, existants, mapParents,
      });
      delete aImporter.fournisseurs;             // posés plus haut
      const resume = resumeRestauration({ aImporter, ignorees });

      // 5. Insertion par lots, dans l'ordre déclaré : les parents avant
      //    ceux qui les référencent.
      for (const { table } of TABLES_RESTAURATION) {
        const lignes = aImporter[table] || [];
        for (let i = 0; i < lignes.length; i += 200) {
          const lot = lignes.slice(i, i + 200);
          const { error } = await supabase.from(table).insert(lot);
          if (error) throw error;
        }
      }

      setBoutiques(locales);
      await chargerDonnees();
      setStatut(resume);
    } catch (e) {
      setStatut(msgErreur(e, "La restauration"));
    }
  };

  // Demande d'abonnement par WhatsApp (depuis le bandeau de rappel)
  const demanderAbonnement = () => {
    envoyerWhatsApp(ADMIN_WHATSAPP,
      `Bonjour 👋\nJe veux m'abonner à Gollam (${boutiques.length} boutique${boutiques.length > 1 ? "s" : ""}${prixMensuel(boutiques.length) === null ? "" : ` - ${fmt(prixMensuel(boutiques.length))}/mois`}).\nEmail : ${session?.user?.email || ""}`);
  };
  const [kpi, setKpi] = useState({ ca: 0, depenses: 0, benefice: 0, dettes: 0, margeTotal: 0 });

  // Détection de la connexion réseau
  useEffect(() => {
    const online = () => setEnLigne(true);
    const offline = () => setEnLigne(false);
    window.addEventListener("online", online);
    window.addEventListener("offline", offline);
    return () => { window.removeEventListener("online", online); window.removeEventListener("offline", offline); };
  }, []);

  // Messages reçus pendant qu'on travaille ailleurs dans l'app.
  //
  // Le composant Chat écoute déjà les nouveaux messages, mais seulement quand
  // son onglet est ouvert. Un vendeur qui encaisse au comptoir ne voyait donc
  // jamais arriver un message de son patron. Cette écoute-ci vit tant que
  // l'app est ouverte, quel que soit l'onglet affiché.
  useEffect(() => {
    const bid = boutiqueActive?.id;
    if (!bid || !session?.user?.id) return;
    const moi = session.user.id;
    let vivant = true;

    // Combien sont arrivés depuis la dernière ouverture du chat.
    (async () => {
      const repere = dernierLu(bid);
      let q = supabase.from("messages").select("id", { count: "exact", head: true })
        .eq("boutique_id", bid).neq("expediteur_id", moi);
      if (repere) q = q.gt("created_at", repere);
      const { count } = await q;
      if (vivant) setMsgNonLus(count || 0);
    })();

    const canal = supabase.channel(`notif-messages-${bid}`)
      .on("postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `boutique_id=eq.${bid}` },
        ({ new: m }) => {
          if (!vivant || m.expediteur_id === moi) return;   // ses propres messages ne comptent pas
          if (ongletRef.current === "chat" && msgVueRef.current === "equipe") { marquerLu(bid, m.created_at); return; }
          setMsgNonLus(n => n + 1);
          const qui = m.expediteur_nom || "Message";
          const apercu = apercuMessage(m);
          setStatut(`${qui} : ${apercu}`);
          notifier(qui, apercu);
        })
      .subscribe();

    return () => { vivant = false; supabase.removeChannel(canal); };
  }, [boutiqueActive?.id, session?.user?.id]);

  // Ouvrir le chat vaut lecture : le compteur retombe à zéro.
  useEffect(() => {
    if (onglet === "chat" && msgVue === "equipe" && boutiqueActive?.id) {
      marquerLu(boutiqueActive.id);
      setMsgNonLus(0);
    }
  }, [onglet, msgVue, boutiqueActive?.id]);

  // Le toast de statut disparaît tout seul
  useEffect(() => {
    if (!statut) return;
    const t = setTimeout(() => setStatut(""), 3800);
    return () => clearTimeout(t);
  }, [statut]);

  // Boutique utilisée pour l'affichage (titres, reçus)
  const boutique = vueGlobale ? { nom: "Toutes les boutiques", ville: `${boutiques.length} boutique(s)` } : boutiqueActive;
  /* Les écrans qui mélangent plusieurs boutiques doivent pouvoir NOMMER
     celle de chaque ligne. Sans ça, une liste globale montre une dette
     sans dire où aller la payer. */
  const nomsBoutiques = useMemo(
    () => Object.fromEntries((boutiques || []).map(b => [String(b.id), b.nom])),
    [boutiques]);

  // « Suis-je l'admin ? » — c'est la base qui répond (fonction est_admin,
  // migration 43), pour que l'adresse ne voyage jamais jusqu'au navigateur.
  // Tant que la migration n'est pas passée, on retombe sur VITE_ADMIN_EMAIL :
  // personne ne perd son accès pendant la mise à jour.
  const [adminServeur, setAdminServeur] = useState(null);
  useEffect(() => {
    let vivant = true;
    supabase.rpc("est_admin").then(({ data, error }) => {
      if (vivant) setAdminServeur(error ? null : data === true);
    });
    return () => { vivant = false; };
  }, [session?.user?.id]);

  useEffect(() => {
    // Demande au navigateur de ne pas effacer notre stockage tout seul.
    // Sans ça, la boutique retape son mot de passe après une semaine sans
    // ouvrir l'app (comportement normal d'iOS/Safari).
    protegerStockageLocal();
    // Ménage des opérations en suspens de plus de 7 jours : elles ne seront
    // plus rejouées, inutile de garder leur trace sur l'appareil.
    nettoyerVieillesEtapes();

    supabase.auth.getSession()
      .then(({ data: { session }, error }) => {
        if (session) { setSession(session); return; }
        // Pas de session, mais peut-être seulement pas de réseau : le jeton
        // d'accès expire en une heure et son renouvellement passe par le
        // serveur. Sans données, la librairie répond `null` alors que la
        // session est toujours sur l'appareil. On la reprend, sinon le
        // commerçant retombe sur l'écran de connexion et son cache
        // hors-ligne devient inatteignable — précisément quand il sert.
        const secours = sessionDeSecours(error);
        if (secours) setSession(secours);
      })
      // Même si la lecture échoue, on doit décider : rester sur l'écran
      // d'attente indéfiniment serait pire qu'un écran de connexion.
      .catch(() => {})
      .finally(() => setSessionVerifiee(true));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      // `INITIAL_SESSION` est aussi notifié hors ligne, avec `null` : écrire
      // ce `null` effacerait la session de secours reprise juste au-dessus et
      // ramènerait l'écran de connexion. Seule une déconnexion vraie coupe.
      if (session) setSession(session);
      else if (event === "SIGNED_OUT" || event === "USER_DELETED") setSession(null);
      setSessionVerifiee(true);
      if (event === "PASSWORD_RECOVERY") setRecovery(true);
      // Supabase fait tourner le jeton toutes les heures. Si on ne rechiffre
      // pas le nouveau, le code ne rouvrirait plus rien à la prochaine
      // ouverture — et la boutique devrait retaper son mot de passe.
      if (event === "TOKEN_REFRESHED" && session?.refresh_token) {
        const code = codeMemorise();
        if (code) rafraichirVerrou(code, session.refresh_token, compteActif());
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  // Reverrouillage quand l'app reste en arrière-plan.
  // C'est ce qui protège quand quelqu'un prend le téléphone posé sur le
  // comptoir : au bout de quelques minutes, le code est redemandé.
  useEffect(() => {
    if (!verrouPose()) return;
    let partiA = null;
    const surChangement = () => {
      if (document.visibilityState === "hidden") { partiA = Date.now(); return; }
      if (partiA && Date.now() - partiA > DELAI_REVERROUILLAGE_MS) {
        oublierCode();
        setVerrouille(true);
      }
      partiA = null;
    };
    document.addEventListener("visibilitychange", surChangement);
    return () => document.removeEventListener("visibilitychange", surChangement);
  }, []);

  const definirNouveauMdp = async () => {
    if ((nouveauMdp || "").length < 6) { setStatut("⚠️ Mot de passe trop court (min 6)."); return; }
    const { error } = await supabase.auth.updateUser({ password: nouveauMdp });
    if (error) { setStatut(msgErreur(error)); return; }
    setRecovery(false); setNouveauMdp("");
    setStatut("✅ Mot de passe modifié. Tu es connecté.");
  };

  // Charger mes boutiques : celles que je possède + celles où je suis employé
  useEffect(() => {
    if (!session) return;
    (async () => {
     try {
      // 1. Réclamer les invitations en attente (lier mon compte par email)
      await supabase.from("membres").update({ user_id: session.user.id })
        /* ÉCHAPPER L'ADRESSE : « _ » est un joker d'un caractère en base.
           Sans ça, jean_dupont@… correspondait AUSSI à jeanXdupont@…, et
           cette ligne rattache un compte à une équipe : un employé pouvait
           se retrouver dans la boutique d'un autre commerçant. Seule des
           20 recherches par nom de l'application à ne pas être échappée. */
        .is("user_id", null).ilike("email", echapperLike(session.user.email));

      // 2. Mes adhésions (en tant qu'employé)
      /* UN ACCÈS RETIRÉ FAIT DISPARAÎTRE LA BOUTIQUE, PAS SON CONTENU.
         Sans ce filtre, un employé désactivé verrait encore la boutique
         dans sa liste, l'ouvrirait, et tomberait sur un écran vide — la
         politique de sécurité lui refusant les données. C'est le défaut
         exact qui a coûté trois jours à Duékoué : l'écran vide ne dit
         jamais pourquoi il est vide.

         Le refus lui-même n'est pas ici : il est dans
         `gollam_mes_appartenances()` (migration 74). Cette ligne-ci rend
         le refus LISIBLE, elle ne le crée pas. */
      const { data: membres } = await supabase.from("membres").select("*").eq("user_id", session.user.id).neq("actif", false);
      setMesMembres(membres || []);

      // 3. Boutiques possédées
      const { data: possedees } = await supabase.from("boutiques").select("*").eq("proprietaire_id", session.user.id).order("created_at");

      // 4. Boutiques où je suis employé
      let membreBoutiques = [];
      const ids = (membres || []).map(m => m.boutique_id);
      if (ids.length) {
        const { data } = await supabase.from("boutiques").select("*").in("id", ids);
        membreBoutiques = data || [];
      }

      const toutes = [...(possedees || []), ...membreBoutiques.filter(b => !(possedees || []).some(p => p.id === b.id))];
      setBoutiquesIllisibles(false);
      setBoutiques(toutes);
      setBoutiqueActive(prev => prev || toutes[0] || null);
      /* L'INSTANTANÉ EST ÉCRIT DEUX FOIS, ET C'EST VOULU.

         Une première fois ici, sans l'abonnement : si la lecture de
         l'abonnement échoue juste après, les boutiques sont au moins
         sauvées. Une seconde fois plus bas, une fois l'abonnement
         connu. Mieux vaut un instantané incomplet que pas
         d'instantané du tout. */
      const instantane = { boutiques: toutes, membres: membres || [] };
      sauverCache(`meta_${session.user.id}`, instantane);

      // Propriétaire = possède au moins une boutique → soumis à l'abonnement
      const proprio = (possedees || []).length > 0;
      setEstProprio(proprio);
      if (proprio) {
        let { data: abo } = await supabase.from("abonnements").select("*").eq("proprietaire_id", session.user.id).maybeSingle();
        if (!abo) {
          const fin = new Date(); fin.setDate(fin.getDate() + DUREE_ESSAI_JOURS);
          const { data: nouv } = await supabase.from("abonnements")
            .insert({ proprietaire_id: session.user.id, email: session.user.email, nom: (possedees[0] || {}).nom || "", plan: "essai", date_fin: fin.toISOString() })
            .select().single();
          abo = nouv;
        }
        setAbonnement(abo);
        /* ET ON LE GARDE POUR LE PROCHAIN DÉMARRAGE SANS RÉSEAU. */
        if (abo) sauverCache(`meta_${session.user.id}`, { ...instantane, abonnement: abo });
      }
     } catch {
      // Démarrage hors-ligne : on restaure les boutiques du dernier instantané
      const c = lireCache(`meta_${session.user.id}`);
      /* ══════════════════════════════════════════════════════════
         L'ABONNEMENT AUSSI, PAS SEULEMENT LES BOUTIQUES
         24 décembre 2026.

         Ce repli restaurait les boutiques et oubliait l'abonnement.
         Or `abonnement` vaut `null` au démarrage, et
         `planEffectif(null)` répond « gratuit » : pour le code,
         « pas d'abonnement » et « pas encore chargé » étaient la
         MÊME chose.

         Conséquence, vue à l'écran le 24 au soir : un client qui
         paie, qui ouvre Gollam sans réseau, tombe sur le mur
         « Voir les offres » à la place de ses propres documents. Et
         ça ne part pas tant que le réseau ne revient pas.

         À Issia, le réseau tombe. Ses données sont là, en cache —
         son droit de les lire doit l'être aussi. */
      if (c?.abonnement) setAbonnement(c.abonnement);
      if (c?.boutiques?.length) {
        setMesMembres(c.membres || []);
        setBoutiques(c.boutiques);
        setBoutiqueActive(prev => prev || c.boutiques[0] || null);
        setEstProprio(c.boutiques.some(b => b.proprietaire_id === session.user.id));
        setBoutiquesIllisibles(false);
      } else {
        /* ══════════════════════════════════════════════════════════
           LA BOUTIQUE EN DOUBLE — 27 décembre 2026.

           Ici, deux choses viennent de rater en même temps : la
           lecture en ligne, ET le repli sur la copie locale (un
           téléphone neuf n'en a aucune).

           `boutiquesChargees` passait quand même à `true` dans le
           `finally` juste en dessous. L'app lisait alors une liste
           vide et en concluait « ce compte n'a aucune boutique » —
           alors que la vérité était « je n'ai pas réussi à lire ».
           Elle affichait « Crée ta boutique » à un commerçant qui en
           a déjà une. Il retapait le nom de sa boutique, et le compte
           se retrouvait avec deux boutiques du même nom : ses ventes
           d'un côté, son stock de l'autre.

           C'est arrivé pour de vrai à SUTURA GROUP, sur un iPhone
           neuf, avec le réseau de Duékoué.

           Désormais on retient l'échec, et l'écran qui s'affiche
           propose de RÉESSAYER, pas de créer. */
        setBoutiquesIllisibles(true);
      }
     } finally {
      setBoutiquesChargees(true);
     }
    })();
  }, [session, rechargerBoutiques]);

  /* ══════════════════════════════════════════════════════════════
     MON RÔLE ET MON NOM SUR LA BOUTIQUE ACTIVE.

     LE PATRON A UN NOM, LUI AUSSI — corrigé le 24 décembre 2026.

     Jusqu'ici, sur ses propres boutiques, le propriétaire s'appelait
     « Patron ». Ça ne gênait personne tant que ce nom ne servait qu'à
     des journaux internes. Depuis que les DOCUMENTS portent le nom du
     vendeur (migration 68), ce bon part chez un client avec marqué
     « Patron » dessus — alors que celui de son gérant portera
     « AMADOU GANGUE ». Deux papiers de la même maison, deux façons de
     nommer les gens.

     ET SON NOM EXISTE DÉJÀ EN BASE : il est gérant d'autres boutiques
     du compte, donc `membres` le connaît. On n'invente rien et on ne
     lui demande rien de plus — on lit ce qu'il a déjà saisi.

     L'ORDRE DE PRÉFÉRENCE, du plus sûr au moins sûr :
       1. son nom sur CETTE boutique, s'il y est aussi membre ;
       2. son nom sur n'importe quelle autre boutique du compte ;
       3. le début de son e-mail ;
       4. « Patron », qui reste le dernier recours et non le premier.
     ══════════════════════════════════════════════════════════════ */
  useEffect(() => {
    if (!session || !boutiqueActive) { setMonRole("proprietaire"); setMonNom("Patron"); return; }

    const nomSaisi = (x) => (x?.nom || "").trim();
    const ici = mesMembres.find(x => x.boutique_id === boutiqueActive.id);

    if (boutiqueActive.proprietaire_id === session.user.id) {
      setMonRole("proprietaire");
      const ailleurs = mesMembres.find(x => nomSaisi(x));
      setMonNom(nomSaisi(ici) || nomSaisi(ailleurs)
        || session.user.email?.split("@")[0] || "Patron");
      return;
    }

    setMonRole(ici?.role || "vendeur");
    setMonNom(nomSaisi(ici) || session.user.email?.split("@")[0] || "Vendeur");
  }, [session, boutiqueActive, mesMembres]);

  // Plan hérité du propriétaire de la boutique ouverte.
  useEffect(() => {
    const b = boutiqueActive;
    if (!session || !b || b.proprietaire_id === session.user.id) { setPlanBoutique(null); return; }
    let vivant = true;
    (async () => {
      const cle = `plan_${b.id}`;
      try {
        const { data, error } = await supabase.rpc("gollam_plan_boutique", { p_boutique: b.id });
        if (!vivant) return;
        const l = Array.isArray(data) ? data[0] : data;
        if (error || !l) throw error || new Error("aucun plan");
        const herite = { plan: l.plan_actif, date_fin: l.fin };
        setPlanBoutique(herite);
        sauverCache(cle, herite);
      } catch {
        // Hors ligne, ou migration 56 pas encore appliquee : on garde le
        // dernier plan connu, sinon on retombe sur gratuit comme avant.
        if (vivant) setPlanBoutique(lireCache(cle) || null);
      }
    })();
    return () => { vivant = false; };
  }, [session, boutiqueActive?.id]);

  // Les photos produits sont lourdes (stockées en base). On ne les charge PAS
  // avec le catalogue : elles ne servent que dans l'onglet Stock, qui va les
  // chercher lui-même. Sinon chaque ouverture de l'app télécharge des Mo inutiles.
  /* Les vignettes arrivent à part, et en dernier. ~2 Ko par article
     photographié, contre ~50 Ko pour la photo pleine : c'est ce rapport qui
     rend la vente en images possible sur un téléphone en réseau faible.
     Aucun `await` depuis l'appelant : l'application reste utilisable pendant
     que les images arrivent, et s'en passe si elles n'arrivent jamais. */
  const chargerVignettes = (ids) => {
    supabase.from("produits").select("id, photo_min").in("boutique_id", ids)
      .not("photo_min", "is", null)
      .then(({ data, error }) => {
        if (error) return; // base sans la migration 60 : on vend sans images
        const map = {};
        (data || []).forEach(p => { if (p.photo_min) map[p.id] = p.photo_min; });
        setVignettes(map);
      })
      .catch(() => {}); // hors ligne : on vend sans images
    supabase.from("produits").select("id").in("boutique_id", ids).not("voix", "is", null)
      .then(({ data, error }) => {
        if (error) return; // base sans la migration 61
        setAvecVoix(new Set((data || []).map(p => p.id)));
      })
      .catch(() => {}); // hors ligne : on vend sans étiquettes vocales
  };

  /* Le son d'UN article, au moment où on le demande. Jamais avant. */
  const chargerVoix = async (id) => {
    try {
      const { data, error } = await supabase.from("produits").select("voix").eq("id", id).single();
      if (error || !data) return "";
      return data.voix || "";
    } catch { return ""; } // hors ligne : pas de son, mais pas de plantage
  };

  const chargerProduitsSansPhoto = async (ids) => {
    /* Par tranches : trié par nom et plafonné à 1 000 lignes par
       PostgREST, un catalogue de plus de 1 000 articles perdait en
       silence tout ce qui vient après la lettre « P ». */
    const r = await lireTout(() =>
      supabase.from("produits").select(COLS_PRODUIT).in("boutique_id", ids).order("nom"));
    // Repli si une colonne récente (marque, tarifs gros…) n'existe pas encore en base
    if (r.error) return await lireTout(() =>
      supabase.from("produits").select("*").in("boutique_id", ids).order("nom"));
    return r;
  };

  const chargerDonnees = useCallback(async () => {
    if (!session) return;

    // Vue globale = toutes les boutiques du propriétaire ; sinon la boutique active
    const ids = vueGlobale ? boutiques.map(b => b.id) : (boutiqueActive ? [boutiqueActive.id] : []);
    if (ids.length === 0) { setProduits([]); setHistorique([]); setCredits([]); setKpi({ ca: 0, depenses: 0, benefice: 0, dettes: 0, margeTotal: 0 }); setPremierChargement(false); return; }

    const scope = vueGlobale ? `g_${session.user.id}` : `b_${boutiqueActive.id}`;
    const calcKpi = (histo, creds) => {
      let ca = 0, dep = 0, marge = 0, dettes = 0;
      (histo || []).forEach(h => {
        if (h.type === "vente") { ca += h.montant || 0; marge += h.benefice_etabli || 0; }
        if (h.type === "retour") { ca -= h.montant || 0; marge += h.benefice_etabli || 0; }
        if (h.type === "depense") dep += h.montant || 0;
      });
      (creds || []).forEach(c => dettes += c.reste_a_payer || 0);
      return { ca, depenses: dep, benefice: marge - dep, dettes, margeTotal: marge };
    };

    try {
      const lectures = await Promise.all([
        chargerProduitsSansPhoto(ids),
        lireTout(() => {
          const q = supabase.from("historique").select("*").in("boutique_id", ids)
            .order("created_at", { ascending: false });
          if (toutHistorique) return q;
          const depuis = new Date();
          depuis.setDate(depuis.getDate() - JOURS_HISTORIQUE);
          // On filtre sur created_at et non sur date_iso : created_at est posé
          // par la base et toujours rempli, alors que date_iso est la date
          // métier saisie par le commerçant (une vente de samedi notée lundi)
          // et peut manquer sur d'anciennes lignes. Filtrer sur un champ qui
          // peut être vide ferait disparaître ces opérations de l'écran.
          return q.gte("created_at", depuis.toISOString());
        }),
        /* Les crédits n'avaient AUCUN tri : le plafond rendait donc
           1 000 dettes au hasard, et une créance pouvait disparaître de
           l'écran. On trie pour que les tranches soient stables — sans
           ordre, deux tranches peuvent se recouper ou s'oublier. */
        lireTout(() => supabase.from("credits").select("*").in("boutique_id", ids).order("id")),
        /* LES TRANSFERTS SE LISENT PAR BOUTIQUE — 28 décembre 2026.

           C'était `.eq("proprietaire_id", session.user.id)` : le patron ne
           voyait que les transferts QU'IL AVAIT LANCÉS LUI-MÊME. Un gérant
           envoyait 20 casques d'une boutique à l'autre, le stock sortait
           aussitôt de la source, et le patron lisait 20 casques en moins
           d'un côté, rien de plus de l'autre, et AUCUNE ligne de transfert
           pour l'expliquer. De la marchandise qui s'évapore à l'écran.

           La bonne portée n'a jamais été « ce que j'ai saisi », mais « ce
           qui touche mes boutiques ». Voir aussi la migration 72 : la règle
           de la base filtrait par compte elle aussi, et la corriger ici
           seulement n'aurait rien changé. */
        lireTout(() => supabase.from("transferts").select("*")
          .or(`source_id.in.(${ids.join(",")}),dest_id.in.(${ids.join(",")})`)
          .order("created_at", { ascending: false })),
      ]);
      const [{ data: prods }, { data: histo }, { data: creds }, { data: transf }] = lectures;

      /* SI ON A COUPÉ, ON LE DIT. Tout le défaut qu'on vient de réparer
         était le silence de PostgREST. Garder une borne haute et se
         taire quand on l'atteint, ce serait refaire le même bug avec un
         autre nombre. Un commerçant averti peut filtrer sa période ;
         un commerçant trompé croit ses chiffres. */
      const tronquees = ["articles", "opérations", "crédits", "transferts"]
        .filter((_, i) => lectures[i]?.tronque);
      if (tronquees.length > 0) {
        setStatut(`⚠️ Trop de données pour tout charger (${tronquees.join(", ")}). Les plus anciennes ne sont pas affichées : tes totaux sont incomplets.`);
      }

      let fourn = [];
      if (!vueGlobale && boutiqueActive) {
        const r = await lireTout(() =>
          supabase.from("fournisseurs").select("*").eq("boutique_id", boutiqueActive.id).order("nom"));
        fourn = r.data || [];
      }

      setProduits(prods || []);
      chargerVignettes(ids);
      setHistorique(histo || []);
      setCredits(creds || []);
      setTransferts(transf || []);
      setFournisseurs(fourn);
      setKpi(calcKpi(histo, creds));

      /* Instantané pour consultation hors-ligne. Les totaux y sont
         rangés calculés sur la TOTALITÉ des lignes : le cache écourte
         l'historique affiché (quota de localStorage), et un recalcul
         hors ligne sur les lignes gardées donnerait un chiffre
         d'affaires amputé. */
      const ecrit = sauverCache(scope, {
        produits: prods || [], historique: histo || [], credits: creds || [],
        transferts: transf || [], fournisseurs: fourn, kpi: calcKpi(histo, creds),
      });
      if (!ecrit) {
        setStatut("⚠️ Mémoire du téléphone pleine : la consultation hors-ligne n'est plus à jour.");
      }
    } catch {
      // Hors-ligne (ou erreur réseau) : on affiche le dernier instantané connu
      const c = lireCache(scope);
      if (c) {
        setProduits(c.produits || []);
        setHistorique(c.historique || []);
        setCredits(c.credits || []);
        setTransferts(c.transferts || []);
        setFournisseurs(c.fournisseurs || []);
        // Les totaux rangés dans le cache ont été calculés sur toutes
        // les lignes. `calcKpi` ne sert plus que pour un ancien cache,
        // écrit avant que les totaux n'y soient stockés.
        setKpi(c.kpi || calcKpi(c.historique, c.credits));
        const partiel = c._ecourte ? ` (${c._ecourte} opérations, les plus récentes affichées)` : "";
        setStatut(`📴 Hors-ligne — données ${ageCache(c._ts)}${partiel}.`);
      } else {
        setStatut("📴 Hors-ligne — aucune donnée en cache pour cette boutique.");
      }
    } finally {
      // Fin du tout premier chargement : on arrête d'afficher les squelettes.
      // Dans `finally` pour que l'app ne reste jamais bloquée sur des squelettes
      // si la requête échoue.
      setPremierChargement(false);
    }
  }, [session, boutiqueActive, vueGlobale, boutiques, toutHistorique]);

  useEffect(() => { chargerDonnees(); }, [chargerDonnees]);

  /* Carnet de clients (ajoutés manuellement) de la boutique active.

     CETTE LISTE DOIT POUVOIR ÊTRE RELUE — 22 déc. 2026.

     Elle ne l'était pas : un effet la chargeait une fois, et rien ne
     pouvait la rafraîchir. L'écran « Clients & Messages » tient sa
     PROPRE copie et la relit après chaque ajout ; lui voyait donc le
     nouveau client, et le reste de l'application non. Le commerçant
     créait une fiche, retournait vendre, et son client n'existait pas.

     `chargerClients` est maintenant passé à cet écran, qui l'appelle
     après chaque écriture. Les deux listes restent séparées — elles ne
     chargent pas les mêmes colonnes — mais elles se parlent. */
  const chargerClients = useCallback(() => {
    if (!boutiqueActive || vueGlobale) { setClientsManuels([]); return; }
    supabase.from("clients").select("*").eq("boutique_id", boutiqueActive.id)
      .then(({ data }) => setClientsManuels(data || [])).catch(() => {});
  }, [boutiqueActive, vueGlobale]);
  useEffect(() => { chargerClients(); }, [chargerClients]);

  // Promotions de la boutique active (pour appliquer le prix remisé en vente)
  const chargerPromos = useCallback(() => {
    if (!boutiqueActive || vueGlobale) { setPromotions([]); return; }
    supabase.from("promotions").select("*").eq("boutique_id", boutiqueActive.id)
      .then(({ data }) => setPromotions(data || [])).catch(() => {});
  }, [boutiqueActive, vueGlobale]);
  useEffect(() => { chargerPromos(); }, [chargerPromos]);

  /* LES TRANCHES DE PRIX. Elles complètent les paliers des articles qui
     n'en portent pas — voir tarifsEffectifs dans tarifs.js. Chargées ici
     une fois, et passées à qui calcule un prix : la vente, les documents,
     et la fiche article pour choisir la tranche.

     UNE BASE PAS ENCORE MIGRÉE NE DOIT PAS CASSER LA VENTE : sans tranche,
     chaque article garde simplement ses propres prix, comme avant. */
  const [tranches, setTranches] = useState([]);
  const chargerTranches = useCallback(() => {
    if (!boutiqueActive || vueGlobale) { setTranches([]); return; }
    supabase.from("tranches_prix").select("*").eq("boutique_id", boutiqueActive.id)
      .then(({ data }) => setTranches(data || [])).catch(() => setTranches([]));
  }, [boutiqueActive, vueGlobale]);
  useEffect(() => { chargerTranches(); }, [chargerTranches]);

  /* LES TAXES DE LA BOUTIQUE. Même forme que les tranches, et même
     prudence : `.catch` pour qu'une base pas encore migrée ne casse pas la
     vente. Vide en vue globale — un taux commun à cinq boutiques qui ne
     sont pas dans le même pays n'a pas de sens. */
  const [taxes, setTaxes] = useState([]);
  const chargerTaxes = useCallback(() => {
    if (!boutiqueActive || vueGlobale) { setTaxes([]); return; }
    supabase.from("taxes").select("*").eq("boutique_id", boutiqueActive.id)
      .then(({ data }) => setTaxes(data || [])).catch(() => setTaxes([]));
  }, [boutiqueActive, vueGlobale]);
  useEffect(() => { chargerTaxes(); }, [chargerTaxes]);

  // Total dû aux fournisseurs (position nette au Dashboard)
  const [dettesFournisseurs, setDettesFournisseurs] = useState(0);
  useEffect(() => {
    if (!boutiqueActive || vueGlobale) { setDettesFournisseurs(0); return; }
    supabase.from("dettes_fournisseurs").select("reste_a_payer").eq("boutique_id", boutiqueActive.id).gt("reste_a_payer", 0)
      .then(({ data }) => setDettesFournisseurs((data || []).reduce((s, d) => s + (d.reste_a_payer || 0), 0)))
      .catch(() => setDettesFournisseurs(0));
  }, [boutiqueActive, vueGlobale, onglet]);

  // Map produit(lower) -> % de remise (promo active la plus avantageuse)
  const promosActives = useMemo(() => {
    const t = todayISO();
    const map = {};
    promotions.forEach(p => {
      if ((p.date_debut && p.date_debut > t) || (p.date_fin && p.date_fin < t)) return; // pas active
      (p.produits || []).forEach(nom => {
        const k = (nom || "").trim().toLowerCase();
        if (!k) return;
        map[k] = Math.max(map[k] || 0, p.pourcentage || 0);
      });
    });
    return map;
  }, [promotions]);

  // Personnes déjà bénéficiaires d'une dépense (saisie plus rapide la fois d'après)
  const beneficiairesConnus = useMemo(() => {
    const set = new Set();
    historique.forEach(h => { const b = h.details_facture?.beneficiaire; if (b) set.add(b); });
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [historique]);

  // Liste unifiée des clients connus (crédits + ventes nominatives + carnet)
  const clientsConnus = useMemo(() => {
    const map = new Map();
    const add = (nom, phone) => {
      if (!nom || nom === "Client Comptoir") return;
      const k = nom.trim().toLowerCase();
      if (!map.has(k)) map.set(k, { nom: nom.trim(), phone: phone || "" });
      else if (phone && !map.get(k).phone) map.get(k).phone = phone;
    };
    credits.forEach(c => add(c.client, c.client_phone));
    historique.forEach(h => add(h.details_facture?.client, h.details_facture?.clientPhone));
    clientsManuels.forEach(c => add(c.nom, c.phone));

    /* UN NUMÉRO, UNE SEULE ENTRÉE. Cette liste était rangée par nom, et
       trois écrans s'en servent. La même personne notée « Ahmad » un jour
       et « Flaba » le lendemain y figurait deux fois, avec le même numéro.
       Les dégâts n'étaient pas cosmétiques :
       - l'écran Promotions envoie son annonce WhatsApp à cette liste, une
         ligne par entrée, avec sa propre marque « Envoyé ». La personne
         recevait DEUX FOIS le même message, et cocher une ligne ne cochait
         pas l'autre ;
       - dans le champ client d'un crédit, choisir l'orthographe qui n'avait
         pas le numéro créait une fiche de plus, sans numéro, qui ne se
         regroupait avec rien.
       Même règle que le Suivi Client et le Carnet : le numéro fait foi.
       Chaque entrée garde ses autres orthographes, pour qu'on la retrouve
       en tapant celle d'avant. */
    return fusionnerParTel([...map.values()]).sort((a, b) => a.nom.localeCompare(b.nom));
  }, [credits, historique, clientsManuels]);

  // Au retour de la connexion, on resynchronise les données
  useEffect(() => { if (enLigne) chargerDonnees(); }, [enLigne, chargerDonnees]);

  // Logique d'enregistrement partagée (formulaire + saisie texte IA)
  // Retourne true si succès, false si erreur (statut déjà positionné)
  // Écrivain serveur PUR : lit le stock depuis Supabase, écrit l'opération.
  // Utilisé à la fois pour l'écriture immédiate (en ligne) et pour rejouer la file.
  // Retourne { ok, err }.
  // ecrireOperation (vente/crédit/stock/dépense) vit dans src/operations.js (testable, hors React)

  // Retour / avoir : réintègre le stock et enregistre un avoir négatif
  const effectuerRetour = async (venteLog, lignesRetour) => {
    if (!boutiqueActive) return;
    const uid = boutiqueActive.id;
    const lignesOrig = venteLog.details_facture?.lignes || [];
    const totalOrigBrut = lignesOrig.reduce((s, l) => s + (l.total || 0), 0) || 1;
    const remiseOrig = venteLog.details_facture?.remise || 0;

    /* ON RÉSOUT TOUT LE CATALOGUE AVANT DE RENDRE UN SEUL FRANC.
       28 décembre 2026.

       La recherche était faite ligne par ligne, au fil de l'écriture, et
       son erreur jetée. Deux articles du même nom au catalogue donnaient
       donc « article inconnu », et cette fonction :
         · INSÉRAIT une troisième ligne du même nom, au lieu de rendre le
           stock à l'article existant ;
         · calculait la marge rendue avec un prix d'achat de 0 — donc
           elle créditait le prix de vente ENTIER comme du bénéfice perdu,
           faussant le gain de la journée.

       Un garde-fou qui touche à l'argent doit échouer FERMÉ : on refuse
       le retour entier et on dit quoi corriger, plutôt que de rembourser
       à moitié sur un stock faux. */
    const aRendre = lignesRetour.filter(l => l.qte);
    const resolusRetour = [];
    for (const l of aRendre) {
      const r = await trouverArticle({ boutiqueId: uid, id: l.produitId, nom: l.nom, marque: l.marque });
      const pourquoi = raisonIntrouvable(r, l.nom);
      // « absent du catalogue » reste permis : on recréera la ligne plus bas,
      // c'est le cas d'un article supprimé depuis la vente. L'ambiguïté et la
      // panne de lecture, elles, arrêtent tout.
      if (r.erreur || r.plusieurs) {
        setStatut(`❌ Retour impossible — ${pourquoi}. Rien n'a été remboursé ni remis en stock : corrige le catalogue, puis recommence.`);
        return;
      }
      resolusRetour.push({ ligne: l, prod: r.produit });
    }

    let refundBrut = 0, margeRendue = 0;
    const retourRates = [];
    for (const { ligne: l, prod } of resolusRetour) {
      /* L'AVOIR REND L'ARGENT : le stock doit revenir, ou se dire.
         Si cette écriture rate en silence, le client est remboursé et la
         marchandise qu'il a rapportée n'existe nulle part — elle est sur
         l'étagère, absente du stock. L'écart ne se découvre qu'à
         l'inventaire, des semaines plus tard, sans cause visible. */
      /* 30 déc. 2026 — l'addition partait du stock lu à l'affichage : une
         vente enregistrée entre-temps était écrasée, et la marchandise
         rendue effaçait celle qui venait de sortir. `rendreAuStock` relit
         et verrouille, donc les deux gestes s'additionnent. */
      const { error: eStock } = prod
        ? await rendreAuStock(prod.id, l.qte).then(r => ({ error: r.ok ? null : { message: r.err } }))
        : await supabase.from("produits").insert({ boutique_id: uid, nom: l.nom, prix_achat: 0, prix_vente: l.pu || 0, stock: l.qte });
      if (eStock) retourRates.push(`« ${l.nom} » : ${eStock.message}`);
      refundBrut += (l.pu || 0) * l.qte;
      margeRendue += ((l.pu || 0) - ((prod?.prix_achat || 0) + (prod?.frais_unitaire || 0))) * l.qte;
    }
    if (refundBrut === 0) { setStatut("⚠️ Rien à retourner."); return; }

    // Remise répartie au prorata
    const remiseProp = Math.round(remiseOrig * (refundBrut / totalOrigBrut));
    const refund = refundBrut - remiseProp;
    const marge = margeRendue - remiseProp;
    const resume = lignesRetour.filter(l => l.qte).map(l => `${l.qte}x ${l.nom}`).join(", ");

    // Vente d'origine à crédit : le retour réduit D'ABORD la dette du client
    // (plus anciennes fiches en premier). Seul le surplus éventuel — si la dette
    // était déjà remboursée — est rendu en espèces et sort de la caisse.
    let refundCaisse = refund;
    let detteReduite = 0;
    const fichesRatees = [];
    /* QUELLES FICHES ON A TOUCHÉES, ET DE COMBIEN — 27 décembre 2026.

       On ne gardait que le TOTAL retiré de la dette. Si le retour se
       révélait être une erreur, impossible de savoir quelle fiche
       avait baissé, ni de combien : annuler le retour rendait le
       stock mais laissait la dette par terre.

       On note donc le détail. L'annulation peut alors remettre chaque
       fiche exactement là où elle était. */
    const fichesTouchees = [];
    const clientOrig = venteLog.details_facture?.client;
    if (venteLog.details_facture?.type === "Vente à Crédit" && clientOrig) {
      const { data: fiches } = await supabase.from("credits").select("*").eq("boutique_id", uid).ilike("client", echapperLike(clientOrig));
      const ouvertes = (fiches || []).filter(f => (f.reste_a_payer || 0) > 0)
        .sort((a, b) => new Date(a.created_at || a.date || 0) - new Date(b.created_at || b.date || 0));
      let aDeduire = refund;
      for (const f of ouvertes) {
        if (aDeduire <= 0) break;
        const d = Math.min(aDeduire, f.reste_a_payer);
        const nouveau = f.reste_a_payer - d;
        // Retour = la vente rétrécit : on réduit aussi le total de la fiche,
        // pour que la barre « Remboursé % » (avance/total) reste juste.
        /* On ne comptait pas les échecs : une fiche qui refusait de bouger
           était quand même ajoutée à « detteReduite », et le message final
           annonçait une dette réduite qui ne l'était pas. */
        /* ══════════════════════════════════════════════════════════
           UNE DETTE SOLDÉE NE S'EFFACE PAS — 27 décembre 2026.

           Ici, la fiche était SUPPRIMÉE dès que le reste tombait à
           zéro. Le client sortait du carnet de crédits ET du suivi
           des clients, comme s'il n'avait jamais rien dû.

           Vu sur le terrain : une vente à crédit, un retour qui
           ramène la dette pile à zéro — et le nom du client s'efface
           tout seul. « On dirait quelqu'un qui a soldé. » Sauf que
           personne n'avait payé, et qu'il ne restait aucune trace
           pour le prouver.

           Pour un commerçant, l'historique des dettes EST le dossier
           de son client : qui a payé, qui a traîné, qui mérite
           crédit la prochaine fois. On ne le jette pas.

           La fiche reste donc, avec `reste_a_payer` à zéro. Les
           écrans de crédit n'affichent que les dettes ouvertes, donc
           rien ne change à l'écran — mais la mémoire, elle, reste. */
        const { error: errFiche } = await supabase.from("credits")
          .update({ reste_a_payer: nouveau, total: Math.max(0, (f.total || 0) - d) })
          .eq("id", f.id);
        if (errFiche) { fichesRatees.push(f.article || "une fiche"); continue; }
        fichesTouchees.push({ id: f.id, montant: d });
        aDeduire -= d;
        detteReduite += d;
      }
      refundCaisse = aDeduire;
    }

    // Le stock est déjà réintégré et la dette déjà réduite au-dessus. Si
    // l'avoir ne s'écrit pas, ces deux mouvements existent sans trace : le
    // commerçant ne retrouverait ni le retour ni l'argent rendu. On le dit.
    const { error: errAvoir } = await supabase.from("historique").insert({
      boutique_id: uid, heure: heure(), date_iso: todayISO(),
      texte: `↩️ Retour ${resume}${detteReduite > 0 ? " (dette réduite)" : ""}`, type: "retour",
      montant: refundCaisse, benefice_etabli: -marge,
      mode_paiement: venteLog.mode_paiement || "especes", vendeur_nom: monNom,
      details_facture: { client: clientOrig || "Client", article: resume, lignes: lignesRetour.filter(l => l.qte), total: refund, dette_reduite: detteReduite, fiches_touchees: fichesTouchees, type: "Retour / Avoir" },
    });
    if (errAvoir) {
      setStatut(`❌ Le retour n'a PAS été enregistré (${errAvoir.message}). `
        + `Attention : le stock a déjà été réintégré`
        + `${detteReduite > 0 ? ` et la dette du client réduite de ${fmt(detteReduite)}` : ""}. `
        + `Vérifie avant de recommencer.`);
      await chargerDonnees();
      return;
    }
    // Journal d'audit (action sensible : retour/avoir)
    try {
      await supabase.from("journal_audit").insert({
        boutique_id: uid, proprietaire_id: boutiqueActive.proprietaire_id || null, user_nom: monNom,
        action: "retour", details: { resume, refund, vente_origine: venteLog.id },
      });
    } catch { /* ignore si table absente */ }
    await chargerDonnees();
    const details = [
      detteReduite > 0 ? `dette du client -${fmt(detteReduite)}` : "",
      refundCaisse > 0 ? `-${fmt(refundCaisse)} remboursé en caisse` : "",
    ].filter(Boolean).join(", ");
    /* UN SEUL MESSAGE, QUI PORTE TOUT.

       L'avertissement sur les dettes non réduites était posé plus haut, puis
       ÉCRASÉ par ce message de succès : le commerçant ne le voyait jamais.
       On rassemble ici les deux choses qui ont pu résister — la dette du
       client et le stock — et on ne dit « stock réintégré » que si c'est
       vrai. */
    const soucis = [
      fichesRatees.length ? `la dette du client sur : ${fichesRatees.join(", ")}` : "",
      retourRates.length ? `le stock de : ${[...new Set(retourRates)].join(", ")}` : "",
    ].filter(Boolean);
    setStatut(soucis.length
      ? `⚠️ Retour enregistré, MAIS ${soucis.join(" et ")} n'a pas pu être corrigé. Reprends-le à la main.`
      : `✅ Retour enregistré : ${details || `-${fmt(refund)}`}, stock réintégré.`);
  };

  // Trace cachée : enregistre une modification/suppression d'un mouvement
  const loggerModif = async ({ table, cibleId, action, ancien, nouveau }) => {
    if (!boutiqueActive) return;
    try {
      await supabase.from("logs_modifications").insert({
        boutique_id: boutiqueActive.id,
        proprietaire_id: boutiqueActive.proprietaire_id || null,
        table_cible: table, cible_id: String(cibleId), action,
        ancienne_valeur: ancien || null, nouvelle_valeur: nouveau || null,
        user_nom: monNom,
      });
    } catch { /* table absente : on n'empêche pas l'action métier */ }
  };

  /* On n'interroge la table des clôtures qu'à l'ouverture du panneau,
     et pour UNE seule date : charger toutes les clôtures au démarrage
     coûterait une requête de plus à chaque lancement, pour un écran
     qu'on ouvre deux fois par mois. L'échec n'est pas bloquant — on
     se tait plutôt que d'empêcher une correction. */
  const ouvrirCorrection = async (h) => {
    setVenteAModifier(h);
    setJourCloture(false);
    if (!boutiqueActive || !h?.date_iso) return;
    try {
      const { data } = await supabase.from("clotures").select("id")
        .eq("boutique_id", boutiqueActive.id).eq("date", h.date_iso).limit(1);
      setJourCloture(!!(data && data.length));
    } catch { /* table illisible : on ne bloque pas la correction */ }
  };

  /* ══════════════════════════════════════════════════════════════
     MODIFIER UNE VENTE DÉJÀ ENREGISTRÉE — 27 décembre 2026.

     Demandé par le patron : « On doit avoir un bouton de
     modification des ventes. » Jusqu'ici, corriger une vente
     n'offrait que la SUPPRIMER ou en RETOURNER des articles. Pour
     ajouter une pièce oubliée : rien. C'est ce vide qui a poussé un
     vendeur à détourner le retour — et à effacer sans le vouloir la
     dette d'un client.

     L'ORDRE DES ÉTAPES EST CHOISI, pas subi :

       1. le STOCK d'abord, parce que c'est la seule étape qu'on
          sait défaire proprement. Si un article manque, on rend ce
          qui a déjà bougé et personne ne saura qu'on a essayé ;
       2. l'HISTORIQUE ensuite, qui est la trace de la vente ;
       3. la DETTE en dernier, et son échec se crie : c'est de
          l'argent qu'on ne réclamera jamais si on se tait.

     Le calcul lui-même vit dans src/modifVente.js, hors de React et
     de Supabase, pour pouvoir être vérifié par des tests.
     ══════════════════════════════════════════════════════════════ */
  const modifierVente = async (venteLog, maj) => {
    if (!boutiqueActive) return;
    const uid = boutiqueActive.id;
    const avant = venteLog.details_facture || {};
    const etaitCredit = (avant.type || "").includes("Crédit");

    // 1. Résoudre chaque écart vers un vrai article du stock.
    const resolus = [];
    for (const e of (maj.ecarts || [])) {
      let id = e.produitId;
      if (!id) {
        // Échouait déjà fermé, mais annonçait « introuvable » pour un
        // article bien présent, en double. On dit la vraie raison.
        const r = await trouverArticle({ boutiqueId: uid, nom: e.nom, marque: e.marque, colonnes: "id" });
        const pourquoi = raisonIntrouvable(r, e.nom);
        if (pourquoi) { setStatut(`❌ ${pourquoi}. RIEN n'a été modifié.`); return; }
        id = r.produit?.id || null;
      }
      if (!id) { setStatut(`❌ « ${e.nom} » est introuvable dans le stock. RIEN n'a été modifié.`); return; }
      resolus.push({ id, nom: e.nom, sortir: e.sortir });
    }

    /* 2. Le stock, tout ou rien. Une modification à moitié appliquée
       laisserait un stock faux sans que personne le sache. */
    const faits = [];
    for (const r of resolus) {
      const res = r.sortir > 0 ? await retirerDuStock(r.id, r.sortir) : await rendreAuStock(r.id, -r.sortir);
      if (!res.ok) {
        for (const f of faits) {
          if (f.sortir > 0) await rendreAuStock(f.id, f.sortir);
          else await retirerDuStock(f.id, -f.sortir);
        }
        setStatut(`❌ ${r.nom} : ${res.err}. RIEN n'a été modifié.`);
        return;
      }
      faits.push(r);
    }

    // 3. La trace d'audit AVANT d'écrire : on garde l'ancienne valeur entière.
    await loggerModif({ table: "historique", cibleId: venteLog.id, action: "modification", ancien: venteLog });

    // 4. La ligne d'historique.
    const details = {
      ...avant,
      client: maj.client || "Client Comptoir",
      clientPhone: maj.clientPhone,
      article: maj.resume,
      lignes: maj.lignes,
      remise: maj.remise,
      total: maj.total,
      reste: maj.credit ? maj.reste : 0,
      type: maj.credit ? "Vente à Crédit" : "Vente Comptant",
      modifiee_le: todayISO(),
      modifiee_par: monNom,
    };
    const { error: errHisto } = await supabase.from("historique").update({
      texte: maj.credit
        ? `📉 [CRÉDIT] ${maj.resume} → ${maj.client || "Client"}`
        : (maj.lignes.length > 1 ? `🔴 Vente ${maj.lignes.length} articles (${maj.resume})` : `🔴 Vendu ${maj.resume}`),
      montant: maj.credit ? maj.avance : maj.total,
      benefice_etabli: maj.gain,
      mode_paiement: maj.mode_paiement,
      date_iso: maj.date_iso,
      details_facture: details,
    }).eq("id", venteLog.id);

    if (errHisto) {
      /* Le stock a déjà bougé. On ne tente pas de le remettre : une
         deuxième série d'écritures sur un réseau qui vient de lâcher
         ferait plus de dégâts que la vérité. */
      await chargerDonnees();
      setStatut(`❌ La vente n'a PAS pu être modifiée (${errHisto.message}), MAIS le stock a déjà bougé. `
        + `Vérifie le stock de : ${resolus.map(r => r.nom).join(", ")}.`);
      return;
    }

    /* 5. La dette. Trois chemins, selon ce que la vente était et ce
       qu'elle devient. On retient l'identifiant de la fiche dans la
       vente : les prochaines modifications viseront juste, au lieu de
       retrouver la fiche par le nom du client et le montant. */
    let detteMsg = "";
    let creditId = avant.credit_id || null;

    if (!creditId && etaitCredit) {
      const { data: cands } = await supabase.from("credits").select("id, avance, reste_a_payer, created_at")
        .eq("boutique_id", uid).ilike("client", echapperLike(avant.client || ""))
        .eq("article", avant.article || "");
      creditId = choisirCreditAAnnuler(cands)?.id || null;
    }

    if (maj.credit) {
      if (creditId) {
        const { error } = await supabase.from("credits").update({
          client: maj.client, client_phone: maj.clientPhone, article: maj.resume,
          total: maj.total, avance: maj.avance, reste_a_payer: maj.reste,
          mode_paiement: maj.mode_paiement,
        }).eq("id", creditId);
        if (error) detteMsg = `la dette de ${maj.client} n'a pas suivi (${error.message})`;
      } else {
        const { data: nouv, error } = await supabase.from("credits").insert({
          boutique_id: uid, client: maj.client, client_phone: maj.clientPhone, article: maj.resume,
          total: maj.total, avance: maj.avance, reste_a_payer: maj.reste,
          date: isoVersFr(maj.date_iso), mode_paiement: maj.mode_paiement,
        }).select("id").single();
        if (error) detteMsg = `la dette de ${maj.client} n'a pas été créée (${error.message})`;
        else creditId = nouv?.id || null;
      }
    } else if (creditId) {
      /* La vente passe à comptant : la dette est éteinte. On ne la
         supprime pas — depuis aujourd'hui une fiche soldée reste au
         dossier du client. On la met simplement à zéro. */
      const { error } = await supabase.from("credits")
        .update({ reste_a_payer: 0, avance: maj.total, total: maj.total }).eq("id", creditId);
      if (error) detteMsg = `l'ancienne dette de ${avant.client} n'a pas été soldée (${error.message})`;
    }

    // On range l'identifiant de la fiche dans la vente, pour la prochaine fois.
    if (creditId && creditId !== avant.credit_id) {
      await supabase.from("historique").update({ details_facture: { ...details, credit_id: creditId } }).eq("id", venteLog.id);
    }

    await chargerDonnees();
    setStatut(detteMsg
      ? `⚠️ Vente modifiée, MAIS ${detteMsg}. Vérifie sa fiche dans Crédits avant de le relancer.`
      : `✏️ Vente modifiée : ${(maj.resumeChangements || []).join(" · ")}`);
  };

  // Suppression d'un mouvement d'historique avec réintégration du stock + audit
  const supprimerMouvement = async (h) => {
    // On agit toujours sur la boutique d'origine du mouvement (utile en vue globale)
    const uid = h.boutique_id || boutiqueActive?.id;
    if (!uid) return;

    /* LES RATÉS DU RÉAJUSTEMENT SE COLLECTENT, PUIS SE DISENT.

       Le try/catch ci-dessous avale volontairement les exceptions, pour que
       la suppression de la ligne reste possible. Mais Supabase NE LÈVE PAS :
       il renvoie { error }. Ces erreurs-là n'étaient donc pas ignorées par le
       catch — elles n'étaient pas lues du tout. L'écran annonçait « stock
       réajusté » alors que le stock n'avait pas bougé, et le commerçant
       n'avait aucune raison de vérifier.

       On garde la priorité donnée à la suppression de la ligne, mais on note
       chaque article dont le stock a résisté, et on le nomme à la fin. */
    const stockRates = [];
    // Dettes que l'annulation d'un retour n'a pas pu remettre en place.
    const detteARendre = [];

    // 1. Réintègre/retire le stock selon le type de mouvement
    try {
      if (h.type === "transfert") {
        // Une jambe de transfert : "sortie" a retiré le stock ici → on ré-ajoute ;
        // "entree" (réception ou retour de refus) a ajouté → on retire.
        const txt = h.texte || "";
        const refus = txt.includes("refusé"); // jambe de refus : fiche déjà "annule"
        let nom = "", qte = 0, sens = "";
        const d = h.details_facture;
        if (d?.produit_nom && d?.qte) {
          nom = d.produit_nom; qte = d.qte; sens = d.sens;
        } else {
          // Repli pour les anciens transferts sans données structurées
          const m = /(\d+)x\s+(.+?)\s*[→←(]/.exec(txt);
          if (m) { qte = parseInt(m[1]) || 0; nom = m[2].trim(); }
          sens = txt.includes("📤") ? "sortie" : "entree";
        }
        const effet = sens === "sortie" ? +1 : -1; // +1 = ré-ajoute, -1 = retire
        if (nom && qte) {
          /* UNE LECTURE QUI RATE EST UNE PANNE, PAS UN SILENCE.
             Voir src/articleParNom.js : un nom porté par deux articles
             faisait sauter cette correction sans un mot. */
          const r = await trouverArticleParNom(uid, nom, "id, stock");
          const pourquoi = raisonIntrouvable(r, nom);
          if (pourquoi) stockRates.push(pourquoi);
          else {
            const p = r.produit;
            const { error: e } = await supabase.from("produits").update({ stock: Math.max(0, (p.stock || 0) + effet * qte) }).eq("id", p.id);
            if (e) stockRates.push(`« ${nom} » : ${e.message}`);
          }

          // Cohérence : on repasse la fiche transfert liée en "annulé"
          // (sauf jambe de refus, déjà annulée). On cible la plus récente qui colle.
          if (!refus) {
            const champLieu = sens === "sortie" ? "source_id" : "dest_id";
            const statutsActifs = sens === "sortie" ? ["en_attente", "recu"] : ["recu"];
            const { data: fiches } = await supabase.from("transferts")
              .select("id").eq(champLieu, uid).ilike("produit_nom", echapperLike(nom)).eq("quantite", qte)
              .in("statut", statutsActifs).order("date_envoi", { ascending: false }).limit(1);
            if (fiches && fiches[0]) {
              await supabase.from("transferts").update({ statut: "annule" }).eq("id", fiches[0].id);
            }
          }
        }
      } else if (h.type === "vente") {
        /* LA VENTE AVAIT DÉCRÉMENTÉ LE STOCK → ON LE RÉ-AJOUTE.

           SAUF si elle vient d'un bon de vente. Là, le stock n'a jamais
           bougé à la vente : c'est le bon de LIVRAISON qui le fait sortir,
           parce que c'est lui qui constate le départ de la marchandise.
           Rendre ici du stock qui n'est jamais parti gonflerait l'inventaire
           en silence — le commerçant croirait avoir des articles qu'il n'a
           plus, et les vendrait.

           Ces écritures-là portent le numéro du document : c'est à ça qu'on
           les reconnaît. Pour défaire la sortie de stock, on supprime le bon
           de livraison, qui la rend proprement. */
        const vientDunDocument = Boolean(h.details_facture?.document);
        for (const l of (vientDunDocument ? [] : h.details_facture?.lignes || [])) {
          const r = await trouverArticle({ boutiqueId: uid, id: l.produitId, nom: l.nom, marque: l.marque, colonnes: "id, stock" });
          const pourquoi = raisonIntrouvable(r, l.nom);
          if (pourquoi) stockRates.push(pourquoi);
          else {
            const p = r.produit;
            // Même protection : on rend la quantité, on ne réécrit pas un total.
            const rendu = await rendreAuStock(p.id, l.qte || 0);
            const e = rendu.ok ? null : { message: rendu.err };
            if (e) stockRates.push(`« ${l.nom} » : ${e.message}`);
          }
        }
        /* Si vente à crédit, on retire LA créance liée — une seule.

           Avant, ce code supprimait « même client, même article » sans
           viser de fiche précise, donc TOUTES les fiches qui collaient.
           Un client qui avait pris deux fois la même batterie à crédit,
           deux jours différents, perdait ses DEUX dettes quand on annulait
           une seule des deux ventes. De l'argent qui disparaît du carnet
           sans que personne ne l'ait payé, et rien à l'écran pour le dire.

           On choisit donc une fiche et on la supprime par son id. Le
           montant entre dans la sélection : deux ventes du même article au
           même client peuvent différer par une remise.

           À montant et article égaux, on préfère une fiche NON ENTAMÉE :
           supprimer celle sur laquelle le client a déjà versé effacerait
           une dette que des paiements concernent encore. S'il n'y a que des
           fiches entamées, on prend la plus récente et on le DIT — le
           commerçant doit savoir qu'il vient de retirer une dette sur
           laquelle de l'argent était déjà entré. */
        if ((h.details_facture?.type || "").includes("Crédit") && h.details_facture?.client) {
          let q = supabase.from("credits").select("id, avance, reste_a_payer, created_at")
            .eq("boutique_id", uid)
            .ilike("client", echapperLike(h.details_facture.client))
            .eq("article", h.details_facture.article || "");
          const montant = h.details_facture?.total;
          if (typeof montant === "number") q = q.eq("total", montant);
          const { data: candidates } = await q;
          const cible = choisirCreditAAnnuler(candidates);
          if (cible) {
            /* L'ÉCHEC DE CETTE SUPPRESSION ÉTAIT IGNORÉ, et c'est le pire
               moment pour ça. Le reste de l'annulation a déjà eu lieu : le
               stock est remis, la ligne du journal effacée. Si la dette, elle,
               reste au carnet, le commerçant réclame à son client l'argent
               d'une vente qui n'existe plus — et rien à l'écran ne le
               prévient. On le dit, en nommant le client, pour qu'il puisse
               retirer la dette à la main. */
            const { error: errDette } = await supabase.from("credits").delete().eq("id", cible.id);
            if (errDette) {
              setStatut(`⚠️ Vente annulée, MAIS la dette de ${h.details_facture.client} est restée au carnet (${errDette.message}). Retire-la à la main, sinon tu réclameras de l'argent pour une vente annulée.`);
            } else if (cible.avance > 0) {
              setStatut(`⚠️ Vente annulée. La dette retirée avait déjà reçu ${fmt(cible.avance)} de versement : vérifie la fiche du client avant de le relancer.`);
            }
          }
        }
      } else if (h.type === "retour") {
        // Le retour avait ré-ajouté le stock → on le retire
        for (const l of (h.details_facture?.lignes || [])) {
          const r = await trouverArticle({ boutiqueId: uid, id: l.produitId, nom: l.nom, marque: l.marque, colonnes: "id, stock" });
          const pourquoi = raisonIntrouvable(r, l.nom);
          if (pourquoi) stockRates.push(pourquoi);
          else {
            const p = r.produit;
            const { error: e } = await supabase.from("produits").update({ stock: Math.max(0, (p.stock || 0) - (l.qte || 0)) }).eq("id", p.id);
            if (e) stockRates.push(`« ${l.nom} » : ${e.message}`);
          }
        }
        /* ══════════════════════════════════════════════════════════
           ET LA DETTE REVIENT AUSSI — 27 décembre 2026.

           Annuler un retour remettait le stock en place et s'arrêtait
           là. La dette que le retour avait effacée, elle, restait
           effacée. Le commerçant retrouvait son stock juste et son
           crédit toujours disparu : la moitié d'une annulation, ce
           qui est pire que rien, parce que ça a l'air fini.

           Un retour se défait maintenant en entier. */
        const touchees = h.details_facture?.fiches_touchees;
        if (Array.isArray(touchees) && touchees.length) {
          for (const t of touchees) {
            const { data: f } = await supabase.from("credits")
              .select("id, total, reste_a_payer").eq("id", t.id).maybeSingle();
            if (!f) { detteARendre.push(`${fmt(t.montant)} (fiche supprimée)`); continue; }
            const { error: e } = await supabase.from("credits").update({
              reste_a_payer: (f.reste_a_payer || 0) + (t.montant || 0),
              total: (f.total || 0) + (t.montant || 0),
            }).eq("id", f.id);
            if (e) detteARendre.push(fmt(t.montant));
          }
        } else if ((h.details_facture?.dette_reduite || 0) > 0) {
          /* Retour enregistré avant le 27 décembre 2026 : on ne sait pas
             quelle fiche avait baissé. On ne devine pas — on le dit. */
          detteARendre.push(`${fmt(h.details_facture.dette_reduite)} (retour trop ancien pour savoir quelle fiche)`);
        }
      } else if (h.type === "ajout") {
        // L'ajout avait incrémenté le stock → on le retire (parse du texte "+Nx Nom")
        const m = /\+(\d+)x\s+(.+)$/.exec(h.texte || "");
        if (m) {
          const qte = parseInt(m[1]) || 0;
          const nomAjout = m[2].trim();
          const r = await trouverArticleParNom(uid, nomAjout, "id, stock");
          const pourquoi = raisonIntrouvable(r, nomAjout);
          if (pourquoi) stockRates.push(pourquoi);
          else {
            const p = r.produit;
            const { error: e } = await supabase.from("produits").update({ stock: Math.max(0, (p.stock || 0) - qte) }).eq("id", p.id);
            if (e) stockRates.push(`« ${nomAjout} » : ${e.message}`);
          }
        }
      }
    } catch { /* on continue : la suppression de la ligne reste prioritaire */ }

    // 2. Trace cachée AVANT suppression (on garde l'ancienne valeur complète)
    await loggerModif({ table: "historique", cibleId: h.id, action: "suppression", ancien: h });

    // 3. Supprime la ligne d'historique
    // Le stock a déjà été réajusté juste au-dessus. Si la suppression échoue
    // sans qu'on le dise, le mouvement reste visible ET le stock a bougé :
    // le commerçant recommencerait, et le stock bougerait une deuxième fois.
    const { error: errSuppr } = await supabase.from("historique").delete().eq("id", h.id);
    await chargerDonnees();
    if (errSuppr) {
      setStatut(`❌ Le mouvement n'a PAS pu être supprimé (${errSuppr.message}). `
        + `Attention : le stock a déjà été réajusté — ne recommence pas sans vérifier.`);
      return;
    }
    /* La dette passe AVANT le stock dans le message : une dette qui n'est
       pas revenue, c'est de l'argent qu'on ne réclamera jamais. Un écart de
       stock se voit à l'inventaire ; une dette oubliée, non. */
    if (detteARendre.length) {
      setStatut(`⚠️ Retour annulé, MAIS la dette de ${h.details_facture?.client || "ce client"} n'a pas été remise : `
        + `${[...new Set(detteARendre)].join(", ")}. Remets-la à la main dans Crédits, sinon tu ne la réclameras jamais.`);
      return;
    }
    setStatut(stockRates.length
      ? `⚠️ Mouvement supprimé, MAIS le stock N'A PAS été réajusté — ${[...new Set(stockRates)].join(" ; ")}. Corrige-le à la main dans le stock.`
      : "🗑️ Mouvement supprimé (stock réajusté, trace conservée).");
  };

  /* ══════════════════════════════════════════════════════════════
     LE VENDEUR CORRIGE LE STOCK SANS QUITTER SA VENTE — 25 déc. 2026.

     L'écran de saisie ne parle pas à la base : il reçoit `onSubmit`, il
     reçoit maintenant celle-ci. Lui donner le client Supabase ferait de
     lui un deuxième endroit où le stock s'écrit, et le jour où la règle
     change il faudrait la changer à deux endroits.

     ON RECHARGE APRÈS : sans ça, le panier repartirait aussitôt avec les
     anciens chiffres en mémoire et buterait sur la même rupture. */
  const corrigerStocksDepuisVente = async (corrections) => {
    if (!boutiqueActive) return { ok: false, rates: ["Aucune boutique active."] };
    const r = await corrigerStocksComptes({ corrections, boutiqueId: boutiqueActive.id, monNom });
    await chargerDonnees();
    if (!r.ok) setStatut(`⚠️ Stock partiellement corrigé. À vérifier : ${r.rates.join(", ")}`);
    else if (r.sansTrace.length > 0) setStatut(`⚠️ Stock corrigé pour ${r.sansTrace.join(", ")}, mais l'inscription au journal a raté.`);
    else if (r.faits > 0) setStatut(`📋 Stock corrigé pour ${r.faits} article(s).`);
    return r;
  };

  /* Saisie via formulaire : en ligne → écrit ; hors-ligne → met en file d'attente.

     CETTE FONCTION DIT SI L'OPÉRATION EST PARTIE — 25 décembre 2026.

     « Si un article est en rupture, après avoir cliqué sur enregistrer,
     ça ne diminue pas le stock mais on perd de vue sur l'opération. »

     Le refus était correct, le message aussi. Ce qui était faux, c'est que
     l'écran de saisie vidait le panier sans attendre la réponse : six
     articles tapés, un seul à zéro, et tout était à retaper. Le vendeur
     voyait un bandeau rouge devant un formulaire vide.

     Elle renvoie donc { ok }. `ok` veut dire « l'opération est partie ou
     elle est en file », pas « tout s'est bien passé » : une opération mise
     en file EST enregistrée du point de vue du vendeur, et son panier doit
     se vider. Un refus — rupture, plafond de crédit, mémoire pleine — rend
     false, et la saisie reste à l'écran, prête à être corrigée.

     CHAQUE SORTIE RÉPOND. Une sortie muette renverrait undefined, que
     l'écran lirait comme un refus : le panier resterait après une vente
     réussie, et le vendeur l'enregistrerait une deuxième fois. */
  const enregistrerForm = async (donnees) => {
    if (!boutiqueActive) { setStatut("⚠️ Sélectionne une boutique d'abord."); return { ok: false }; }

    // Le numéro est posé AVANT le premier essai : c'est lui qui permettra
    // de rejouer l'opération sans jamais la compter deux fois.
    const opId = nouvelIdOperation();

    if (!navigator.onLine) {
      /* SI LA FILE REFUSE L'OPÉRATION, ON NE FAIT PAS SEMBLANT.
         Le stockage du téléphone peut être plein (le cache hors-ligne le
         remplit volontairement). Avant, l'écran annonçait « mise en file »
         sans vérifier : la vente n'existait nulle part. */
      const { ok: enFile, taille: n } = ajouterOutbox({ id: `op_${Date.now()}`, opId, boutiqueId: boutiqueActive.id, donnees });
      setEnAttente(n);
      if (!enFile) {
        bipErreur();
        setStatut("❌ La mémoire du téléphone est pleine : l'opération N'EST PAS enregistrée. Synchronise dès que tu as du réseau, puis recommence-la.");
        return { ok: false };
      }
      if (donnees.action === "vente") bipVente();
      setStatut(`📡 Hors-ligne — opération mise en file (${n}). Synchronisation auto au retour du réseau.`);
      return { ok: true };
    }

    setChargement(true);
    setStatut("⏳ Enregistrement...");
    let enFileReseau = false;
    const { ok, err, reseau } = await ecrireOperation(donnees, boutiqueActive.id, monNom, opId);
    if (ok) { await chargerDonnees(); if (donnees.action === "vente") bipVente(); setStatut("✅ Enregistré"); }
    else if (reseau || estPanneReseau(err)) {
      // Réseau faible : le téléphone se croit en ligne, mais rien ne passe.
      // Avant, l'opération était simplement perdue et le vendeur devait la
      // ressaisir — s'il y pensait. Elle part maintenant dans la même file
      // que le mode hors-ligne, avec son numéro : elle repartira seule, et
      // ne pourra pas être comptée deux fois.
      const { ok: enFile, taille: n } = ajouterOutbox({ id: `op_${Date.now()}`, opId, boutiqueId: boutiqueActive.id, donnees });
      setEnAttente(n);
      if (!enFile) {
        bipErreur();
        setStatut("❌ Réseau trop faible ET mémoire pleine : l'opération N'EST PAS enregistrée. Recommence-la une fois le réseau revenu.");
        setChargement(false);
        return { ok: false };
      }
      if (donnees.action === "vente") bipVente();
      setStatut(`📡 Réseau trop faible — opération mise en file (${n}). Elle partira seule dès que ça passe.`);
      enFileReseau = true;
    }
    else { bipErreur(); setStatut(`❌ ${err}`); }
    setChargement(false);
    /* `ok` seul ne suffit pas : on arrive aussi ici après une mise en file
       pour réseau faible, qui est un succès pour le vendeur. */
    return { ok: !!ok || enFileReseau };
  };

  // Rejoue la file d'attente quand le réseau revient
  /* UNE SEULE SYNCHRONISATION À LA FOIS.

     Rien n'empêchait celle-ci de repartir pendant qu'elle travaillait encore.
     Sur un réseau qui clignote — le cas normal ici — « enLigne » bascule
     plusieurs fois de suite, l'effet se redéclenche, et deux passages lisent
     LA MÊME file : rien n'en a encore été retiré, puisque le premier attend
     toujours sa réponse. La même vente part donc deux fois, et la recette du
     jour la compte deux fois.

     La garde par appareil ne rattrape pas ce cas : etapeFaite() vérifie, et
     noterEtape() n'écrit qu'APRÈS l'écriture en base. Deux passages
     simultanés franchissent tous les deux le contrôle avant que l'un ait
     noté quoi que ce soit. L'index unique de la migration 51 le refuserait
     côté base, mais l'app doit tenir sans elle.

     Un verrou par référence plutôt que par état : il doit être vu
     immédiatement par le passage suivant, sans attendre un rendu. */
  const synchroEnCours = useRef(false);

  const flushOutbox = useCallback(async () => {
    if (!navigator.onLine) return;
    if (synchroEnCours.current) return;
    const items = lireOutbox();
    if (items.length === 0) return;
    synchroEnCours.current = true;
    try {
      setStatut(`🔄 Synchronisation de ${items.length} opération(s)...`);
      let echecs = 0;
      for (const it of items) {
        // `it.opId` : le même numéro qu'au premier essai. S'il est déjà passé
        // en base, ecrireOperation le voit et ne refait rien.
        const { ok } = await ecrireOperation(it.donnees, it.boutiqueId, monNom, it.opId || null);
        if (ok) retirerOutbox(it.id);
        else echecs++;
      }
      setEnAttente(tailleOutbox());
      // Remonte aussi en base les clients/promos/bons gardés en local (filet de sécurité)
      const restantsFilet = await synchroniserFilets(boutiqueActive?.id);
      setEnAttenteFilet(restantsFilet);
      await chargerDonnees();
      setStatut(echecs > 0 ? `⚠️ Synchro terminée, ${echecs} opération(s) en échec.` : "✅ Tout est synchronisé.");
    } finally {
      // Le verrou se lève quoi qu'il arrive : une erreur au milieu ne doit
      // pas bloquer toutes les synchronisations suivantes.
      synchroEnCours.current = false;
    }
  }, [chargerDonnees, boutiqueActive]); // eslint-disable-line react-hooks/exhaustive-deps

  // Synchronise dès que le réseau revient (ou au démarrage si file non vide)
  useEffect(() => { if (enLigne) flushOutbox(); }, [enLigne, flushOutbox]);
  // Tient à jour le compteur d'éléments locaux à synchroniser
  useEffect(() => { setEnAttenteFilet(tailleFilet(boutiqueActive?.id)); }, [boutiqueActive]);

  const deconnecter = async () => {
    // Se déconnecter retire SA PROPRE entrée de l'appareil, pas celle des
    // autres : au comptoir, le départ d'un vendeur ne doit pas mettre toute
    // l'équipe dehors.
    const monEmail = session?.user?.email;
    const restants = monEmail ? retirerCompte(monEmail) : (retirerVerrou(), 0);
    oublierCode();
    oublierCompteActif();
    // S'il reste quelqu'un, on revient à la liste « Qui travaille ? ».
    setVerrouille(restants > 0);
    // Portée locale : révoquer globalement invaliderait les jetons chiffrés
    // des autres appareils de la même personne pour rien.
    await supabase.auth.signOut({ scope: "local" });
    setSession(null);
    setBoutiques([]);
    setBoutiqueActive(null);
    setVueGlobale(false);
    setAbonnement(null);
    setEstProprio(false);
  };

  // Passer la main à quelqu'un d'autre, sans rien effacer. La session en cours
  // est fermée localement ; le paquet chiffré de chacun, lui, reste en place.
  const changerDePersonne = async () => {
    oublierCode();
    oublierCompteActif();
    await supabase.auth.signOut({ scope: "local" });
    setSession(null);
    setBoutiques([]);
    setBoutiqueActive(null);
    setVueGlobale(false);
    setAbonnement(null);
    setEstProprio(false);
    setCompteOuvert(false);
    setVerrouille(true);
  };

  // ---- VERROU : avant l'écran de connexion ET avant l'app ----
  // Un code posé sur cet appareil = la session n'existe qu'en mémoire. Tant
  // qu'on n'a pas ouvert le verrou, il n'y a rien à montrer.
  if (verrouille && !ajoutPersonne) {
    const gens = listeComptes();
    return (
      <Verrou
        mode="ouvrir"
        comptes={gens}
        nom={gens.length === 1 ? (gens[0].nom || "") : ""}
        message={msgVerrou}
        essais={essaisVerrou}
        onAjouter={() => { setAjoutPersonne(true); setMsgVerrou(""); }}
        onValider={async (code, emailChoisi) => {
          const r = await ouvrirVerrou(code, emailChoisi);
          if (!r.ok) {
            setEssaisVerrou(r.essais || 0);
            // Code effacé après trop d'essais : s'il reste du monde sur
            // l'appareil, on retourne à la liste au lieu de tout fermer.
            if (r.efface) {
              const reste = listeComptes().length;
              setVerrouille(reste > 0);
              setMsgVerrou(r.err);
            }
            return r;
          }
          // Le code a déchiffré le jeton : on rouvre la vraie session Supabase.
          const { data, error } = await supabase.auth.refreshSession({ refresh_token: r.refreshToken });
          if (error || !data?.session) {
            // Jeton périmé (projet en pause, session révoquée…) : le code est
            // bon mais ne vaut plus rien. On repasse par email + mot de passe.
            if (emailChoisi) retirerCompte(emailChoisi); else retirerVerrou();
            setVerrouille(false);
            setMsgVerrou("Ta session a expiré. Reconnecte-toi une fois, ton code sera recréé.");
            return { ok: false, err: "Session expirée." };
          }
          memoriserCode(code);
          // Supabase a fourni un NOUVEAU jeton : sans ce rechiffrement, le
          // prochain déverrouillage échouerait.
          await rafraichirVerrou(code, data.session.refresh_token, emailChoisi);
          setSession(data.session);
          setVerrouille(false);
          setMsgVerrou("");
          setEssaisVerrou(0);
          return { ok: true };
        }}
        onOublie={() => {
          // « J'ai oublié mon code » ne concerne que celui qui le dit.
          const vise = listeComptes().length === 1 ? listeComptes()[0].email : null;
          if (vise) retirerCompte(vise); 
          setVerrouille(false);
          setMsgVerrou("");
        }}
      />
    );
  }

  // Tant qu'on ne sait pas si quelqu'un est connecté, on prolonge l'écran
  // d'accueil de index.html — même dégradé, aucune rupture visible.
  if (!sessionVerifiee) {
    return (
      <div style={{ position: "fixed", inset: 0, background: "linear-gradient(135deg,#0B3A31 0%,#14624A 100%)",
        display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ color: "rgba(255,255,255,0.9)", fontSize: 22, fontWeight: 700, letterSpacing: -0.3 }}>Gollam</div>
      </div>
    );
  }

  if (!session) return <Auth />;

  // ---- Création du code, après connexion ----
  if (creationCode) {
    return (
      <Verrou
        mode="creer"
        onAnnuler={() => setCreationCode(false)}
        onValider={async (code) => {
          const { data } = await supabase.auth.getSession();
          const jeton = data?.session?.refresh_token;
          const r = await poserVerrou({ code, refreshToken: jeton, nom: monNom, email: session.user.email });
          if (!r.ok) return r;
          // On verrouille tout de suite : ça purge la session du disque (le
          // client repart en mémoire au prochain chargement) et ça prouve à la
          // personne que son code marche, pendant qu'elle s'en souvient encore.
          memoriserCode(code);
          setCreationCode(false);
          setAjoutPersonne(false);
          setStatut(listeComptes().length > 1
            ? `Code créé. Tu apparais maintenant dans la liste de cet appareil (${listeComptes().length} personnes).`
            : "Code créé. Il te sera demandé à chaque ouverture.");
          return { ok: true };
        }}
      />
    );
  }

  // Écran de définition d'un nouveau mot de passe (après clic sur le lien email)
  if (recovery) {
    return (
      <div style={{ background: C.bg, minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", padding: 20, fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" }}>
        <div style={{ width: "100%", maxWidth: 380 }}>
          <div style={{ textAlign: "center", marginBottom: 20 }}>
            <div style={{ marginBottom: 8, color: C.green }}><Icone nom="cle" taille={34} /></div>
            <div style={{ fontSize: 18, fontWeight: "bold", color: C.text }}>Nouveau mot de passe</div>
          </div>
          <div style={{ background: C.surface, borderRadius: 12, border: `1px solid ${C.border}`, padding: 20 }}>
            <div style={{ position: "relative", marginBottom: 12 }}>
              <input type={voirMdp ? "text" : "password"} value={nouveauMdp} onChange={e => setNouveauMdp(e.target.value)}
                placeholder="Ton nouveau mot de passe"
                style={{ width: "100%", padding: "10px 44px 10px 14px", background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 8, color: C.text, fontSize: 13, boxSizing: "border-box", outline: "none" }} />
              <button type="button" onClick={() => setVoirMdp(v => !v)}
                aria-label={voirMdp ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                style={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)", background: "transparent", border: "none", cursor: "pointer", color: C.muted, display: "inline-flex", alignItems: "center" }}>
                <Icone nom={voirMdp ? "oeil_ferme" : "oeil"} taille={18} />
              </button>
            </div>
            {statut && <div style={{ fontSize: 12, textAlign: "center", marginBottom: 10, color: statut.startsWith("❌") || statut.startsWith("⚠️") ? C.red : C.green }}>{statut}</div>}
            <button onClick={definirNouveauMdp}
              style={{ width: "100%", padding: 12, background: C.green, color: C.bg, border: "none", borderRadius: 8, fontWeight: "bold", fontSize: 14, cursor: "pointer" }}>
              Valider
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Abonnement : on bloque le propriétaire si son essai/abonnement est expiré.
  // Mais il reste libre de travailler dans les boutiques d'AUTRES patrons où il
  // est employé — c'est leur abonnement à eux qui compte, pas le sien.
  const boutiquesEmploye = boutiques.filter(b => b.proprietaire_id !== session.user.id);
  const surBoutiqueDunAutre = !vueGlobale && boutiqueActive && boutiqueActive.proprietaire_id !== session.user.id;
  const aboExpire = estProprio && abonnement && new Date(abonnement.date_fin) <= new Date() && !surBoutiqueDunAutre;
  // L'expiration ne bloque plus l'application : elle fait retomber le compte en
  // plan gratuit. L'offre est montrée UNE fois, puis le commerçant travaille.
  // Un mur ferait perdre le client définitivement, avec ses données ; le plan
  // gratuit le garde, et il paiera le jour où il embauchera.
  const offreDejaVue = abonnement && offreVue === String(abonnement.date_fin);
  if (voirOffres || (aboExpire && !offreDejaVue)) {
    const statsPaywall = {
      boutiques: boutiques.length,
      produits: produits.length,
      ventes: historique.filter(h => h.type === "vente").length,
      ca: kpi.ca,
    };
    return <Paywall abonnement={abonnement} nomBoutique={boutiques[0]?.nom} email={session.user.email} stats={statsPaywall}
      boutiquesEmploye={boutiquesEmploye}
      nbBoutiques={boutiques.length || 1}
      consultation={voirOffres && !aboExpire}
      onAllerBoutique={(b) => { setVueGlobale(false); setBoutiqueActive(b); setOnglet("saisie"); }}
      onContinuerGratuit={() => {
        setVoirOffres(false);
        const cle = String(abonnement?.date_fin || "");
        setOffreVue(cle);
        try { localStorage.setItem("gollam_offre_vue", cle); } catch { /* navigation privée */ }
      }}
      onDeconnexion={deconnecter} />;
  }

  /* La lecture a échoué et rien n'est en cache : on ne propose SURTOUT pas
     de créer une boutique — on propose de réessayer. */
  if (boutiquesChargees && boutiquesIllisibles && boutiques.length === 0) {
    return (
      <div style={{ background: C.bg, color: C.text, minHeight: "100dvh", display: "flex", alignItems: "center",
        justifyContent: "center", padding: 24, fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" }}>
        <div style={{ ...styleCarte(), padding: 24, maxWidth: 400, width: "100%", textAlign: "center" }}>
          <div style={{ color: C.red, marginBottom: 10 }}><Icone nom="alerte" taille={40} /></div>
          <div style={{ fontSize: 18, fontWeight: "bold", marginBottom: 8 }}>Impossible de lire tes boutiques</div>
          <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.5, marginBottom: 18 }}>
            Le réseau n'a pas répondu. Tes boutiques et tes données sont intactes —
            elles sont enregistrées en ligne, pas dans ce téléphone.
            <br /><br />
            <strong>Ne crée pas de nouvelle boutique :</strong> tu te retrouverais avec deux fois la même.
            Rapproche-toi du réseau et réessaie.
          </div>
          <button onClick={() => { setBoutiquesChargees(false); setRechargerBoutiques(n => n + 1); }}
            style={{ width: "100%", minHeight: 48, background: C.green, color: "#fff", border: "none",
              borderRadius: R.bouton, fontSize: 15, fontWeight: "bold", cursor: "pointer" }}>
            Réessayer
          </button>
          <button onClick={deconnecter}
            style={{ width: "100%", minHeight: 44, marginTop: 10, background: "transparent", color: C.muted,
              border: `1px solid ${C.border}`, borderRadius: R.bouton, fontSize: 13, cursor: "pointer" }}>
            Se déconnecter
          </button>
        </div>
      </div>
    );
  }

  // Aucune boutique : compte neuf, données supprimées, ou employé pas encore rattaché
  if (boutiquesChargees && boutiques.length === 0) {
    return <PremiereBoutique
      email={session.user.email}
      proprietaireId={session.user.id}
      onCreated={(b) => {
        // On relance le chargement : la boutique est prise en compte et
        // l'essai gratuit est créé au passage (comme à l'inscription).
        setBoutiqueActive(b);
        setBoutiquesChargees(false);
        setRechargerBoutiques(n => n + 1);
      }}
      onRafraichir={() => { setBoutiquesChargees(false); setRechargerBoutiques(n => n + 1); }}
      onLogout={deconnecter}
    />;
  }

  // Onboarding au tout premier lancement (propriétaire)
  if (estProprio && montrerOnboarding) {
    return <Onboarding onFini={() => setMontrerOnboarding(false)} />;
  }
  const joursRestants = abonnement ? Math.max(0, Math.ceil((new Date(abonnement.date_fin) - new Date()) / 86400000)) : null;
  // Réponse du serveur si la migration 43 est passée ; sinon repli sur l'email.
  // !!ADMIN_EMAIL : sans cette garde, un ADMIN_EMAIL vide égalerait un email
  // vide et donnerait l'onglet Admin à n'importe qui.
  const estAdmin = adminServeur !== null
    ? adminServeur
    : (!!ADMIN_EMAIL && (session.user.email || "").toLowerCase() === ADMIN_EMAIL);

  const estEntrepot = !vueGlobale && boutiqueActive?.type === "entrepot";
  const estPatron = monRole === "proprietaire" || monRole === "gerant";

  // Permissions effectives de l'utilisateur sur la boutique active
  /* ══════════════════════════════════════════════════════════════
     LA VUE GLOBALE NE DONNE PLUS LES DROITS DU PROPRIÉTAIRE
     24 décembre 2026.

     L'ancienne ligne disait `estOwner: estOwner || vueGlobale`. Elle
     traitait QUICONQUE regarde toutes les boutiques comme le
     propriétaire — et `permsDe` répond alors « il a tout ».

     Conséquence : un gérant à qui le patron avait DÉCOCHÉ le prix
     d'achat ou le bénéfice les récupérait tous les deux en cliquant
     sur « Toutes les boutiques ». Les réglages personnalisés
     sautaient. Une porte de service, ouverte sans le vouloir.

     Maintenant on pose la vraie question : EST-CE QUE TOUT CE QUE JE
     REGARDE M'APPARTIENT ? Si oui, je suis chez moi et j'ai tout. Si
     une seule boutique affichée n'est pas la mienne, ce sont MES
     permissions d'employé qui s'appliquent.

     `boutiques.length > 0` compte : sur une liste vide, `every`
     répond vrai, et on donnerait tout à quelqu'un qui n'a rien. */
  const estOwner = vueGlobale
    ? boutiques.length > 0 && boutiques.every(b => b.proprietaire_id === session.user.id)
    : (boutiqueActive?.proprietaire_id === session.user.id);
  const monMembre = mesMembres.find(x => x.boutique_id === boutiqueActive?.id);
  const perms = permsDe({ estOwner, role: monRole, permissions: monMembre?.permissions });

  /* TOUT OU RIEN POUR L'ADMIN, MÊME SUR L'EXISTANT — 1er janvier 2027.
     Si mon email (l'administrateur de Gollam) est membre d'une boutique
     qui n'est pas la mienne mais n'y a PAS tous les accès, l'accès est
     SUSPENDU : le patron doit me donner tout, ou me retirer. Pas d'accès
     partiel pour l'admin. Ça ne fait que RESTREINDRE mon propre écran —
     ça n'accorde jamais rien sans l'accord du patron. */
  const accesAdminSuspendu = calcAccesAdminSuspendu({ estAdmin, estOwner, vueGlobale, monMembre });

  /* QUI PEUT RASSEMBLER LES BOUTIQUES. Le propriétaire toujours — son
     accès tient à son rôle, pour qu'une case décochée par mégarde ne
     puisse pas lui fermer sa propre vue d'ensemble. Les autres, à qui
     il a donné la clé, et à personne d'autre. Même règle que le
     journal, juste au-dessus. */
  const peutVoirToutes = monRole === "proprietaire" || perms.boutiques_toutes_voir;
  // Le plan passe AVANT les permissions : un propriétaire a tous les droits sur
  // sa boutique, mais le plan gratuit ne montre pas les bénéfices. C'est la
  // démangeaison quotidienne qui fait passer au Pro.
  // Sur la boutique d'un autre, c'est SON abonnement qui compte, pas le mien.
  const plan = planEffectif(surBoutiqueDunAutre || !estProprio ? (planBoutique || abonnement) : abonnement);
  const peutVoirBenefice = perms.benefice_voir && planAutorise(plan, "benefices");

  // Onglet → fonction verrouillée par le plan. Un onglet absent de cette table
  // est gratuit (ventes, stock, crédits, entrées, sorties, recherche).
  const VERROU_ONGLET = {
    transferts: "transferts", fournisseurs: "fournisseurs", dettes_fourn: "dettes_fourn",
    documents: "documents", chat: "messages", caisse: "cloture", inventaire: "inventaire",
    stats: "statistiques", bons_commande: "bons_commande", promotions: "promotions", tranches: "promotions", taxes: "documents",
    journal: "journal",
  };
  const ouvert = (fonction) => planAutorise(plan, fonction);
  /* ══════════════════════════════════════════════════════════════
     ON NE VERROUILLE PAS CE QU'ON N'A PAS ENCORE LU
     24 décembre 2026.

     `abonnement` vaut `null` au démarrage, et `planEffectif(null)`
     répond « gratuit ». Autrement dit, pendant tout le temps du
     chargement, un client du plan Pro était traité comme un client
     gratuit — et voyait le mur « Voir les offres » s'afficher sur ses
     propres documents avant de disparaître.

     Sur une connexion lente, ça dure plusieurs secondes. Et c'est la
     PREMIÈRE chose qu'il voit en ouvrant l'application.

     `boutiquesChargees` dit que la lecture est finie, réussie ou non.
     Tant qu'elle ne l'est pas, on n'affirme rien : on n'ouvre pas non
     plus, on attend. Un doute sur les droits de quelqu'un ne doit
     jamais se trancher contre lui par défaut. */
  const fonctionVerrouillee = boutiquesChargees && VERROU_ONGLET[onglet] && !ouvert(VERROU_ONGLET[onglet])
    ? VERROU_ONGLET[onglet] : null;
  const recepAttente = compterReceptionsEnAttente(transferts,
    { boutiqueId: boutiqueActive?.id, vueGlobale });

  // Tout est calculé à partir de ce qui est déjà en mémoire : pas de requête,
  // et la cloche reste juste hors connexion.
  //
  // PAS de useMemo ici : on est après les sorties anticipées du composant
  // (écran d'offre, écran de connexion). Un hook placé à cet endroit n'est pas
  // appelé à chaque rendu, et React refuse — "Rendered more hooks than during
  // the previous render". Ces filtres sur des tableaux déjà en mémoire ne
  // coûtent rien.

  // Onglets selon le rôle : un vendeur a un accès restreint
  const tabsPatron = [
    { id: "dashboard", title: t("accueil") },
    { id: "saisie", title: t("saisie") },
    { id: "transferts", title: t("transferts"), badge: recepAttente },
    { id: "historique", title: t("historique") },
    { id: "stock", title: t("stock") },
    { id: "fournisseurs", title: t("reassort"), badge: compterReassort(produits) },
    { id: "bons_commande", title: "Bons de commande" },
    { id: "dettes_fourn", title: "Dettes fournisseurs" },
    { id: "entrees", title: "Entrées de stock" },
    { id: "sorties", title: "Ajustements" },
    { id: "promotions", title: "Promotions" },
    { id: "tranches", title: "Tranches de prix" },
    { id: "taxes", title: "Taxes" },
    { id: "factures_fourn", title: "Factures fournisseurs" },
    { id: "credits", title: t("credits"), badge: compterDettesOuvertes(credits) },
    { id: "documents", title: t("documents") },
    { id: "chat", title: "Clients & Messages", badge: msgNonLus },
    { id: "equipe", title: t("equipe") },
    { id: "caisse", title: t("caisse") },
    { id: "inventaire", title: t("inventaire") },
    { id: "stats", title: t("stats") },
    { id: "graphiques", title: "Graphiques" },
    /* LE JOURNAL : LE PROPRIÉTAIRE TOUJOURS, UN GÉRANT SEULEMENT S'IL A
       LA CLÉ. Décidé le 23 déc. 2026 (« les 2 »). Le rôle passe avant la
       clé pour le propriétaire : une case décochée par mégarde ne doit
       pas pouvoir lui fermer son propre journal. */
    ...(monRole === "proprietaire" || perms.journal_voir ? [{ id: "journal", title: "Journal" }] : []),
    ...(estAdmin ? [{ id: "admin", title: t("admin") }] : []),
  ];
  // Onglets du vendeur filtrés selon ses permissions
  const tabsVendeur = [
    { id: "saisie", title: t("vendre") },
    { id: "historique", title: t("historique") },
    perms.stock_modifier && { id: "stock", title: t("stock") },
    perms.stock_modifier && { id: "entrees", title: "Entrées de stock" },
    perms.stock_modifier && { id: "sorties", title: "Ajustements" },
    perms.credit_accorder && { id: "credits", title: t("credits"), badge: compterDettesOuvertes(credits) },
    perms.documents_emettre && { id: "documents", title: t("documents") },
    { id: "chat", title: t("chat"), badge: msgNonLus },
    perms.caisse_voir && { id: "caisse", title: t("caisse") },
  ].filter(Boolean);
  const tabs = estPatron ? tabsPatron : tabsVendeur;

  // Écrans fusionnés : plusieurs onglets derrière UNE entrée de menu, avec une
  // barre de sous-onglets en haut du contenu. Les écrans eux-mêmes ne changent
  // pas — seul le chemin pour y arriver est raccourci.
  const GROUPES_ECRANS = [
    /* DÉPLIÉ SUR ORDINATEUR, REPLIÉ SUR TÉLÉPHONE — 22 déc. 2026.

       Les quatre opérations de stock existaient déjà, mais derrière une
       seule entrée : on ne devinait pas qu'elles étaient là.

       Sur un ordinateur, la barre latérale a de la place : les quatre
       s'affichent, et on voit d'un coup ce que l'application sait faire.
       Sur un téléphone tenu d'une main dans une boutique, quatre lignes
       de plus sont quatre lignes à faire défiler avec un client qui
       attend — elles restent donc groupées, avec leurs sous-onglets.

       LES RAPPORTS RESTENT GROUPÉS PARTOUT, et ce n'est pas un oubli :
       une sortie de stock se fait plusieurs fois par jour et doit se
       voir, un rapport s'ouvre une fois par semaine. */
    ...(estBureau ? [] : [
      { title: "Mouvements de stock", icone: "transferts", membres: ["entrees", "sorties", "transferts", "inventaire"] },
    ]),
    { title: "Rapports", icone: "stats", membres: ["historique", "stats", "graphiques"] },
  ];
  const groupeDe = (id) => GROUPES_ECRANS.find(g => g.membres.includes(id));
  // Liste servant à construire les menus : les membres d'un groupe sont
  // remplacés par une entrée unique, portée par leur premier membre présent.
  const tabsMenu = (() => {
    const faits = new Set();
    return tabs.reduce((acc, t) => {
      const g = groupeDe(t.id);
      if (!g) { acc.push(t); return acc; }
      if (faits.has(g.title)) return acc;
      faits.add(g.title);
      const presents = g.membres.map(id => tabs.find(x => x.id === id)).filter(Boolean);
      acc.push({
        id: presents[0].id, title: g.title, icone: g.icone, groupe: g.title,
        badge: presents.reduce((s, x) => s + (x.badge || 0), 0),
      });
      return acc;
    }, []);
  })();
  // Sous-onglets du groupe en cours (rien si l'écran n'appartient à aucun groupe)
  const groupeActif = groupeDe(onglet);
  const sousOnglets = groupeActif
    ? groupeActif.membres.map(id => tabs.find(t => t.id === id)).filter(Boolean)
    : [];

  // Barre du bas = 4 principaux + bouton "Plus" (le reste dans un menu)
  const idsPrimaires = estPatron ? ["dashboard", "saisie", "stock", "credits"] : ["saisie", ...(perms.stock_modifier ? ["stock"] : []), ...(perms.credit_accorder ? ["credits"] : []), ...(perms.caisse_voir ? ["caisse"] : [])].slice(0, 4);
  // Sur ordinateur : la barre du bas devient une barre latérale et TOUS les
  // onglets y tiennent (plus besoin du menu « ⋯ Plus »).
  const primaires = estBureau ? tabsMenu : idsPrimaires.map(id => tabsMenu.find(t => t.id === id)).filter(Boolean);
  const secondaires = estBureau ? [] : tabsMenu.filter(t => !idsPrimaires.includes(t.id));

  // Rangement du menu de bureau par métier (inspiré des ERP : Acteurs, Stock…)
  const SECTIONS_NAV = [
    { titre: "Accueil", ids: ["dashboard"], extras: [{ id: "__profil", icone: "profil", title: "Mon profil", action: () => setCompteOuvert(true) }] },
    { titre: "Ventes", ids: ["saisie", "credits", "documents", "promotions"] },
    // "historique" porte son groupe (Rapports). Sur téléphone, "entrees"
    // porte le groupe Mouvements ; sur ordinateur les quatre sont dépliées,
    // et les identifiants absents sont simplement ignorés ici.
    { titre: "Stock", ids: ["stock", "entrees", "sorties", "transferts", "inventaire", "tranches"] },
    { titre: "Réglages", ids: ["taxes"] },
    { titre: "Achats", ids: ["fournisseurs", "bons_commande", "factures_fourn", "dettes_fourn"] },
    { titre: "Acteurs", ids: ["chat", "equipe"] },
    { titre: "Rapports", ids: ["historique"] },
    { titre: "Trésorerie", ids: ["caisse"] },
    { titre: "Contrôle", ids: ["journal", "admin"] },
  ];
  const groupesNav = (() => {
    const places = new Set();
    const groupes = SECTIONS_NAV.map(s => {
      const liste = s.ids.map(id => tabsMenu.find(t => t.id === id)).filter(Boolean);
      liste.forEach(t => places.add(t.id));
      // Entrées spéciales (ex : Mon profil, qui ouvre un panneau au lieu d'un onglet)
      const complet = liste.length > 0 ? [...liste, ...(s.extras || [])] : [];
      return { titre: s.titre, tabs: complet };
    }).filter(g => g.tabs.length > 0);
    const restants = tabsMenu.filter(t => !places.has(t.id)); // filet : rien ne disparaît
    if (restants.length) groupes.push({ titre: "Autres", tabs: restants });
    return groupes;
  })();

  // Menu « Plus » du téléphone : mêmes sections que la barre d'ordinateur,
  // limitées aux onglets qui ne sont pas déjà dans la barre du bas.
  const groupesPlus = (() => {
    const ids = new Set(secondaires.map(t => t.id));
    const vus = new Set();
    const groupes = SECTIONS_NAV.map(s => {
      const liste = s.ids.filter(id => ids.has(id)).map(id => tabsMenu.find(t => t.id === id)).filter(Boolean);
      liste.forEach(t => vus.add(t.id));
      return { titre: s.titre, tabs: liste };
    }).filter(g => g.tabs.length > 0);
    const restants = secondaires.filter(t => !vus.has(t.id)); // filet : rien ne disparaît
    if (restants.length) groupes.push({ titre: "Autres", tabs: restants });
    return groupes;
  })();

  // Une entrée groupée s'allume dès qu'on est sur l'un de ses écrans
  const estActif = (tab) => !tab.action && (tab.groupe
    ? (groupeActif && groupeActif.title === tab.groupe)
    : onglet === tab.id);

  // Un onglet de la barre (identique en bas sur téléphone et à gauche sur ordinateur)
  const boutonOnglet = (tab) => {
    const actif = estActif(tab);
    return (
      <button key={tab.id} onClick={() => { if (tab.action) { tab.action(); return; } setOnglet(tab.id); setMenuPlus(false); }} className={`nav-btn${actif ? " nav-btn-actif" : ""}`}
        style={{ flex: 1, padding: "8px 2px 7px", background: "transparent", border: "none", cursor: "pointer", position: "relative" }}>
        <div className="nav-ico" style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
          <span style={{
            width: 34, height: 26, borderRadius: 999, display: "inline-flex", alignItems: "center", justifyContent: "center",
            background: actif ? C.vertClair : "transparent", color: actif ? C.green : C.muted,
            transition: "background 0.2s ease, color 0.2s ease",
          }}>
            <Icone nom={tab.icone || tab.id} taille={20} />
          </span>
        </div>
        <div className="nav-txt" style={{ fontSize: 11, color: actif ? C.green : C.muted, marginTop: 3, fontWeight: actif ? 600 : 400 }}>{tab.title}</div>
        {tab.badge > 0 && (
          <div className="nav-badge" style={{ position: "absolute", top: 2, right: "50%", transform: "translateX(9px)", background: C.red, color: "#fff", fontSize: 11, minWidth: 18, height: 18, padding: "0 5px", borderRadius: 9, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: "bold", animation: "popIn 0.2s ease" }}>{tab.badge}</div>
        )}
        {actif && <div className="nav-actif" style={{ position: "absolute", bottom: 0, left: "25%", right: "25%", height: 2.5, background: C.green, borderRadius: 2, boxShadow: `0 0 8px ${C.green}` }} />}
      </button>
    );
  };
  const badgeSecondaire = secondaires.some(t => t.badge > 0);
  /* Bouton « Nouvelle vente » flottant.

     Il s'affichait PARTOUT sauf sur la saisie. Un bouton flottant recouvre ce
     qu'il survole : dans les messages, il tombait pile sur la zone où l'on
     écrit, et il fallait faire défiler pour pouvoir taper. Signalé par le
     patron le 9 déc. 2026.

     On passe donc d'une liste d'écrans INTERDITS à une liste d'écrans
     AUTORISÉS. C'est volontairement l'inverse : avec une liste d'interdits,
     chaque nouvel écran ajouté plus tard héritait du bouton par défaut, et
     le problème revenait sans que personne ne l'ait décidé.

     Les quatre retenus sont des écrans de CONSULTATION — on y regarde une
     liste, et vendre juste après est naturel. Aucun n'a de champ de saisie en
     bas que le bouton pourrait couvrir. Partout ailleurs (messages, clôture,
     inventaire, documents, fournisseurs, transferts, bons de commande…) on
     est en train de remplir quelque chose : le bouton gênerait plus qu'il ne
     servirait, et la barre du bas reste à un geste. */
  const ECRANS_AVEC_BOUTON_VENTE = ["dashboard", "stock", "credits", "historique"];
  const fabVente = !estBureau && ECRANS_AVEC_BOUTON_VENTE.includes(onglet)
    && !menuPlus && !compteOuvert && tabs.some(t => t.id === "saisie");
  // Le chat flottant ne sort que sur l'accueil : partout ailleurs il
  // couvrirait une liste. Il suit les memes regles que le bouton de vente.
  /* « accueil » est le TITRE affiché de cet onglet, son identifiant est
     « dashboard ». La condition n'a donc jamais été vraie et ce bouton ne
     s'est jamais affiché, depuis le jour où il a été écrit. Trouvé le
     9 déc. 2026 en replaçant le bouton de vente. */
  const fabChat = !estBureau && onglet === "dashboard" && !menuPlus && !compteOuvert
    && tabs.some(t => t.id === "chat");

  // Y a-t-il réellement un autre lieu où aller ? La vue globale compte comme
  // une destination pour le patron qui a plusieurs boutiques.
  const plusieursLieux = boutiques.length > 1;

  const titreLieu = (
    <>
      <div style={{ fontSize: 17, fontWeight: 700, color: "#FFFFFF", letterSpacing: -0.2,
        overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {vueGlobale ? <><Icone nom="boutique" taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />Toutes les boutiques</>
          : <><Icone nom={boutiqueActive?.type === "entrepot" ? "stock" : "boutique"} taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />{boutiqueActive?.nom || "Ma boutique"}</>}
        {plusieursLieux && <span style={{ fontSize: 12, opacity: 0.7, marginLeft: 6 }}>▾</span>}
      </div>
      <div style={{ fontSize: 11, color: "rgba(255,255,255,0.75)",
        overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {vueGlobale ? `${boutiques.length} lieu(x) · Gollam`
          : [boutiqueActive?.ville, "Gollam"].filter(Boolean).join(" · ")}
      </div>
    </>
  );

  // Si le vendeur est sur un onglet interdit, le ramener sur "saisie"
  if (!tabs.some(t => t.id === onglet)) {
    // évite une boucle : on ne reset que si nécessaire
    if (onglet !== "saisie") setTimeout(() => setOnglet("saisie"), 0);
  }

  return (
    <ContexteCouches.Provider value={apiCouches}>
    <div className="app-shell" style={{ background: C.bg, color: C.text, minHeight: "100dvh", fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif", maxWidth: 480, margin: "0 auto" }}>

      {/* Deux rangées : le nom du lieu a la première pour lui seul. Sur une
          seule rangée, dès qu'une pastille apparaissait (essai, file
          d'attente), « ENTREPOT PRINCIPAL ADJAME » tombait à « EN… ».
          Le lieu où l'on travaille passe avant les chiffres. */}
      <div className="app-header" style={{ background: DEGRADE, padding: "12px 16px 14px", paddingTop: "calc(12px + var(--marge-haut))", borderRadius: "0 0 20px 20px", position: "sticky", top: 0, zIndex: 100, display: "flex", flexDirection: "column", gap: 8, boxShadow: OMBRE.header }}>
       <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        {/* En-tête : le NOM DU LIEU d'abord, « Gollam » en dessous.
            Avant, l'en-tête annonçait le nom de l'app — information inutile à
            quelqu'un qui l'a déjà ouverte — et le lieu actif n'était écrit
            NULLE PART sur les écrans : il fallait ouvrir Mon compte pour
            savoir dans quelle boutique on travaillait. Avec deux boutiques et
            un entrepôt, une vente pouvait être enregistrée au mauvais endroit
            sans que personne ne s'en aperçoive. Le titre est cliquable : il
            mène à l'endroit où l'on change de boutique. */}
        {/* Le titre menait aux RÉGLAGES — exactement ce que fait déjà l'icône
            juste à côté. Deux chemins pour une seule chose, et le patron l'a
            relevé : on touche le nom du lieu, c'est l'écran des paramètres qui
            sort. Le titre mène maintenant au CHANGEMENT DE LIEU, ce qu'il
            annonce. L'icône garde les réglages : un chemin, une fonction.

            Et il n'est cliquable que s'il y a vraiment un autre lieu où aller.
            Un titre qui s'enfonce sous le doigt pour n'ouvrir qu'une liste
            d'un seul élément est une promesse non tenue. */}
        {plusieursLieux ? (
          <button onClick={() => setChoixLieu(true)}
            aria-label="Changer de boutique" title="Changer de boutique"
            style={{ background: "transparent", border: "none", padding: 0, textAlign: "left", cursor: "pointer", minWidth: 0, flex: 1, marginRight: 8 }}>
            {titreLieu}
          </button>
        ) : (
          <div style={{ minWidth: 0, flex: 1, marginRight: 8 }}>{titreLieu}</div>
        )}
        <div style={{ display: "flex", gap: 6, alignItems: "center", flexShrink: 0 }}>
          <button onClick={() => setRechercheOuverte(true)} title="Recherche globale" aria-label="Recherche globale" style={boutonHeader}>
            <Icone nom="recherche" taille={17} />
          </button>
          <button onClick={() => setCompteOuvert(true)} title="Mon compte" aria-label="Mon compte" style={boutonHeader}>
            <Icone nom="profil" taille={17} />
          </button>
        </div>
       </div>

       {/* 2e rangée : les chiffres et alertes. Masquée s'il n'y en a aucun,
           pour ne pas voler de la hauteur d'écran pour du vide. */}
       <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          {enAttente > 0 && (
            <div style={pastilleHeader} title="Opérations en attente de synchronisation">
              <Icone nom="heure" taille={12} /> {enAttente}
            </div>
          )}
          {enAttenteFilet > 0 && (
            <div onClick={() => flushOutbox()} style={{ ...pastilleHeader, cursor: "pointer" }} title="Clients/promos/bons à synchroniser — clique pour réessayer">
              <Icone nom="nuage" taille={12} /> {enAttenteFilet}
            </div>
          )}
          {estProprio && abonnement?.plan === "essai" && joursRestants != null && (
            <div style={pastilleHeader} title="Essai gratuit restant">
              <Icone nom="heure" taille={12} /> Essai {joursRestants}j
            </div>
          )}
          {!estPatron && (
            <div style={pastilleHeader}>{monNom}</div>
          )}
          {/* Le montant des créances était affiché ici, en rouge, sur tous les
              écrans. Un nombre négatif sans étiquette : son explication tenait
              dans une bulle d'aide, qui n'existe pas au doigt. Il doublonnait
              l'accueil, qui le montre avec son nom et le nombre de clients, et
              l'onglet Crédits, qui porte déjà sa pastille. Supprimé. */}
          {peutVoirBenefice && (
            <div style={pastilleHeader}>{kpi.benefice >= 0 ? "+" : ""}{fmt(kpi.benefice)}</div>
          )}
        </div>
      </div>

      {rechercheOuverte && (
        <Suspense fallback={null}>
          <RechercheGlobale produits={produits} credits={credits} historique={historique}
            onNaviguer={(o) => setOnglet(o)} onClose={() => setRechercheOuverte(false)} />
        </Suspense>
      )}

      {surveillanceOuverte && !vueGlobale && boutiqueActive && (
        <Suspense fallback={null}>
          <Surveillance boutiqueActive={boutiqueActive} estPatron={estPatron}
            onRefresh={chargerDonnees} onClose={() => setSurveillanceOuverte(false)} />
        </Suspense>
      )}

      {/* `onglet` garde l'écran du dessous : Compte est un panneau par-dessus,
          pas un onglet. Le signalement nomme donc bien l'écran où le
          commerçant a vu le problème, et non « Mon profil ». */}
      {compteOuvert && (
        <Compte email={session.user.email} onClose={() => setCompteOuvert(false)} ecranActuel={onglet}
          codePose={verrouPose()}
          onCreerCode={verrouPossible() ? () => { setCompteOuvert(false); setCreationCode(true); } : null}
          onRetirerCode={() => {
            const reste = retirerCompte(session.user.email);
            oublierCode(); oublierCompteActif();
            setStatut(reste > 0
              ? `Ton code est retiré de cet appareil. ${reste} autre${reste > 1 ? "s" : ""} personne${reste > 1 ? "s" : ""} y reste${reste > 1 ? "nt" : ""}.`
              : "Code retiré. L'app s'ouvrira sans rien demander sur cet appareil.");
          }}
          comptesAppareil={listeComptes()}
          onChangerPersonne={verrouPose() ? changerDePersonne : null}
          onLogout={() => { setCompteOuvert(false); deconnecter(); }} onStatut={setStatut}
          onExport={() => { setCompteOuvert(false); exporterDonnees(); }}
          onRestaurer={(f) => { setCompteOuvert(false); restaurerSauvegarde(f); }}
          theme={theme} onTheme={changerTheme} langue={langue} onLangue={changerLangue}
          devise={DEVISE.code} onDevise={(code) => { appliquerDevise(code); window.location.reload(); }}
          pays={PAYS.code} onPays={async (code) => {
            appliquerPays(code);
            // On tente de l'écrire sur la boutique pour que l'équipe en hérite.
            // Si la migration 48 n'est pas passée, l'écriture échoue sans bruit
            // et le réglage local fait le travail sur cet appareil.
            if (boutiqueActive?.id) {
              try { await supabase.from("boutiques").update({ pays: code }).eq("id", boutiqueActive.id); } catch { /* colonne absente */ }
            }
            window.location.reload();
          }}
          boutiques={boutiques} boutiqueActive={boutiqueActive} vueGlobale={vueGlobale}
          proprietaireId={session.user.id} estPatron={estPatron} peutVoirToutes={peutVoirToutes}
          /* CRÉER UNE BOUTIQUE : LE PROPRIÉTAIRE SEUL. Un gérant qui la créait
             en devenait le propriétaire — voir BoutiqueSwitcher.jsx. */
          peutCreerBoutique={monRole === "proprietaire"}
          onSelectBoutique={(b) => { setBoutiqueActive(b); setVueGlobale(false); }}
          onGlobale={() => { setVueGlobale(true); if (onglet === "saisie") setOnglet("dashboard"); }}
          onBoutiqueCreated={(b) => { setBoutiques(prev => [...prev, b]); setBoutiqueActive(b); setVueGlobale(false); }}
          onBoutiqueUpdated={(b) => { setBoutiques(prev => prev.map(x => x.id === b.id ? b : x)); setBoutiqueActive(prev => prev?.id === b.id ? b : prev); }}
          onBoutiqueSupprimee={(b) => {
            // La boutique (et ses dépôts) disparaissent : on bascule sur une autre.
            const restantes = boutiques.filter(x => x.id !== b.id && x.parent_id !== b.id);
            setBoutiques(restantes);
            setVueGlobale(false);
            setBoutiqueActive(prev => (prev && restantes.some(x => x.id === prev.id)) ? prev : (restantes[0] || null));
            if (restantes.length === 0) { setCompteOuvert(false); setEstProprio(false); }
            chargerDonnees();
          }} />
      )}

      {/* RAPPEL FIN D'ESSAI — progressif : doux dès J-7, urgent à J-3 */}
      {/* Le bandeau n'apparait que sur le dernier tiers de l'essai. Fixe a 7
          jours, il couvrait la moitie d'un essai de deux semaines : un rappel
          permanent n'est plus un rappel, on cesse de le voir. */}
      {estProprio && abonnement?.plan === "essai" && joursRestants != null && joursRestants <= Math.ceil(DUREE_ESSAI_JOURS / 3) && (() => {
        const urgent = joursRestants <= 3;
        const col = urgent ? C.red : C.yellow;
        return (
          <div style={{ background: col + "18", borderBottom: `1px solid ${col}44`, padding: "8px 12px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <span style={{ color: col, fontSize: 12, fontWeight: "bold" }}>
              {urgent
                ? `⏳ Ton essai se termine dans ${joursRestants} jour${joursRestants > 1 ? "s" : ""} !`
                : `🎉 ${kpi.ca > 0 ? `Déjà ${fmt(kpi.ca)} de ventes — ` : ""}plus que ${joursRestants} jours d'essai`}
            </span>
            <button onClick={demanderAbonnement}
              style={{ background: C.green, color: C.bg, border: "none", borderRadius: 8, padding: "5px 12px", fontSize: 12, fontWeight: "bold", cursor: "pointer", whiteSpace: "nowrap" }}>
              S'abonner
            </button>
          </div>
        );
      })()}

      {!enLigne && (
        <div style={{ background: C.yellow + "22", color: C.yellow, borderBottom: `1px solid ${C.yellow}44`, padding: "6px 12px", fontSize: 11, textAlign: "center", fontWeight: "bold" }}>
          <Icone nom="nuage" taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />Hors-ligne — l'app reste consultable. Les nouvelles opérations attendront le retour du réseau.
        </div>
      )}

      {statut && (() => {
        const err = statut.startsWith("❌") || statut.startsWith("⚠️");
        const couleur = err ? C.red : C.green;
        return (
          <div onClick={() => setStatut("")} className="app-toast" style={{ position: "fixed", bottom: fabVente ? 128 : 74, left: "50%", transform: "translateX(-50%)", zIndex: 500, width: "calc(100% - 24px)", maxWidth: 456, animation: "fadeInUp 0.25s cubic-bezier(0.22,1,0.36,1)" }}>
            <div style={{ background: C.surface, border: `1px solid ${couleur}66`, borderLeft: `4px solid ${couleur}`, borderRadius: 10, padding: "11px 14px", fontSize: 13, color: C.text, boxShadow: "0 8px 28px rgba(0,0,0,0.45)", display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ flex: 1 }}>{statut}</span>
            </div>
          </div>
        );
      })()}

      {estProprio && !rappelBackupMasque && enLigne && (() => {
        const jours = dernierBackup ? Math.floor((Date.now() - dernierBackup) / 86400000) : 999;
        if (jours < 7) return null;
        return (
          <div style={{ margin: "12px 12px 0", background: C.surface, border: `1px solid ${C.yellow}55`, borderRadius: R.carte, boxShadow: OMBRE.douce, padding: 14, display: "flex", alignItems: "center", gap: 10 }}>
            <Pastille nom="sauvegarde" ton="orange" />
            <div style={{ flex: 1, fontSize: 12, color: C.text }}>
              {dernierBackup ? `Dernière sauvegarde il y a ${jours} jours.` : "Tu n'as pas encore sauvegardé tes données."} Pense à protéger ton business.
            </div>
            <button onClick={exporterDonnees} style={{ background: C.green, color: "#FFFFFF", border: "none", borderRadius: R.bouton, padding: "9px 13px", fontSize: 12, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap" }}>Sauvegarder</button>
            <button onClick={() => setRappelBackupMasque(true)} title="Plus tard" aria-label="Plus tard" style={{ background: "transparent", border: "none", color: C.muted, cursor: "pointer", padding: "8px 10px", margin: "-8px -6px", display: "inline-flex" }}><Icone nom="fermer" taille={16} /></button>
          </div>
        );
      })()}

      {/* Sous-onglets d'un écran groupé : un seul niveau, toujours visible,
          jamais de menu déroulant — on voit où on est et où on peut aller. */}
      {sousOnglets.length > 1 && (
        <div style={{ display: "flex", gap: 6, overflowX: "auto", padding: "12px 12px 0", WebkitOverflowScrolling: "touch" }}>
          {sousOnglets.map(t => {
            const actif = onglet === t.id;
            return (
              <button key={t.id} onClick={() => setOnglet(t.id)}
                style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0, padding: "8px 13px", borderRadius: R.pastille, cursor: "pointer", fontSize: 12, fontWeight: 600,
                  border: "none", background: actif ? C.green : C.surface, color: actif ? "#FFFFFF" : C.text, boxShadow: actif ? "none" : OMBRE.douce }}>
                <Icone nom={t.icone || t.id} taille={15} />{t.title}
              </button>
            );
          })}
        </div>
      )}

      <div key={onglet} className="tab-content app-content" style={{ paddingTop: 12, paddingBottom: "calc(70px + var(--marge-bas))" }}>
       {accesAdminSuspendu ? (
         <div style={{ padding: "24px 16px" }}>
           <div style={{ background: C.surface, border: `1px solid ${C.yellow}`, borderRadius: 12, padding: 18, textAlign: "center" }}>
             <div style={{ fontSize: 15, fontWeight: "bold", color: C.text, marginBottom: 8 }}>Accès en attente</div>
             <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.5 }}>
               Ton email est administrateur : ici, c'est <b>tout ou rien</b>. Le propriétaire de cette boutique doit te donner <b>tous les accès</b> (écran Équipe, bouton sur ta fiche), ou te retirer. En attendant, l'accès est suspendu.
             </div>
           </div>
         </div>
       ) : (
       <Suspense fallback={<div style={{ padding: "0 12px" }}><Squelette lignes={3} /></div>}>
        {/* Tout premier chargement : on montre la forme des cartes à venir.
            Seulement sur les écrans alimentés par la base — la saisie, elle,
            doit rester utilisable immédiatement, même sans données chargées. */}
        {premierChargement && ["dashboard", "stock", "historique", "credits"].includes(onglet) ? (
          <div style={{ padding: "0 12px" }}>
            {onglet === "dashboard" ? <><SqueletteKpi /><div style={{ height: 12 }} /><Squelette lignes={3} /></> : <Squelette lignes={6} />}
          </div>
        ) : <>
        {onglet === "dashboard" && <Dashboard kpi={kpi} historique={historique} credits={credits} produits={produits} dettesFournisseurs={dettesFournisseurs} estPatron={peutVoirBenefice} onImprimer={h => imprimerFacture(h, boutique)} onWhatsApp={h => envoyerRecuWhatsApp(h, boutique)} onVoirCredits={() => setOnglet("credits")} cameras={(!vueGlobale && boutiqueActive?.cameras) || []} peutGererCameras={estPatron && !vueGlobale} onSurveillance={() => setSurveillanceOuverte(true)} />}
        {onglet === "saisie" && (
          <div style={{ padding: "0 12px 12px" }}>
            {vueGlobale ? (
              <div style={{ background: C.surface, borderRadius: 8, border: `1px solid ${C.border}`, padding: 20, textAlign: "center", color: C.muted, fontSize: 13 }}>
                <Icone nom="boutique" taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />Vue globale active.<br />Choisis une boutique précise en haut pour enregistrer une opération.
              </div>
            ) : (
              <SaisieForm produits={produits} vignettes={vignettes} avecVoix={avecVoix} chargerVoix={chargerVoix} onSubmit={enregistrerForm} onCorrigerStock={corrigerStocksDepuisVente} chargement={chargement} estEntrepot={estEntrepot} fournisseurs={fournisseurs} clientsConnus={clientsConnus} promos={promosActives} tranches={tranches} beneficiairesConnus={beneficiairesConnus} journal={historique} moi={monNom} voirPrixAchat={perms.prix_achat_voir} />
            )}
          </div>
        )}
        {onglet === "transferts" && ouvert("transferts") && (
            <Transferts produits={produits} boutiques={boutiques} active={boutiqueActive} proprietaireId={session.user.id} transferts={transferts} vueGlobale={vueGlobale} onRefresh={chargerDonnees} onStatut={setStatut} />
        )}
        {onglet === "historique" && <Historique historique={historique} produits={produits} boutiqueId={boutiqueActive?.id} onRefresh={chargerDonnees} onImprimer={h => imprimerFacture(h, boutique)} onWhatsApp={h => envoyerRecuWhatsApp(h, boutique)} onRetour={effectuerRetour} voirBenefice={peutVoirBenefice}
          joursCharges={JOURS_HISTORIQUE} toutCharge={toutHistorique} onToutCharger={() => setToutHistorique(true)} peutRetourner={perms.vente_modifier || estPatron} peutModifier={perms.vente_modifier || estPatron} onSupprimer={supprimerMouvement} onModifier={ouvrirCorrection} onStatut={setStatut} monNom={monNom} />}
        {onglet === "stock" && <Stock produits={produits} boutiqueId={boutiqueActive?.id} boutique={boutiqueActive} onRefresh={chargerDonnees} fournisseurs={fournisseurs} tranches={tranches} onTransfer={!vueGlobale && boutiques.length > 1 ? () => setOnglet("transferts") : null} voirPrixAchat={perms.prix_achat_voir} peutModifier={perms.stock_modifier || estPatron} onAudit={loggerModif} onStatut={setStatut} historique={historique} />}
                {onglet === "fournisseurs" && ouvert("fournisseurs") && estPatron && (
            <Fournisseurs produits={produits} boutiqueActive={boutiqueActive} onRefresh={chargerDonnees} onStatut={setStatut} boutique={boutique}  boutiqueIds={vueGlobale ? boutiques.map(b => b.id) : null} nomsBoutiques={nomsBoutiques} />
        )}
        {(onglet === "entrees" || onglet === "sorties") && (
            <MouvementsStock mode={onglet === "sorties" ? "sortie" : "entree"}
              produits={produits} vignettes={vignettes} avecVoix={avecVoix} chargerVoix={chargerVoix}
              historique={historique} boutiqueId={boutiqueActive?.id}
              vueGlobale={vueGlobale} nomsBoutiques={nomsBoutiques}
              fournisseurs={fournisseurs} monNom={monNom} onRefresh={chargerDonnees} onStatut={setStatut} />
        )}
        {/* EN VUE GLOBALE, CET ÉCRAN RÉPOND AU LIEU DE REFUSER. L'écran
            lui-même se met en lecture seule quand il reçoit plusieurs
            boutiques : voir le commentaire en tête de DettesFournisseurs. */}
        {onglet === "dettes_fourn" && ouvert("dettes_fourn") && estPatron && (
          <DettesFournisseurs boutiqueId={boutiqueActive?.id} boutique={boutiqueActive}
            boutiqueIds={vueGlobale ? boutiques.map(b => b.id) : null} nomsBoutiques={nomsBoutiques}
            fournisseurs={fournisseurs} monNom={monNom} onStatut={setStatut} />
        )}
        {/* LES FACTURES FOURNISSEURS SE LISENT EN VUE GLOBALE : savoir ce
            qu'on doit, toutes boutiques confondues, est exactement ce que le
            patron vient chercher. Enregistrer et payer restent dans une
            boutique précise — c'est son argent à elle qui part. */}
        {onglet === "factures_fourn" && ouvert("dettes_fourn") && estPatron && (
          <FacturesFournisseurs boutiqueId={boutiqueActive?.id}
            boutiqueIds={vueGlobale ? boutiques.map(b => b.id) : null} nomsBoutiques={nomsBoutiques}
            fournisseurs={fournisseurs} monNom={monNom} onStatut={setStatut} />
        )}
        {onglet === "credits" && <Credits credits={credits} kpi={kpi} boutiqueId={boutiqueActive?.id} onRefresh={chargerDonnees} onStatut={setStatut} boutique={boutique} clientsConnus={clientsConnus} monNom={monNom} />}
        {onglet === "documents" && ouvert("documents") && (
            <Documents produits={produits} taxes={taxes} boutiqueIds={vueGlobale ? boutiques.map(b => b.id) : null} nomsBoutiques={nomsBoutiques} tranches={tranches} vignettes={vignettes} avecVoix={avecVoix} chargerVoix={chargerVoix} boutiqueActive={boutiqueActive} boutique={boutique} credits={credits} historique={historique} clientsExtra={clientsManuels} monNom={monNom} onStatut={setStatut} onRefresh={chargerDonnees} prefill={docPrefill}
              /* LE CHOIX DE BOUTIQUE DEPUIS L'ÉCRAN DOCUMENTS — 24 déc. 2026.
                 Le patron l'a demandé trois fois. Je le passe à l'écran
                 plutôt que d'y fabriquer un filtre local : un filtre local
                 montrerait les documents d'une boutique pendant que la
                 caisse en afficherait une autre. Ici le menu pilote le
                 MÊME choix que le sélecteur du haut — un seul lieu de
                 vérité, et tous les écrans restent d'accord. */
              boutiquesDuCompte={peutVoirToutes ? boutiques : []}
              vueGlobale={vueGlobale}
              onChoisirBoutique={(b) => {
                if (b === "*") { setVueGlobale(true); if (onglet === "saisie") setOnglet("dashboard"); }
                else { setBoutiqueActive(b); setVueGlobale(false); }
              }} onPrefillDone={() => setDocPrefill(null)} voirPrixAchat={perms.prix_achat_voir} peutEmettre={perms.documents_emettre} />
        )}
        {onglet === "chat" && ouvert("messages") && (
          vueGlobale ? (
            <div style={{ padding: "0 12px" }}>
              <div style={{ background: C.surface, borderRadius: 8, border: `1px solid ${C.border}`, padding: 20, textAlign: "center", color: C.muted, fontSize: 13 }}>
                <Icone nom="boutique" taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />Choisis une boutique précise en haut pour discuter avec son équipe.
              </div>
            </div>
          ) : (
            <Messages
              nonLus={msgNonLus} onVue={setMsgVue}
              boutiqueActive={boutiqueActive} userId={session.user.id} monNom={monNom} onStatut={setStatut}
              credits={credits} historique={historique} produits={produits} boutiqueId={boutiqueActive?.id} boutique={boutique}
              estPatron={estPatron} onRefresh={chargerDonnees}
              onClientsChange={chargerClients}
              peutModifierClient={perms.clients_modifier}
              onImprimer={h => imprimerFacture(h, boutique)}
              onNouvelleVente={() => { setOnglet("saisie"); setStatut("🛒 Enregistre la vente/crédit pour ce client."); }}
              onDevis={(client, phone) => { setDocPrefill({ client, phone, type: "devis" }); setOnglet("documents"); }} />
          )
        )}
        {onglet === "caisse" && ouvert("cloture") && (
            <Cloture historique={historique} boutiqueActive={boutiqueActive} boutiqueIds={vueGlobale ? boutiques.map(b => b.id) : null} nomsBoutiques={nomsBoutiques} monNom={monNom} estPatron={estPatron} onStatut={setStatut} />
        )}
        {onglet === "equipe" && estPatron && (
          vueGlobale ? (
            <div style={{ padding: "0 12px" }}>
              <div style={{ background: C.surface, borderRadius: 8, border: `1px solid ${C.border}`, padding: 20, textAlign: "center", color: C.muted, fontSize: 13 }}>
                <Icone nom="boutique" taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />Choisis une boutique précise en haut pour gérer son équipe.
              </div>
            </div>
          ) : (
            <Equipe boutiqueActive={boutiqueActive} proprietaireId={session.user.id} historique={historique} boutiques={boutiques} onStatut={setStatut} />
          )
        )}
        {onglet === "inventaire" && ouvert("inventaire") && estPatron && (
          vueGlobale ? (
            <div style={{ padding: "0 12px" }}>
              <div style={{ background: C.surface, borderRadius: 8, border: `1px solid ${C.border}`, padding: 20, textAlign: "center", color: C.muted, fontSize: 13 }}>
                <Icone nom="boutique" taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />Choisis une boutique précise en haut pour faire l'inventaire.
              </div>
            </div>
          ) : (
            <Inventaire produits={produits} boutiqueActive={boutiqueActive} monNom={monNom} onRefresh={chargerDonnees} onStatut={setStatut} />
          )
        )}
        {/* LES GRAPHIQUES SE LISENT EN VUE GLOBALE AUSSI : on ne fait que
            lire, et comparer les boutiques d'un coup d'œil est justement ce
            que le patron vient chercher. La valeur du stock suit la
            permission des prix d'achat, comme la marge. */}
        {onglet === "graphiques" && ouvert("statistiques") && estPatron && (
          <Graphiques historique={historique} produits={produits}
            voirPrixAchat={perms.prix_achat_voir} credits={credits}
            dettesFournisseurs={dettesFournisseurs} boutique={boutiqueActive || boutique}
            onStatut={setStatut} />
        )}

        {onglet === "stats" && ouvert("statistiques") && estPatron && <Stats kpi={kpi} historique={historique} produits={produits} credits={credits} dettesFournisseurs={dettesFournisseurs} boutique={boutique} boutiqueActive={boutiqueActive} vueGlobale={vueGlobale} onRefresh={chargerDonnees} onStatut={setStatut} />}
        {onglet === "bons_commande" && ouvert("bons_commande") && estPatron && (
            <BonsCommande produits={produits} vignettes={vignettes} avecVoix={avecVoix} chargerVoix={chargerVoix} fournisseurs={fournisseurs} boutiqueId={boutiqueActive?.id} boutiqueIds={vueGlobale ? boutiques.map(b => b.id) : null} nomsBoutiques={nomsBoutiques} monNom={monNom} onRefresh={chargerDonnees} onStatut={setStatut} />
        )}
        {/* RÉGLAGE DU PATRON : une remise de gros engage la marge de la
            boutique, ce n'est pas un réglage de vendeur. */}
        {onglet === "tranches" && ouvert("promotions") && estPatron && (
          vueGlobale ? (
            <div style={{ padding: "0 12px" }}>
              <div style={{ background: C.surface, borderRadius: 8, border: `1px solid ${C.border}`, padding: 20, textAlign: "center", color: C.muted, fontSize: 13 }}>
                <Icone nom="boutique" taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />Choisis une boutique précise pour régler ses tranches de prix.
              </div>
            </div>
          ) : (
            <TranchesPrix boutiqueId={boutiqueActive?.id} produits={produits} monNom={monNom}
              onStatut={setStatut} onRefresh={() => { chargerTranches(); chargerDonnees(); }} />
          )
        )}
        {/* LES TAXES SE RÈGLENT DANS UNE BOUTIQUE : un taux commun à cinq
            boutiques qui ne sont pas dans le même pays n'a pas de sens. */}
        {onglet === "taxes" && ouvert("documents") && estPatron && (
          vueGlobale ? (
            <div style={{ padding: "0 12px" }}>
              <div style={{ background: C.surface, borderRadius: 8, border: `1px solid ${C.border}`, padding: 20, textAlign: "center", color: C.muted, fontSize: 13 }}>
                <Icone nom="boutique" taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />Choisis une boutique précise pour régler ses taxes.
              </div>
            </div>
          ) : (
            <Taxes boutiqueId={boutiqueActive?.id} boutique={boutiqueActive}
              onStatut={setStatut} onRefresh={chargerTaxes} />
          )
        )}
        {onglet === "promotions" && ouvert("promotions") && estPatron && (
          vueGlobale ? <div style={{ padding: "0 12px" }}><div style={{ background: C.surface, borderRadius: 8, border: `1px solid ${C.border}`, padding: 20, textAlign: "center", color: C.muted, fontSize: 13 }}><Icone nom="boutique" taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />Choisis une boutique précise pour gérer ses promotions.</div></div>
            : <Promotions produits={produits} boutiqueId={boutiqueActive?.id} monNom={monNom} onStatut={setStatut} onRefresh={chargerPromos} clientsConnus={clientsConnus} boutique={boutiqueActive} />
        )}
        {onglet === "journal" && ouvert("journal") && (monRole === "proprietaire" || perms.journal_voir) && <Journal boutiqueId={vueGlobale ? null : boutiqueActive?.id} />}
        {fonctionVerrouillee && (
          <SousCle fonction={fonctionVerrouillee} nbBoutiques={boutiques.length || 1}
            onVoirOffres={() => setVoirOffres(true)} />
        )}
        {onglet === "admin" && estAdmin && <Admin onStatut={setStatut} />}
        </>}
       </Suspense>
       )}
      </div>

      {/* CORRECTION D'UNE VENTE — par-dessus tout le reste, parce qu'on ne
          corrige pas une vente en gardant un œil sur autre chose. */}
      {venteAModifier && (
        <Suspense fallback={null}>
          <ModifierVente
            vente={venteAModifier}
            produits={produits}
            jourCloture={jourCloture}
            onAnnuler={() => setVenteAModifier(null)}
            onEnregistrer={async (maj) => { await modifierVente(venteAModifier, maj); setVenteAModifier(null); }}
          />
        </Suspense>
      )}

      {/* MENU "PLUS" (onglets secondaires) */}
      {/* CHOIX DU LIEU — ouvert en touchant le nom dans l'entête. Volontairement
          minuscule : une liste des lieux, rien d'autre. Créer, renommer ou
          supprimer une boutique reste dans les Réglages, parce que ce sont des
          gestes rares et lourds, alors que changer de lieu se fait dix fois
          par jour. Le geste retour le ferme, comme tout panneau. */}
      {choixLieu && (
        <>
          <div onClick={() => setChoixLieu(false)} style={{ position: "fixed", inset: 0, zIndex: 150, background: "rgba(0,0,0,0.5)" }} />
          <div style={{ position: "fixed", bottom: "calc(60px + var(--marge-bas))", left: "50%", transform: "translateX(-50%)", width: "100%", maxWidth: 480, zIndex: 151, padding: "0 12px", boxSizing: "border-box" }}>
            <div style={{ background: C.surface, borderRadius: R.carte, padding: 10, boxShadow: OMBRE.douce, maxHeight: "60vh", ...DEFILEMENT_CONTENU }}>
              <div style={{ fontSize: 11, color: C.muted, fontWeight: 600, padding: "4px 8px 8px" }}>Où travailles-tu ?</div>

              {peutVoirToutes && boutiques.length > 1 && (
                <button onClick={() => { setVueGlobale(true); if (onglet === "saisie") setOnglet("dashboard"); setChoixLieu(false); }}
                  style={{ width: "100%", minHeight: 52, display: "flex", alignItems: "center", gap: 10, padding: "10px 12px",
                    background: vueGlobale ? C.green + "18" : "transparent", border: "none", borderRadius: 12,
                    color: C.text, fontSize: 14, fontWeight: vueGlobale ? 700 : 500, textAlign: "left", cursor: "pointer" }}>
                  <span style={{ display: "inline-flex", color: C.muted }}><Icone nom="boutique" taille={18} /></span>
                  <span style={{ flex: 1, minWidth: 0 }}>Toutes les boutiques</span>
                  {vueGlobale && <span style={{ color: C.green, display: "inline-flex" }}><Icone nom="valide" taille={16} /></span>}
                </button>
              )}

              {boutiques.map(b => {
                const actif = !vueGlobale && boutiqueActive?.id === b.id;
                return (
                  <button key={b.id}
                    onClick={() => { setBoutiqueActive(b); setVueGlobale(false); setChoixLieu(false); }}
                    style={{ width: "100%", minHeight: 52, display: "flex", alignItems: "center", gap: 10, padding: "10px 12px",
                      background: actif ? C.green + "18" : "transparent", border: "none", borderRadius: 12,
                      color: C.text, fontSize: 14, fontWeight: actif ? 700 : 500, textAlign: "left", cursor: "pointer" }}>
                    <span style={{ display: "inline-flex", color: C.muted }}><Icone nom={b.type === "entrepot" ? "stock" : "boutique"} taille={18} /></span>
                    <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {b.nom}
                      {b.ville && <span style={{ color: C.muted, fontWeight: 400, fontSize: 12 }}> · {b.ville}</span>}
                    </span>
                    {actif && <span style={{ color: C.green, display: "inline-flex" }}><Icone nom="valide" taille={16} /></span>}
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}

      {menuPlus && (
        <>
          <div onClick={() => setMenuPlus(false)} style={{ position: "fixed", inset: 0, zIndex: 150, background: "rgba(0,0,0,0.5)" }} />
          <div style={{ position: "fixed", bottom: "calc(60px + var(--marge-bas))", left: "50%", transform: "translateX(-50%)", width: "100%", maxWidth: 480, zIndex: 151, padding: "0 12px", boxSizing: "border-box" }}>
            <div style={{ background: C.surface, border: "none", borderRadius: R.carte, padding: 10, boxShadow: OMBRE.douce, maxHeight: "68vh", ...DEFILEMENT_CONTENU }}>
              {groupesPlus.map((g, i) => (
                <div key={g.titre} style={{ marginTop: i === 0 ? 0 : 14 }}>
                  {/* Titre inutile si la section ne contient qu'une entrée du même nom */}
                  {!(g.tabs.length === 1 && g.tabs[0].title === g.titre) && (
                    <div style={{ fontSize: 11, fontWeight: 600, color: C.muted, textTransform: "uppercase", letterSpacing: 0.5, margin: "0 4px 6px" }}>{g.titre}</div>
                  )}
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
                    {g.tabs.map(tab => {
                      const actif = estActif(tab);
                      return (
                        <button key={tab.id} onClick={() => { setOnglet(tab.id); setMenuPlus(false); }}
                          style={{ position: "relative", padding: "14px 6px", borderRadius: R.bouton, cursor: "pointer",
                            border: "none", background: actif ? C.vertClair : C.bg }}>
                          <div style={{ display: "flex", justifyContent: "center", color: actif ? C.green : C.muted }}><Icone nom={tab.icone || tab.id} taille={22} /></div>
                          <div style={{ fontSize: 11, color: actif ? C.green : C.text, marginTop: 5, fontWeight: actif ? 600 : 400 }}>{tab.title}</div>
                          {tab.badge > 0 && (
                            <div style={{ position: "absolute", top: 6, right: 6, background: C.red, color: "#fff", fontSize: 11, minWidth: 16, height: 16, padding: "0 4px", borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: "bold" }}>{tab.badge}</div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {/* BOUTON VENTE FLOTTANT — la vente est l'opération la plus fréquente de
          la journée : elle doit être à un seul geste depuis n'importe quel
          écran, sans chercher dans la barre. Masqué quand on y est déjà, sur
          ordinateur (tous les onglets sont visibles) et quand un menu est
          ouvert. Un simple cercle à l'icône du panier : il recouvre ce qu'il
          survole, donc moins il est large, moins il cache. Centré, pour ne
          pas masquer les montants alignés à droite dans les listes ; le
          bouton du chat occupe le coin droit. */}
      {fabVente && (
        <button onClick={() => setOnglet("saisie")} aria-label="Nouvelle vente" title="Nouvelle vente"
          style={{ position: "fixed", bottom: "calc(78px + var(--marge-bas))", left: "50%", transform: "translateX(-50%)", zIndex: 151,
            width: 52, height: 52, borderRadius: 999, display: "flex", alignItems: "center", justifyContent: "center",
            background: C.green, color: "#FFFFFF", border: "none",
            boxShadow: "0 6px 20px rgba(0,0,0,0.28)", cursor: "pointer" }}>
          <Icone nom="panier" taille={24} />
        </button>
      )}

      {/* BOUTON CHAT FLOTTANT — l'equipe repond a une question en cours de
          vente : le chat doit être à un geste, pas derrière "Plus". Sur
          l'accueil seulement, pour ne pas couvrir les écrans de travail, et
          a droite pour laisser le centre au bouton de vente. */}
      {fabChat && (
        <button onClick={() => setOnglet("chat")} aria-label={msgNonLus ? `Messages (${msgNonLus} non lus)` : "Messages"}
          style={{ position: "fixed", bottom: "calc(78px + var(--marge-bas))", right: 16, zIndex: 151,
            width: 52, height: 52, borderRadius: 999, display: "flex", alignItems: "center", justifyContent: "center",
            background: C.surface, color: C.text, border: `1px solid ${C.border}`,
            boxShadow: "0 6px 20px rgba(0,0,0,0.28)", cursor: "pointer" }}>
          <Icone nom="chat" taille={22} />
          {msgNonLus > 0 && (
            <span style={{
              position: "absolute", top: 2, right: 2, minWidth: 18, height: 18, borderRadius: 999,
              background: C.red, color: "#FFFFFF", fontSize: 11, fontWeight: "bold",
              lineHeight: "18px", textAlign: "center", padding: "0 4px",
            }}>{msgNonLus > 99 ? "99+" : msgNonLus}</span>
          )}
        </button>
      )}

      <div className="app-nav" style={{ position: "fixed", bottom: 0, left: "50%", transform: "translateX(-50%)", width: "100%", maxWidth: 480, background: C.surface, borderTop: `1px solid ${C.border}`, display: "flex", boxSizing: "border-box", paddingBottom: "var(--marge-bas)", boxShadow: OMBRE.haut, zIndex: 152 }}>
        {/* Sur ordinateur les onglets sont rangés par section (Ventes, Stock,
            Achats, Acteurs…) ; sur téléphone ils restent à plat dans la barre. */}
        {estBureau
          ? groupesNav.map(g => (
              <React.Fragment key={g.titre}>
                <div className="nav-groupe">{g.titre}</div>
                {g.tabs.map(boutonOnglet)}
              </React.Fragment>
            ))
          : primaires.map(boutonOnglet)}
        {/* Bouton PLUS */}
        {secondaires.length > 0 && (
          <button onClick={() => setMenuPlus(o => !o)} className="nav-btn"
            style={{ flex: 1, padding: "7px 2px 6px", background: "transparent", border: "none", cursor: "pointer", position: "relative" }}>
            <div className="nav-ico" style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
              <span style={{ width: 34, height: 26, borderRadius: 999, display: "inline-flex", alignItems: "center", justifyContent: "center", background: menuPlus ? C.vertClair : "transparent", color: menuPlus ? C.green : C.muted, transition: "background 0.2s ease, color 0.2s ease" }}>
                <Icone nom={menuPlus ? "fermer" : "plus"} taille={20} />
              </span>
            </div>
            <div className="nav-txt" style={{ fontSize: 11, color: menuPlus ? C.green : C.muted, marginTop: 3, fontWeight: menuPlus ? 600 : 400 }}>{t("plus")}</div>
            {badgeSecondaire && !menuPlus && (
              <div style={{ position: "absolute", top: 4, right: "50%", transform: "translateX(9px)", background: C.red, width: 8, height: 8, borderRadius: 4 }} />
            )}
          </button>
        )}
      </div>
    </div>
    </ContexteCouches.Provider>
  );
}
