import { useState, useEffect, useCallback } from "react";
import { C, fmt, appeler, envoyerWhatsApp, styleCarte, R } from "../theme";
import { Icone } from "../icones";
import { t } from "../i18n";
import { supabase } from "../supabase";
import { prixMensuel, PLAFOND_MENSUEL, LIMITES, PAYANTS, DUREE_ESSAI_JOURS } from "../plans";
import CodesActivation from "./CodesActivation";
import AdminBoutiques from "./AdminBoutiques";

// Panneau admin de la plateforme : activer / prolonger les abonnements
export default function Admin({ onStatut }) {
  const [abos, setAbos] = useState([]);
  // Trois écrans dans l'Admin : les clients (qui paie quoi), le parc
  // (qui se sert de l'application, et où), et la fabrique de codes.
  const [vue, setVue] = useState("clients");
  // LE PARC. `abonnements` ne dit pas qui utilise Gollam : un commerçant
  // inscrit sans abonnement n'y figure pas du tout. La migration 69 rend
  // des compteurs par boutique — jamais un montant, jamais un client.
  const [parc, setParc] = useState([]);
  const [parcErreur, setParcErreur] = useState("");
  const [recherche, setRecherche] = useState("");
  const [filtre, setFiltre] = useState("toutes"); // toutes | actives | expirees
  // Le plan choisi pour chaque fiche, avant de cliquer "+N mois".
  const [planChoisi, setPlanChoisi] = useState({});
  // Date d'échéance saisie à la main, par client.
  const [dateChoisie, setDateChoisie] = useState({});
  // La fiche dont les actions sont dépliées. Une seule à la fois : avec onze
  // boutons par client, tout afficher rendait la liste illisible dès 5 clients.
  const [ouvert, setOuvert] = useState(null);
  // Activité réelle par client (migration 49). Tant qu'elle n'est pas lancée,
  // `activiteOk` reste faux et on n'affiche AUCUN badge : afficher
  // "jamais utilisé" parce qu'on n'a pas l'information serait un mensonge.
  const [activite, setActivite] = useState({});
  const [activiteOk, setActiviteOk] = useState(false);
  // Pourquoi l'activité n'est pas disponible, en clair. Sans ça, « Inconnue »
  // pouvait vouloir dire trois choses très différentes et on devinait.
  const [activiteErreur, setActiviteErreur] = useState("");

  const charger = useCallback(async () => {
    const { data, error } = await supabase.from("abonnements").select("*").order("date_fin");
    // Une panne réseau ne doit pas se lire comme une liste vide.
    if (error) { onStatut?.("⚠️ Abonnements illisibles (réseau ?). La liste peut être incomplète."); return; }
    setAbos(data || []);
  }, []);

  const chargerActivite = useCallback(async () => {
    const { data, error } = await supabase.rpc("admin_activite");
    if (error) {
      // Le plus courant : la migration 49 n'a pas été lancée (PGRST202 =
      // PostgREST ne connaît pas la fonction). Tout le reste, on l'affiche
      // tel quel plutôt que de le cacher derrière un « Inconnue ».
      setActiviteOk(false);
      setActiviteErreur(error.code === "PGRST202"
        ? "La fonction admin_activite n'existe pas encore : lance la migration 49 dans Supabase."
        : `${error.message}${error.code ? ` (${error.code})` : ""}`);
      return;
    }
    if (!data || data.length === 0) {
      // La fonction répond mais ne renvoie rien. Elle est protégée par
      // est_admin() : zéro ligne veut presque toujours dire que le compte
      // connecté n'est pas celui déclaré comme admin dans la migration 43.
      setActiviteOk(false);
      setActiviteErreur("La fonction répond mais ne renvoie aucune ligne — "
        + "le compte connecté n'est probablement pas celui déclaré admin (migration 43).");
      return;
    }
    const parId = {};
    data.forEach(l => { parId[l.proprietaire_id] = l; });
    setActivite(parId);
    setActiviteOk(true);
    setActiviteErreur("");
  }, []);

  const chargerParc = useCallback(async () => {
    const { data, error } = await supabase.rpc("gollam_admin_boutiques");
    if (error) {
      // Même règle que pour l'activité : on dit POURQUOI c'est vide.
      // « Aucun utilisateur » serait faux quand c'est la migration qui
      // manque, et ferait croire à un parc mort.
      setParcErreur(error.code === "PGRST202"
        ? "La fonction gollam_admin_boutiques n'existe pas encore : lance la migration 69 dans Supabase."
        : `${error.message}${error.code ? ` (${error.code})` : ""}`);
      setParc([]);
      return;
    }
    if (!data || data.length === 0) {
      setParcErreur("La fonction répond mais ne renvoie aucune ligne — "
        + "le compte connecté n'est probablement pas déclaré admin (migration 63).");
      setParc([]);
      return;
    }
    setParc(data);
    setParcErreur("");
  }, []);

  /* ─── MARQUER OÙ SE TROUVE UNE BOUTIQUE ───

     L'appel vit ICI et pas dans le panneau : tout ce qui parle à
     Supabase est rassemblé dans cet écran, et le panneau ne reçoit que
     des données. On ne disperse pas les accès à la base.

     Rend une chaîne VIDE quand ça marche, et le message d'erreur
     sinon. Pas de `throw` : l'appelant doit afficher la phrase sous le
     bon bouton, pas faire tomber l'écran. */
  const marquerPosition = useCallback(async (boutiqueId, { lat, lon, source, precision }) => {
    const { error } = await supabase.rpc("gollam_marquer_position", {
      p_boutique: boutiqueId, p_lat: lat, p_lon: lon,
      p_source: source, p_precision: precision ?? null,
    });
    if (error) {
      /* PGRST202 = la fonction n'existe pas. On NOMME la migration
         manquante : « échec » tout court enverrait chercher la panne
         dans le téléphone, le réseau ou le compte. */
      return error.code === "PGRST202"
        ? "La fonction gollam_marquer_position n'existe pas encore : lance la migration 71 dans Supabase."
        : `${error.message}${error.code ? ` (${error.code})` : ""}`;
    }
    await chargerParc();
    return "";
  }, [chargerParc]);

  const retirerPosition = useCallback(async (boutiqueId) => {
    const { error } = await supabase.rpc("gollam_retirer_position", { p_boutique: boutiqueId });
    if (error) {
      return error.code === "PGRST202"
        ? "La fonction gollam_retirer_position n'existe pas encore : lance la migration 71 dans Supabase."
        : `${error.message}${error.code ? ` (${error.code})` : ""}`;
    }
    await chargerParc();
    return "";
  }, [chargerParc]);

  useEffect(() => { charger(); chargerActivite(); chargerParc(); }, [charger, chargerActivite, chargerParc]);

  // "actif" n'existe plus depuis la migration 45 : les plans valides sont
  // essai | gratuit | pro | entreprise | expire. Écrire "actif" ferait
  // échouer la contrainte et le bouton ne ferait plus rien.
  // Le plan proposé par défaut : celui que la fiche porte déjà. On ne devine
  // JAMAIS à partir d'autre chose — rétrograder un client qui paie 25 000 F
  // vers Pro sans s'en apercevoir est l'erreur la plus coûteuse de cet écran.
  const planPour = (a) =>
    planChoisi[a.proprietaire_id] || (a.plan === "entreprise" ? "entreprise" : "pro");

  // Ce que le plan coûte par mois, pour l'inscrire dans la fiche. Pro suit le
  // nombre de boutiques figé au paiement ; Entreprise est au plafond.
  // Pro est limité à 4 boutiques : au-delà, prixMensuel atteindrait le
  // plafond et afficherait "Pro · 25 000 F", le prix exact d'Entreprise. Un
  // client paierait le tarif du dessus sans en avoir les fonctions.
  const prixPro = (a) =>
    /* "XOF" explicitement : c'est TON back-office, et tu factures en francs
       CFA. Sans ça, le jour où tu passes l'affichage de ton app en cedis
       pour tester, tes montants d'abonnés deviendraient vides. */
    prixMensuel(Math.min(a.boutiques_facturees || 1, LIMITES.pro.boutiques), "XOF");

  /* Une seule source de vérité : la même fonction que l'écran du
     commerçant. Tant que le prix Entreprise était écrit ici en dur et
     calculé autrement là-bas, patron et client pouvaient lire deux
     nombres différents — et c'est exactement ce qui arrivait. */
  const montantPour = (a, plan) =>
    prixMensuel(a.boutiques_facturees || 1, "XOF", plan);

  // `mois` peut être négatif : c'est comme ça qu'on corrige une erreur de clic.
  const prolonger = async (abo, mois) => {
    const plan = planPour(abo);
    const montant = montantPour(abo, plan);
    const ech = new Date(abo.date_fin);
    // En ajoutant, on part de la date la plus tardive (on ne vole pas de jours
    // déjà payés). En retirant, on part de l'échéance réelle, sinon retirer un
    // mois à un abonnement déjà expiré ne voudrait rien dire.
    const base = mois < 0
      ? (isNaN(ech) ? new Date() : ech)
      : (ech > new Date() ? ech : new Date());
    base.setMonth(base.getMonth() + mois);
    const { error } = await supabase.from("abonnements")
      .update({ plan, montant, date_fin: base.toISOString() })
      .eq("proprietaire_id", abo.proprietaire_id);
    if (error) { onStatut(`❌ Échec : ${error.message}`); return; }
    onStatut(`✅ ${abo.nom || abo.email} — ${plan === "entreprise" ? "Entreprise" : "Pro"} `
      + `à ${fmt(montant)}/mois, ${mois < 0 ? "−" : "+"}${Math.abs(mois)} mois. `
      + `Échéance : ${dateFr(base.toISOString())}.`);
    charger();
  };

  // Fixer l'échéance à une date précise. C'est la sortie de secours quand on
  // s'est trompé : on ne calcule plus en mois, on dit simplement le jour.
  const fixerEcheance = async (abo) => {
    const v = dateChoisie[abo.proprietaire_id];
    if (!v) { onStatut("⚠️ Choisis d'abord une date."); return; }
    // 23:59 : l'abonnement court jusqu'au bout du jour choisi, pas jusqu'à minuit.
    const d = new Date(`${v}T23:59:59`);
    if (isNaN(d)) { onStatut("⚠️ Date invalide."); return; }
    const plan = planPour(abo);
    const montant = montantPour(abo, plan);
    const { error } = await supabase.from("abonnements")
      .update({ plan, montant, date_fin: d.toISOString() })
      .eq("proprietaire_id", abo.proprietaire_id);
    if (error) { onStatut(`❌ Échec : ${error.message}`); return; }
    onStatut(`✅ ${abo.nom || abo.email} — échéance fixée au ${dateFr(d.toISOString())}.`);
    charger();
  };

  // Remettre un client en essai gratuit. Sert à annuler un abonnement donné
  // par erreur sans pour autant punir le commerçant : au lieu de le jeter en
  // plan gratuit, on lui redonne ses 30 jours avec TOUT (l'essai vaut
  // Entreprise). Le montant repasse à 0, donc il disparaît du revenu mensuel.
  const donnerEssai = async (abo) => {
    const fin = new Date();
    fin.setDate(fin.getDate() + DUREE_ESSAI_JOURS);
    if (!confirm(`Mettre ${abo.nom || abo.email} en essai gratuit ?

`
      + `Il a accès à TOUTES les fonctions pendant ${DUREE_ESSAI_JOURS} jours, `
      + `jusqu'au ${dateFr(fin.toISOString())}.

`
      + `Son abonnement payant actuel est remplacé, et il ne compte plus dans le `
      + `revenu mensuel.`)) return;
    const { error } = await supabase.from("abonnements")
      .update({ plan: "essai", montant: 0, date_fin: fin.toISOString() })
      .eq("proprietaire_id", abo.proprietaire_id);
    if (error) { onStatut(`❌ Échec : ${error.message}`); return; }
    onStatut(`✅ ${abo.nom || abo.email} — essai gratuit de ${DUREE_ESSAI_JOURS} jours, `
      + `jusqu'au ${dateFr(fin.toISOString())}.`);
    charger();
  };

  // Retirer l'abonnement = faire retomber le compte en plan gratuit, tout de
  // suite. Le commerçant garde ses données, ses ventes et son stock restent
  // illimités ; il perd les bénéfices, les stats et l'historique long.
  // Réversible : un clic sur "+1 mois" le remet où il était.
  const retirer = async (abo) => {
    if (!confirm(`Retirer l'abonnement de ${abo.nom || abo.email} ?

`
      + `Son compte repasse en plan gratuit immédiatement. Il garde toutes ses `
      + `données et peut continuer à vendre. Tu peux le réactiver à tout moment.`)) return;
    const { error } = await supabase.from("abonnements")
      .update({ plan: "gratuit", date_fin: new Date().toISOString() })
      .eq("proprietaire_id", abo.proprietaire_id);
    if (error) { onStatut(`❌ Échec : ${error.message}`); return; }
    onStatut(`${abo.nom || abo.email} est repassé en plan gratuit.`);
    charger();
  };

  // Supprimer la ligne d'abonnement. Le COMPTE du commerçant n'est pas touché
  // et ses données restent : seule la fiche d'abonnement disparaît de cette
  // liste. Irréversible, et on perd l'historique de ce qu'il a payé — d'où la
  // double confirmation. Dans presque tous les cas, "Retirer" suffit.
  const supprimer = async (abo) => {
    if (!confirm(`⚠️ Supprimer définitivement la fiche d'abonnement de `
      + `${abo.nom || abo.email} ?

Son compte et ses données ne sont pas touchés, `
      + `mais l'historique de son abonnement sera perdu. Cette action est irréversible.`
      + `

Pour simplement arrêter de le facturer, utilise "Retirer" à la place.`)) return;
    if (!confirm(`Dernière vérification : supprimer la fiche de ${abo.email} ?`)) return;
    const { error } = await supabase.from("abonnements")
      .delete().eq("proprietaire_id", abo.proprietaire_id);
    if (error) { onStatut(`❌ Échec : ${error.message}`); return; }
    onStatut(`Fiche d'abonnement supprimée.`);
    charger();
  };

  const joursRestants = (a) => Math.ceil((new Date(a.date_fin) - new Date()) / 86400000);
  const estActif = (a) => new Date(a.date_fin) > new Date();

  const statut = (a) => {
    const j = joursRestants(a);
    if (!estActif(a)) return { c: C.red, t: "Expiré" };
    if (a.plan === "essai") return { c: C.yellow, t: `Essai ${j}j` };
    return { c: C.green, t: `Actif ${j}j` };
  };

  // Depuis combien de jours ce commerçant n'a rien fait dans Gollam.
  // null = on ne sait pas (migration 49 pas encore lancée).
  const joursInactif = (a) => {
    if (!activiteOk) return null;
    const x = activite[a.proprietaire_id];
    if (!x || !x.derniere_op) return Infinity;   // installé, jamais servi
    return Math.floor((Date.now() - new Date(x.derniere_op)) / 86400000);
  };

  // Le badge qui dit en un mot si l'app vit chez ce commerçant.
  // C'est l'information la plus importante de l'écran pendant la campagne :
  // un abonnement actif chez quelqu'un qui n'ouvre jamais l'app est un client
  // qu'on va perdre à l'échéance sans l'avoir vu venir.
  const badgeActivite = (a) => {
    const j = joursInactif(a);
    if (j === null) return null;
    if (j === Infinity) return { c: C.red, t: "Jamais utilisé" };
    if (j <= 0) return { c: C.green, t: "Actif aujourd'hui" };
    if (j === 1) return { c: C.green, t: "Actif hier" };
    if (j <= 7) return { c: C.green, t: `Il y a ${j} j` };
    if (j <= 21) return { c: C.yellow, t: `Inactif ${j} j` };
    return { c: C.red, t: `Inactif ${j} j` };
  };

  const couleurJours = (a) => {
    if (!estActif(a)) return C.red;
    const j = joursRestants(a);
    return j <= 3 ? C.red : j <= 7 ? C.yellow : C.green;
  };

  const relancer = (a) => envoyerWhatsApp(a.telephone, `Bonjour ${a.nom || ""} 👋\nVotre abonnement Gollam arrive à échéance. Pensez à renouveler (${fmt(parseInt(a.montant) || prixMensuel(1, "XOF"))}/mois) pour continuer sans interruption. 🙏`);

  const filtres = abos
    .filter(a => !recherche || (a.nom || "").toLowerCase().includes(recherche.toLowerCase()) || (a.email || "").toLowerCase().includes(recherche.toLowerCase()))
    .filter(a => {
      if (filtre === "toutes")   return true;
      if (filtre === "essais")   return a.plan === "essai" && estActif(a);
      if (filtre === "urgents")  return estActif(a) && joursRestants(a) <= 7;
      if (filtre === "inactifs") { const j = joursInactif(a); return j !== null && j > 7; }
      return !estActif(a);
    })
    // Ce qui presse en premier : l'échéance la plus proche en haut de la liste.
    .sort((x, y) => new Date(x.date_fin) - new Date(y.date_fin));

  // Chaque abonnement porte son propre montant : le prix dépend du nombre de
  // boutiques du client. Multiplier un effectif par un tarif unique donnerait
  // un chiffre faux dès le premier client multi-boutiques.
  // "actif" n'existait plus depuis la migration 45 : ce filtre ne trouvait
  // plus personne et le revenu affichait 0 F sans rien signaler.
  const ca = abos.filter(a => PAYANTS.includes(a.plan) && estActif(a))
    .reduce((t, a) => t + (parseInt(a.montant) || prixMensuel(1, "XOF")), 0);
  const dateFr = (iso) => { try { return new Date(iso).toLocaleDateString("fr-FR"); } catch { return "—"; } };

  const FILTRES = [
    { id: "toutes",   l: "Toutes" },
    { id: "essais",   l: "Essais" },
    { id: "urgents",  l: "Urgents" },
    { id: "inactifs", l: "Inactifs" },
    { id: "expirees", l: "Expirées" },
  ];

  // Pendant la campagne terrain, les deux chiffres qui comptent ne sont pas le
  // revenu : c'est combien de commerçants sont en train d'essayer Gollam, et
  // combien vont expirer dans la semaine. Un essai qui expire sans qu'on soit
  // passé voir le commerçant, c'est un client perdu sans l'avoir su.
  const essais = abos.filter(a => a.plan === "essai" && estActif(a)).length;
  const urgents = abos.filter(a => estActif(a) && joursRestants(a) <= 7).length;
  // Installés qui n'ont jamais rien enregistré. Zéro information tant que la
  // migration 49 n'est pas passée — d'où le tiret plutôt qu'un faux zéro.
  const jamais = activiteOk
    ? abos.filter(a => joursInactif(a) === Infinity).length
    : null;


  // ===================================================================
  // DEUX ÉCRANS, comme un répertoire de contacts.
  // La liste ne montre qu'une ligne par client ; on entre dans la fiche
  // pour voir son abonnement et agir dessus. Onze boutons par ligne,
  // c'était illisible dès cinq clients — et on en vise trente.
  // ===================================================================
  const fiche = abos.find(a => a.proprietaire_id === ouvert);

  // Initiales pour la pastille de la liste, comme dans un répertoire.
  const initiales = (a) => (a.nom || a.email || "?")
    .split(/[\s@._-]+/).filter(Boolean).slice(0, 2)
    .map(m => m[0].toUpperCase()).join("");

  // ---------- ÉCRAN 2 : la fiche d'un client ----------
  if (fiche) {
    const a = fiche;
    const s2 = statut(a);
    const j = joursRestants(a);
    const act = badgeActivite(a);
    const x = activite[a.proprietaire_id];
    const ligne = { display: "flex", justifyContent: "space-between", gap: 10, padding: "9px 0", borderBottom: `1px solid ${C.border}`, fontSize: 12 };
    const cle = { color: C.muted, flexShrink: 0 };
    const val = { color: C.text, textAlign: "right", flex: 1, minWidth: 0, overflowWrap: "break-word" };

    return (
      <div style={{ padding: "0 12px 12px" }}>
        <button onClick={() => setOuvert(null)} data-puce
          style={{ background: "transparent", color: C.muted, border: "none", padding: "6px 0",
            fontSize: 13, cursor: "pointer", marginBottom: 6 }}>
          ← Tous les clients
        </button>

        {/* En-tête de la fiche */}
        <div style={{ ...styleCarte(), padding: 16, marginBottom: 10, display: "flex", gap: 12, alignItems: "center" }}>
          <div style={{ width: 48, height: 48, borderRadius: 999, flexShrink: 0, background: s2.c + "22",
            color: s2.c, display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 16, fontWeight: 700 }}>{initiales(a)}</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ color: C.text, fontSize: 16, fontWeight: 700, overflowWrap: "break-word" }}>{a.nom || "—"}</div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 5 }}>
              <span style={{ background: s2.c + "22", color: s2.c, border: `1px solid ${s2.c}55`,
                borderRadius: 999, padding: "2px 9px", fontSize: 11, fontWeight: 700 }}>{s2.t}</span>
              {act && (
                <span style={{ background: act.c + "1E", color: act.c, border: `1px solid ${act.c}44`,
                  borderRadius: 999, padding: "2px 9px", fontSize: 11, fontWeight: 600 }}>{act.t}</span>
              )}
            </div>
          </div>
        </div>

        {/* Appeler / relancer, en grand : c'est ce qu'on vient faire ici. */}
        {a.telephone && (
          <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
            <button onClick={() => appeler(a.telephone)}
              style={{ flex: 1, padding: "11px 0", background: C.green + "18", color: C.green,
                border: `1px solid ${C.green}44`, borderRadius: R.bouton, fontSize: 13, fontWeight: 700,
                cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 7 }}>
              <Icone nom="appeler" taille={16} /> Appeler
            </button>
            <button onClick={() => relancer(a)}
              style={{ flex: 1, padding: "11px 0", background: "#25D36618", color: "#25D366",
                border: "1px solid #25D36644", borderRadius: R.bouton, fontSize: 13, fontWeight: 700,
                cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 7 }}>
              <Icone nom="whatsapp" taille={16} /> Relancer
            </button>
          </div>
        )}

        {/* Toutes les données du client, lisibles d'un coup d'oeil. */}
        <div style={{ ...styleCarte(), padding: 16, marginBottom: 10 }}>
          <div style={{ color: C.muted, fontWeight: 700, fontSize: 11, marginBottom: 4 }}>COORDONNÉES</div>
          <div style={ligne}><span style={cle}>Email</span><span style={val}>{a.email || "—"}</span></div>
          <div style={ligne}><span style={cle}>Téléphone</span><span style={val}>{a.telephone || "—"}</span></div>
          <div style={{ ...ligne, borderBottom: "none" }}><span style={cle}>Inscrit le</span>
            <span style={val}>{a.created_at ? dateFr(a.created_at) : "—"}</span></div>
        </div>

        <div style={{ ...styleCarte(), padding: 16, marginBottom: 10 }}>
          <div style={{ color: C.muted, fontWeight: 700, fontSize: 11, marginBottom: 4 }}>ABONNEMENT</div>
          <div style={ligne}><span style={cle}>Formule</span>
            <span style={val}>{a.plan === "essai" ? `Essai gratuit` : a.plan === "entreprise" ? "Entreprise"
              : a.plan === "pro" ? "Pro" : a.plan === "gratuit" ? "Gratuit" : a.plan || "—"}</span></div>
          <div style={ligne}><span style={cle}>Montant</span><span style={val}>{fmt(parseInt(a.montant) || 0)} / mois</span></div>
          <div style={ligne}><span style={cle}>Boutiques facturées</span><span style={val}>{a.boutiques_facturees || 1}</span></div>
          <div style={ligne}><span style={cle}>Échéance</span><span style={val}>{dateFr(a.date_fin)}</span></div>
          <div style={{ ...ligne, borderBottom: "none" }}><span style={cle}>Reste</span>
            <span style={{ ...val, color: couleurJours(a), fontWeight: 700 }}>
              {estActif(a) ? `${j} jour${j > 1 ? "s" : ""}` : `expiré depuis ${-j} j`}</span></div>
        </div>

        {/* L'activité réelle : la question qui décide s'il faut aller le voir. */}
        <div style={{ ...styleCarte(), padding: 16, marginBottom: 10 }}>
          <div style={{ color: C.muted, fontWeight: 700, fontSize: 11, marginBottom: 4 }}>UTILISATION</div>
          {!activiteOk ? (
            <div style={{ color: C.muted, fontSize: 12, paddingTop: 6, lineHeight: 1.5 }}>
              <div style={{ fontStyle: "italic", marginBottom: 6 }}>Inconnue.</div>
              <div style={{ color: C.yellow }}>{activiteErreur || "Raison non précisée."}</div>
            </div>
          ) : (
            <>
              <div style={ligne}><span style={cle}>Dernière opération</span>
                <span style={{ ...val, color: act ? act.c : C.text, fontWeight: 700 }}>
                  {x?.derniere_op ? dateFr(x.derniere_op) : "jamais"}</span></div>
              <div style={ligne}><span style={cle}>Opérations en tout</span><span style={val}>{x?.ops_total || 0}</span></div>
              <div style={{ ...ligne, borderBottom: "none" }}><span style={cle}>Cette semaine</span>
                <span style={val}>{x?.ops_7j || 0}</span></div>
            </>
          )}
        </div>

        {/* ----- Les actions ----- */}
        <div style={{ ...styleCarte(), padding: 16 }}>
          <div style={{ color: C.muted, fontWeight: 700, fontSize: 11, marginBottom: 10 }}>MODIFIER L'ABONNEMENT</div>

          {/* Le plan AVANT la durée : sans ce choix, "+1 mois" mettait tout
              le monde en Pro, et un client qui venait de payer 25 000 F se
              retrouvait facturé 5 000 sans que personne ne le voie. */}
          <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
            {[["pro", "Pro", prixPro(a)],
              ["entreprise", "Entreprise", PLAFOND_MENSUEL]].map(([k, nom, prix]) => {
              const sel = planPour(a) === k;
              return (
                <button key={k} onClick={() => setPlanChoisi(pp => ({ ...pp, [a.proprietaire_id]: k }))}
                  style={{ flex: 1, padding: "9px 0", borderRadius: 6, fontSize: 12, cursor: "pointer",
                    fontWeight: sel ? "bold" : "normal",
                    background: sel ? C.text + "12" : "transparent",
                    color: sel ? C.text : C.muted,
                    border: `1px solid ${sel ? C.text + "55" : C.border}` }}>
                  {nom} · {fmt(prix)}
                </button>
              );
            })}
          </div>

          <div style={{ display: "flex", gap: 6 }}>
            <button onClick={() => prolonger(a, -1)} title="Retirer un mois (corriger une erreur)"
              style={{ flex: 1, padding: "9px 0", background: "transparent", color: C.muted, border: `1px solid ${C.border}`, borderRadius: 6, fontSize: 12, fontWeight: "bold", cursor: "pointer" }}>
              −1 mois
            </button>
            {[1, 3, 6, 12].map(m => (
              <button key={m} onClick={() => prolonger(a, m)}
                style={{ flex: 1, padding: "9px 0", background: C.green + "18", color: C.green, border: `1px solid ${C.green}44`, borderRadius: 6, fontSize: 12, fontWeight: "bold", cursor: "pointer" }}>
                +{m} mois
              </button>
            ))}
          </div>

          {/* Échéance à la main : pour corriger sans compter en mois. */}
          <div style={{ display: "flex", gap: 6, marginTop: 6, alignItems: "center" }}>
            <input type="date" aria-label="Échéance"
              value={dateChoisie[a.proprietaire_id] ?? (a.date_fin ? String(a.date_fin).slice(0, 10) : "")}
              onChange={e => setDateChoisie(d => ({ ...d, [a.proprietaire_id]: e.target.value }))}
              style={{ flex: 1, padding: "8px", background: C.bg, color: C.text, border: `1px solid ${C.border}`, borderRadius: 6, fontSize: 12 }} />
            <button onClick={() => fixerEcheance(a)}
              style={{ padding: "9px 14px", background: C.surface2, color: C.text, border: `1px solid ${C.border}`, borderRadius: 6, fontSize: 12, fontWeight: "bold", cursor: "pointer" }}>
              Fixer
            </button>
          </div>

          {/* Retirer est le geste courant et reste neutre ; supprimer est
              rare, destructeur, et ne porte le rouge qu'au survol. */}
          <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
            <button onClick={() => donnerEssai(a)}
              title={`Essai gratuit de ${DUREE_ESSAI_JOURS} jours, toutes fonctions`}
              style={{ flex: 1, padding: "9px 0", background: C.surface2, color: C.text, border: `1px solid ${C.border}`, borderRadius: 6, fontSize: 12, fontWeight: "bold", cursor: "pointer" }}>
              Essai {DUREE_ESSAI_JOURS} j
            </button>
            <button onClick={() => retirer(a)} data-puce
              style={{ flex: 1, padding: "9px 0", background: "transparent", color: C.muted, border: `1px solid ${C.border}`, borderRadius: 6, fontSize: 12, cursor: "pointer" }}>
              Retirer l'abonnement
            </button>
            <button onClick={() => supprimer(a)} data-puce title="Supprimer la fiche"
              style={{ padding: "9px 11px", background: "transparent", color: C.muted, border: `1px solid ${C.border}`, borderRadius: 6, fontSize: 12, cursor: "pointer", display: "flex", alignItems: "center" }}>
              <Icone nom="supprimer" taille={15} />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ---------- ÉCRAN 1 : l'annuaire ----------
  return (
    <div style={{ padding: "0 12px 12px" }}>
      <div style={{ display: "flex", gap: 6, marginBottom: 12 }}>
        {[["clients", "Clients"], ["parc", "Utilisateurs"], ["codes", "Codes d'activation"]].map(([id, nom]) => (
          <button key={id} onClick={() => setVue(id)}
            style={{ flex: 1, minHeight: 42, borderRadius: R.petit, fontSize: 12, cursor: "pointer",
              background: vue === id ? C.green : "transparent",
              color: vue === id ? "#fff" : C.text,
              border: `1px solid ${vue === id ? C.green : C.border}`,
              fontWeight: vue === id ? "bold" : "normal" }}>
            {nom}
          </button>
        ))}
      </div>

      {vue === "parc" && (
        <AdminBoutiques lignes={parc} erreur={parcErreur} onRafraichir={chargerParc}
          onMarquer={marquerPosition} onRetirer={retirerPosition} />
      )}

      {vue === "codes" && <CodesActivation onStatut={onStatut} />}

      {vue === "clients" && (<>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 12 }}>
        {[[t("admin_clients").toUpperCase(), abos.length, C.text],
          [t("revenu_mensuel").toUpperCase(), fmt(ca), C.green],
          ["ESSAIS EN COURS", essais, essais ? C.yellow : C.muted],
          ["EXPIRE SOUS 7 J", urgents, urgents ? C.red : C.muted],
          ["JAMAIS UTILISÉ", jamais === null ? "—" : jamais, jamais ? C.red : C.muted]].map(([titre, valeur, couleur]) => (
          <div key={titre} style={{ background: C.surface, padding: 14, borderRadius: 8, border: `1px solid ${C.border}` }}>
            <div style={{ fontSize: 11, color: C.muted, fontWeight: "bold" }}>{titre}</div>
            <div style={{ fontSize: 22, fontWeight: "bold", color: couleur, marginTop: 4 }}>{valeur}</div>
          </div>
        ))}
      </div>

      <input type="text" placeholder="Rechercher un client…" value={recherche} onChange={e => setRecherche(e.target.value)}
        style={{ width: "100%", padding: "10px 14px", background: C.surface, border: `1px solid ${C.border}`, borderRadius: 8, color: C.text, fontSize: 13, boxSizing: "border-box", marginBottom: 8 }} />

      {/* FILTRES RAPIDES */}
      <div style={{ display: "flex", gap: 5, marginBottom: 12 }}>
        {FILTRES.map(f => (
          <button key={f.id} onClick={() => setFiltre(f.id)}
            style={{ flex: 1, padding: "7px 0", borderRadius: 8, fontSize: 11, fontWeight: "bold", cursor: "pointer",
              border: `1px solid ${filtre === f.id ? C.green : C.border}`, background: filtre === f.id ? C.green + "22" : "transparent", color: filtre === f.id ? C.green : C.muted }}>
            {f.l}
          </button>
        ))}
      </div>

      <div style={{ ...styleCarte(), padding: "6px 14px 10px" }}>
        <div style={{ color: C.muted, fontWeight: "bold", fontSize: 11, margin: "8px 0 4px" }}>
          <Icone nom="documents" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />
          {t("abonnements").toUpperCase()} ({filtres.length})
        </div>
        {filtres.length === 0 && <div style={{ color: C.muted, fontSize: 12, fontStyle: "italic", padding: "8px 0" }}>Aucun client.</div>}

        {filtres.map(a => {
          const s2 = statut(a);
          const j = joursRestants(a);
          const act = badgeActivite(a);
          return (
            <button key={a.proprietaire_id} onClick={() => setOuvert(a.proprietaire_id)}
              style={{ width: "100%", display: "flex", alignItems: "center", gap: 11, textAlign: "left",
                padding: "11px 0", background: "transparent", border: "none",
                borderBottom: `1px solid ${C.border}`, cursor: "pointer" }}>
              <span style={{ width: 38, height: 38, borderRadius: 999, flexShrink: 0, background: s2.c + "20",
                color: s2.c, display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: 13, fontWeight: 700 }}>{initiales(a)}</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", color: C.text, fontSize: 13, fontWeight: 600,
                  whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{a.nom || a.email || "—"}</span>
                <span style={{ display: "block", fontSize: 11, marginTop: 2,
                  whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  <span style={{ color: couleurJours(a), fontWeight: 600 }}>
                    {estActif(a) ? `${j} j restants` : `expiré depuis ${-j} j`}
                  </span>
                  {act && <><span style={{ color: C.muted }}> · </span><span style={{ color: act.c }}>{act.t}</span></>}
                </span>
              </span>
              <span style={{ color: C.muted, flexShrink: 0, display: "flex", alignItems: "center" }}>
                <Icone nom="fleche" taille={17} />
              </span>
            </button>
          );
        })}
      </div>
      </>)}
    </div>
  );
}
