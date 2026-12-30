import { useState, useMemo, useEffect, useRef } from "react";
import { C, fmt, heure, todayISO, isoVersFr, envoyerWhatsApp, ageEnJours, SEUIL_RETARD, R, TAILLES } from "../theme";
import { dettesOuvertes } from "../dettes";
import { dateMetier } from "../operations";
import { EtatVide } from "./Etats";
import { Icone } from "../icones";
import ChoixMode from "./ChoixMode";
import { imprimerRecuPaiement, envoyerRecuPaiementWhatsApp, SENS_CLIENT } from "../recuPaiement";
import { BLOQUEE } from "../impression";
import { BandeCompteurs } from "./Compteurs";
import { t } from "../i18n";
import { supabase } from "../supabase";
import { messageRelance as buildRelance, relancerWhatsApp, relancerSMS as relanceSMS } from "../relance";
import DetteAvant from "./DetteAvant";
import AvatarClient from "./AvatarClient";
import { cleClient, normNom } from "../clients";

// Part déjà remboursée, bornée et sans NaN si le total est à zéro.
const pourcentRembourse = (c) => {
  const total = c.total || 0;
  if (total <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round(((c.avance || 0) / total) * 100)));
};

export default function Credits({ credits: toutesLesFiches, kpi, boutiqueId, onRefresh, onStatut, boutique, clientsConnus = [], monNom = "Patron" }) {
  /* CE CARNET NE MONTRE QUE CE QU'ON DOIT ENCORE.

     Depuis le 27 décembre 2026, une dette remboursée n'est plus effacée de
     la base : sa fiche reste, avec un reste à zéro (voir le commentaire du
     versement plus bas). C'est la mémoire du client, et elle sert au Suivi
     Client. Mais le carnet de crédits, lui, répond à une seule question —
     « qui me doit encore de l'argent ? » — et une liste de dettes soldées
     n'y a rien à faire. On les écarte ici, et nulle part ailleurs. */
  /* 30 déc. 2026 — ce filtre vivait ici seul, et la pastille de l'onglet
     comptait les fiches brutes de son côté : elle ne redescendait donc
     jamais quand un client réglait. La règle est maintenant dans
     `src/dettes.js`, et les deux la lisent au même endroit. */
  const credits = useMemo(() => dettesOuvertes(toutesLesFiches), [toutesLesFiches]);
  // VISAGES DES DÉBITEURS
  //
  // C'est l'écran où l'argent fuit : trente à cinquante personnes qui doivent,
  // et un commerçant qui lit mal ne peut pas retrouver seul laquelle. Un
  // visage se reconnaît sans savoir lire.
  //
  // On ne charge que les vignettes, et jamais en bloquant : si le réseau ne
  // suit pas, l'écran s'affiche sans les photos. Les dettes passent avant
  // les images — c'est pour les dettes qu'on ouvre cet écran.
  /* On range la boutique AVEC les photos plutôt que de vider l'état quand
     elle change. Appeler setState directement dans un effet est à la fois
     interdit par la règle des hooks et inutile ici : il suffit d'ignorer des
     photos qui ne sont pas celles de la boutique affichée. Sans ça, changer
     de boutique montrerait brièvement les visages de la précédente en face
     des noms de la nouvelle. */
  const [photosClients, setPhotosClients] = useState({ bid: null, map: {} });
  useEffect(() => {
    if (!boutiqueId) return undefined;
    let vivant = true;
    /* Pas de .not("photo_min","is",null) ici : le tri se fait juste en
       dessous, en JavaScript. Écarter les valeurs nulles côté base ne
       gagnait rien (une colonne vide ne pèse rien, et c'est `photo` qu'on
       exclut déjà), mais ajoutait une méthode que trois écrans voisins ne
       savaient pas imiter — leurs tests cassaient pour une raison sans
       rapport avec les crédits. */
    supabase.from("clients").select("nom, photo_min")
      .eq("boutique_id", boutiqueId)
      .then(({ data, error }) => {
        // Migration 62 pas encore appliquée, ou hors ligne : pas de photos,
        // et c'est tout. Aucune raison d'alerter le patron.
        if (error || !vivant || !data) return;
        const m = {};
        data.forEach(cl => {
          if (cl.nom && cl.photo_min) m[String(cl.nom).trim().toLowerCase()] = cl.photo_min;
        });
        setPhotosClients({ bid: boutiqueId, map: m });
      })
      .catch(() => {});
    return () => { vivant = false; };
  }, [boutiqueId]);
  const photoDuClient = (nom) => (
    photosClients.bid === boutiqueId
      ? photosClients.map[String(nom || "").trim().toLowerCase()] || ""
      : ""
  );

  // Saisie d'une dette contractée avant l'installation de l'application.
  const [detteAvant, setDetteAvant] = useState(false);
  const infosDe = (c) => ({ nom: c.client, phone: c.client_phone, article: c.article, total: c.total, avance: c.avance, reste: c.reste_a_payer });
  // Sans numéro enregistré, WhatsApp ouvre son carnet d'adresses et demande
  // de choisir la personne à la main. Ce n'est pas une panne, mais il faut
  // le dire : sinon le patron croit que l'app s'est trompée de client.
  const relancer = (c) => {
    if (!c.client_phone) {
      onStatut(`ℹ️ ${c.client} n'a pas de numéro enregistré : WhatsApp va te demander de le choisir dans tes contacts. Ajoute son numéro pour éviter ça.`);
    }
    relancerWhatsApp(infosDe(c), boutique);
  };
  const relancerSMS = (c) => {
    if (!c.client_phone) { onStatut(`⚠️ ${c.client} n'a pas de numéro : impossible d'envoyer un SMS.`); return; }
    relanceSMS(infosDe(c), boutique);
  };

  /* UN CONTACT, UNE CARTE.
     Trois crédits d'Amadou faisaient trois cartes « Amadou » empilées. Ce
     n'est pas qu'encombrant : ça empêche de voir ce qu'une personne doit AU
     TOTAL, qui est la seule question qu'on se pose devant ce carnet. On
     regroupe par personne et on garde les lignes à l'intérieur —
     l'encaissement se fait par crédit, pas par personne. */
  const groupesClients = useMemo(() => {
    const map = new Map();
    credits.forEach(c => {
      /* Le NUMÉRO fait foi, le nom seulement à défaut : la même personne
         notée « Ahmad » un jour et « Flaba » le lendemain doit faire un seul
         contact. La règle est partagée avec l'écran Suivi Client — deux
         copies finiraient par diverger, et deux écrans donneraient alors
         deux dettes différentes pour la même personne. */
      const cle = cleClient(c.client, c.client_phone);
      if (!map.has(cle)) map.set(cle, { cle, nom: c.client || "(sans nom)", noms: [], total: 0, lignes: [] });
      const g = map.get(cle);
      g.total += c.reste_a_payer || 0;
      g.lignes.push(c);
      const n = c.client || "";
      if (n && !g.noms.some(x => normNom(x) === normNom(n))) g.noms.push(n);
      // Le nom affiché est celui du crédit le plus récent : c'est
      // l'orthographe que le patron écrit aujourd'hui.
      const ts = new Date(c.created_at || c.date || 0).getTime();
      if (!g.ts || ts > g.ts) { g.ts = ts; if (n) g.nom = n; }
    });
    // Le plus endetté d'abord : c'est par lui qu'on commence une tournée.
    return [...map.values()].sort((x, y) => y.total - x.total);
  }, [credits]);

  const [montantsRembours, setMontantsRembours] = useState({});
  // Date des versements saisis sur cet écran. Un versement est de l'argent qui
  // entre en caisse : s'il tombe au mauvais jour, la recette du soir est fausse.
  const [dateVers, setDateVers] = useState(todayISO());
  const [dateOuverte, setDateOuverte] = useState(false);
  const versAutreJour = dateVers !== todayISO();

  // Créances en retard (impayées depuis +SEUIL_RETARD jours), triées par ancienneté
  const enRetard = useMemo(
    () => credits
      .filter(c => (c.reste_a_payer || 0) > 0 && ageEnJours(c) >= SEUIL_RETARD)
      .sort((a, b) => ageEnJours(b) - ageEnJours(a)),
    [credits]
  );
  const totalRetard = enRetard.reduce((s, c) => s + (c.reste_a_payer || 0), 0);

  // RELANCE GROUPÉE — une à la fois, et c'est volontaire.
  //
  // Avant, l'app ouvrait N fenêtres WhatsApp à 600 ms d'intervalle et
  // annonçait « 8 relance(s) ouverte(s) ». C'était faux : dès la première,
  // le téléphone quitte le navigateur pour WhatsApp, et les suivantes ne
  // partent jamais. Le patron croyait avoir relancé huit clients alors
  // qu'un seul avait reçu quelque chose.
  //
  // WhatsApp n'a aucun moyen d'ouvrir plusieurs discussions d'un coup. On
  // ne fait donc pas semblant : on guide, un client après l'autre, et on
  // retient qui est déjà fait pour pouvoir reprendre où on s'est arrêté.
  const [fileRelance, setFileRelance] = useState(null); // { liste, position }

  const sansNumero = useMemo(() => enRetard.filter(c => !c.client_phone), [enRetard]);
  const avecNumero = useMemo(() => enRetard.filter(c => c.client_phone), [enRetard]);

  const ouvrirFileRelance = () => {
    if (avecNumero.length === 0) {
      onStatut("⚠️ Aucun client en retard n'a de numéro enregistré. Ajoute leur numéro sur leur fiche.");
      return;
    }
    setFileRelance({ liste: avecNumero, position: 0 });
  };

  const relancerCourant = () => {
    const c = fileRelance?.liste[fileRelance.position];
    if (!c) return;
    envoyerWhatsApp(c.client_phone, buildRelance(infosDe(c), boutique));
    avancerFile();
  };

  const avancerFile = () => {
    setFileRelance(f => {
      if (!f) return null;
      const suivant = f.position + 1;
      if (suivant >= f.liste.length) {
        onStatut("✅ Tu as parcouru tous les clients en retard.");
        return null;
      }
      return { ...f, position: suivant };
    });
  };

  /* UN DOUBLE APPUI NE COMPTE PAS L'ARGENT DEUX FOIS.

     Rien ne bloquait le bouton pendant l'écriture. Or c'est le réflexe
     naturel quand le premier appui semble ne rien faire — et sur un réseau
     lent, il ne fait rien de visible pendant plusieurs secondes.

     Les deux appuis lisent la MÊME fiche (celle de l'état React, pas
     encore rafraîchie) : deux lignes de versement entrent au journal, donc
     dans la recette du jour, pendant que la dette ne baisse que d'un
     versement. Les livres ne tombent plus juste, et l'écart est invisible
     tant qu'on ne recompte pas la caisse.

     Verrou par référence : il doit être vu par le second appui tout de
     suite, sans attendre un rendu. Et par fiche, pour que deux clients
     puissent payer l'un après l'autre sans se gêner. */
  const encaissementsEnCours = useRef(new Set());

  /* LE MODE DE PAIEMENT DU VERSEMENT — 23 déc. 2026.

     Le patron : « dans les paiements, on doit demander les modes de
     paiement. Lors des règlements d'un client, dans tous les côtés de
     paiement. »

     Jusqu'ici, cet écran n'en demandait aucun : l'insertion partait sans
     `mode_paiement`, et tout retombait en espèces (modePaiement() rend
     MODES_PAIEMENT[0] quand l'identifiant est inconnu).

     CE QUE ÇA CASSAIT. La clôture du soir compare le tiroir au total des
     espèces. Un client qui règle 50 000 F par Wave, enregistré en
     espèces, fabrique un manque de 50 000 F dans la caisse. Le
     commerçant cherche alors un vol qui n'existe pas — et l'erreur
     accuse quelqu'un en silence.

     UN MODE PAR FICHE, pas un seul pour l'écran : deux clients peuvent
     passer payer l'un après l'autre, l'un en espèces, l'autre par Orange
     Money. Un réglage global ferait traîner le choix du premier sur le
     second. */
  const [modesVers, setModesVers] = useState({});

  /* LE REÇU DU DERNIER VERSEMENT — 23 déc. 2026, demandé par le patron :
     « on doit pouvoir faire un reçu de paiement après un règlement ».

     ON N'IMPRIME PAS TOUT SEUL. Beaucoup de versements se font sans que
     le client attende un papier, et une fenêtre d'impression qui s'ouvre
     à chaque encaissement, en pleine vente, serait insupportable. On
     propose : le commerçant décide.

     UN SEUL REÇU EN MÉMOIRE, le dernier. Garder une pile donnerait au
     commerçant le choix entre plusieurs boutons identiques, et c'est
     comme ça qu'on imprime le reçu du mauvais client. */
  const [recu, setRecu] = useState(null);
  const modeDe = (id) => modesVers[id] || "especes";

  const encaisserCredit = async (creditId) => {
    if (encaissementsEnCours.current.has(creditId)) return;
    const fiche = credits.find(c => c.id === creditId);
    if (!fiche) return;
    const montant = parseInt(montantsRembours[creditId]) || 0;
    if (montant <= 0) { onStatut("⚠️ Entre un montant valide."); return; }
    if (montant > fiche.reste_a_payer) { onStatut(`⚠️ Dépasse la dette (${fmt(fiche.reste_a_payer)})`); return; }

    encaissementsEnCours.current.add(creditId);
    try {
      const nouveau = fiche.reste_a_payer - montant;

      // L'argent entre en caisse AVANT qu'on touche à la dette : si cette
      // écriture rate, rien n'a bougé et le commerçant peut simplement
      // recommencer. Sans cette vérification, l'app annonçait « versement
      // noté » même quand rien n'était enregistré.
      const { error: errHisto } = await supabase.from("historique").insert({
        boutique_id: boutiqueId,
        heure: heure(),
        date_iso: dateMetier(dateVers), // un versement de samedi tapé lundi
        texte: `💰 Versement de ${fiche.client} (${fiche.article})`,
        type: "vente",
        montant,
        mode_paiement: modeDe(creditId),
        benefice_etabli: 0,
        details_facture: { client: fiche.client, article: `Acompte : ${fiche.article}`, total: montant, reste: nouveau, type: nouveau === 0 ? "Solde de Compte" : "Remboursement Partiel" }
      });
      if (errHisto) {
        onStatut(`❌ Le versement n'a pas été enregistré (${errHisto.message}). Rien n'a changé, recommence.`);
        return;
      }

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
      const { error: errCredit } = await supabase.from("credits")
        .update({ avance: fiche.avance + montant, reste_a_payer: nouveau })
        .eq("id", creditId);

      if (errCredit) {
        // Cas le plus dangereux de l'écran : le client a payé, l'argent est
        // bien compté, mais sa dette n'a pas bougé. Sans ce message, le
        // commerçant relancerait par WhatsApp un client qui a déjà payé.
        onStatut(`⚠️ Les ${fmt(montant)} sont bien comptés, MAIS la dette de ${fiche.client} `
          + `n'a pas pu être mise à jour (${errCredit.message}). Vérifie sa fiche avant de le relancer.`);
        onRefresh();
        return;
      }

      onStatut(nouveau === 0
        ? `✅ Crédit de ${fiche.client} entièrement soldé !`
        : `✅ Versement noté. Reste : ${fmt(nouveau)}`);

      /* LE REÇU EST PRÉPARÉ APRÈS COUP, jamais avant : un reçu de
         quelque chose qui n'a pas été enregistré est un faux. On arrive
         ici seulement quand l'argent ET la dette sont écrits. */
      setRecu({
        sens: SENS_CLIENT,
        nom: fiche.client,
        telephone: fiche.client_phone || "",
        montant,
        mode: modeDe(creditId),
        reste: nouveau,
        motif: fiche.article ? `Acompte : ${fiche.article}` : null,
        id: creditId,
        heure: heure(),
        vendeur: monNom,
      });

      setMontantsRembours(prev => ({ ...prev, [creditId]: "" }));
      onRefresh();
    } finally {
      // Le verrou se lève quoi qu'il arrive, sinon un échec rendrait la
      // fiche définitivement inencaissable jusqu'au rechargement.
      encaissementsEnCours.current.delete(creditId);
    }
  };

  /* LE CHIFFRE AVANT D'OUVRIR. Sur un carnet de 200 crédits, personne ne
     compte. Les trois nombres qui changent une décision : combien de
     personnes me doivent, combien sont en retard, et surtout COMBIEN ON
     ME DOIT EN TOUT. */
  const totalDu = useMemo(
    () => credits.reduce((s2, c) => s2 + (c.reste_a_payer || 0), 0), [credits]);

  return (
    <div style={{ padding: "0 12px 12px" }}>
      <BandeCompteurs
        tuiles={[
          { libelle: "CLIENTS", valeur: groupesClients.length, couleur: C.text },
          { libelle: "CRÉDITS", valeur: credits.length, couleur: C.text },
          { libelle: "EN RETARD", valeur: enRetard.length, couleur: enRetard.length > 0 ? C.red : C.green },
        ]}
        montant={totalDu > 0 ? fmt(totalDu) : null}
        libelleMontant="Ce qu'on me doit" />

      {/* LE REÇU DU DERNIER VERSEMENT. En haut, parce que le client est
          encore devant le comptoir quand il le demande. */}
      {recu && (
        <div style={{ background: C.surface2, border: `1px solid ${C.green}`, borderRadius: R.carte, padding: 12, marginBottom: 10 }}>
          <div style={{ fontSize: TAILLES.texte, color: C.text, fontWeight: 600, marginBottom: 8 }}>
            🧾 Reçu de {recu.nom} — {fmt(recu.montant)}
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button onClick={() => {
              /* Une fenêtre refusée doit s'expliquer : sans ce message,
                 le commerçant tape sur le bouton et il ne se passe
                 RIEN — il croit l'application cassée. */
              if (imprimerRecuPaiement(recu, boutique) === BLOQUEE) {
                onStatut("⚠️ Ton navigateur a bloqué la fenêtre du reçu. Autorise les fenêtres pour ce site, puis réessaie.");
              }
            }}
              style={{ flex: "1 1 120px", minHeight: 44, background: C.yellow, color: C.bg, border: "none", borderRadius: R.bouton, fontWeight: 700, cursor: "pointer", fontSize: TAILLES.texte }}>
              🖨️ Imprimer
            </button>
            <button onClick={() => {
              if (!recu.telephone) {
                onStatut(`ℹ️ ${recu.nom} n'a pas de numéro enregistré : WhatsApp va te demander de le choisir dans tes contacts.`);
              }
              envoyerRecuPaiementWhatsApp(recu, boutique, recu.telephone);
            }}
              style={{ flex: "1 1 120px", minHeight: 44, background: C.green, color: C.bg, border: "none", borderRadius: R.bouton, fontWeight: 700, cursor: "pointer", fontSize: TAILLES.texte }}>
              📲 WhatsApp
            </button>
            <button onClick={() => setRecu(null)} aria-label="Fermer le reçu"
              style={{ minHeight: 44, padding: "0 14px", background: "transparent", color: C.muted, border: `1px solid ${C.border}`, borderRadius: R.bouton, cursor: "pointer", fontSize: TAILLES.texte }}>
              ✕
            </button>
          </div>
        </div>
      )}

      {detteAvant && (
        <DetteAvant boutiqueId={boutiqueId} credits={credits} clientsConnus={clientsConnus} monNom={monNom}
          onFait={onRefresh} onStatut={onStatut} onClose={() => setDetteAvant(false)} />
      )}

      {/* FAIRE ENTRER LE CARNET PAPIER. Placé tout en haut et visible même
          quand la liste est vide : c'est précisément quand un commerçant
          découvre Gollam, avec zéro crédit dedans et un carnet plein à
          côté, qu'il a besoin de ce bouton. */}
      <button type="button" onClick={() => setDetteAvant(true)}
        style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, width: "100%", boxSizing: "border-box", padding: 11, marginBottom: 10, background: C.blue + "18", color: C.blue, border: `1px solid ${C.blue}44`, borderRadius: R.bouton, fontWeight: 600, fontSize: 13, cursor: "pointer" }}>
        <Icone nom="credits" taille={15} />Dette d'avant Gollam
      </button>
      {/* DATE DES VERSEMENTS — repliée tant qu'on encaisse aujourd'hui */}
      <div style={{ marginBottom: 10 }}>
        {!versAutreJour && !dateOuverte ? (
          <button type="button" data-puce onClick={() => setDateOuverte(true)}
            style={{ display: "flex", alignItems: "center", gap: 5, marginLeft: "auto", background: "transparent", border: "none", padding: "12px 4px", minHeight: 44, color: C.muted, fontSize: 11, cursor: "pointer" }}>
            <Icone nom="heure" taille={13} />Versements du jour<span style={{ color: C.blue, fontWeight: 600 }}>· changer</span>
          </button>
        ) : (
          <div style={{ padding: versAutreJour ? "10px 12px" : 0, borderRadius: 10, background: versAutreJour ? C.yellow + "1F" : "transparent" }}>
            <label htmlFor="date-versement" style={{ display: "block", fontSize: 11, color: versAutreJour ? C.yellow : C.muted, fontWeight: 500, marginBottom: 4 }}>
              DATE DES VERSEMENTS
            </label>
            <input id="date-versement" type="date" value={dateVers} max={todayISO()} autoFocus
              onChange={e => setDateVers(e.target.value || todayISO())}
              style={{ width: "100%", padding: "9px 12px", background: C.surface2, border: `1px solid ${versAutreJour ? C.yellow : C.border}`, borderRadius: 12, color: versAutreJour ? C.yellow : C.text, fontSize: 13, fontWeight: versAutreJour ? 600 : 400, boxSizing: "border-box", outline: "none" }} />
            {versAutreJour && (
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 6, fontSize: 11, color: C.yellow, fontWeight: 600 }}>
                <span style={{ flex: 1 }}><Icone nom="alerte" taille={14} />Les versements iront au {isoVersFr(dateVers)}, pas dans la recette du jour.</span>
                <button type="button" data-puce onClick={() => { setDateVers(todayISO()); setDateOuverte(false); }}
                  style={{ background: "transparent", border: `1px solid ${C.yellow}66`, borderRadius: 999, color: C.yellow, fontSize: 11, fontWeight: 700, padding: "2px 8px", cursor: "pointer", flexShrink: 0 }}>
                  Aujourd'hui
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* RELANCES AUTOMATIQUES : clients en retard */}
      {enRetard.length > 0 && (
        <div style={{ background: C.red + "14", borderRadius: 8, border: `1px solid ${C.red}55`, padding: 14, marginBottom: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
            <div style={{ color: C.red, fontWeight: "bold", fontSize: 13 }}>
              ⏰ {enRetard.length} client(s) en retard (+{SEUIL_RETARD}j)
            </div>
            <span style={{ color: C.red, fontWeight: "bold", fontSize: 12 }}>{fmt(totalRetard)}</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 10 }}>
            {enRetard.slice(0, 4).map(c => (
              <div key={c.id} style={{ display: "flex", justifyContent: "space-between", fontSize: 12, gap: 8 }}>
                <span style={{ color: C.text, flex: 1, minWidth: 0 }}>{c.client} <span style={{ color: C.muted }}>· {ageEnJours(c)}j</span></span>
                <span style={{ color: C.red, fontWeight: "bold", flexShrink: 0, whiteSpace: "nowrap" }}>{fmt(c.reste_a_payer)}</span>
              </div>
            ))}
            {enRetard.length > 4 && <div style={{ fontSize: 11, color: C.muted, fontStyle: "italic" }}>… +{enRetard.length - 4} autres</div>}
          </div>
          {sansNumero.length > 0 && (
            <div style={{ fontSize: 11, color: C.muted, marginBottom: 8 }}>
              {sansNumero.length} client(s) sans numéro : {sansNumero.slice(0, 3).map(c => c.client).join(", ")}
              {sansNumero.length > 3 ? "…" : ""} — ajoute leur numéro pour pouvoir les relancer.
            </div>
          )}

          {!fileRelance ? (
            <button onClick={ouvrirFileRelance}
              style={{ width: "100%", minHeight: 44, background: "#25D366", color: "#fff", border: "none", borderRadius: R.bouton, fontWeight: 700, fontSize: 13, cursor: "pointer" }}>
              <Icone nom="whatsapp" taille={15} style={{ verticalAlign: -2, marginRight: 6 }} />
              Relancer les retards un par un ({avecNumero.length})
            </button>
          ) : (
            <div style={{ background: C.surface, borderRadius: R.carte, padding: 12, border: `1px solid ${C.border}` }}>
              <div style={{ fontSize: 11, color: C.muted, marginBottom: 6 }}>
                Client {fileRelance.position + 1} sur {fileRelance.liste.length}
              </div>
              <div style={{ fontWeight: 700, color: C.text, fontSize: TAILLES.moyen }}>
                {fileRelance.liste[fileRelance.position].client}
              </div>
              <div style={{ fontSize: 11, color: C.muted, marginBottom: 10 }}>
                doit {fmt(fileRelance.liste[fileRelance.position].reste_a_payer)} · {ageEnJours(fileRelance.liste[fileRelance.position])} jours
              </div>
              {/* WhatsApp ne sait ouvrir qu'une discussion à la fois : on le
                  dit, au lieu de laisser croire que tout est parti. */}
              <div style={{ fontSize: 11, color: C.muted, marginBottom: 10 }}>
                WhatsApp va s'ouvrir avec le message prêt. Envoie-le, puis reviens ici pour le suivant.
              </div>
              <button onClick={relancerCourant}
                style={{ width: "100%", minHeight: 46, background: "#25D366", color: "#fff", border: "none", borderRadius: R.bouton, fontWeight: 700, fontSize: 13, cursor: "pointer" }}>
                <Icone nom="whatsapp" taille={15} style={{ verticalAlign: -2, marginRight: 6 }} />
                Ouvrir WhatsApp pour {fileRelance.liste[fileRelance.position].client}
              </button>
              <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                <button onClick={avancerFile}
                  style={{ flex: 1, minHeight: 44, background: "transparent", color: C.muted, border: `1px solid ${C.border}`, borderRadius: R.bouton, fontWeight: 600, fontSize: 12, cursor: "pointer" }}>
                  Passer
                </button>
                <button onClick={() => setFileRelance(null)}
                  style={{ flex: 1, minHeight: 44, background: "transparent", color: C.muted, border: `1px solid ${C.border}`, borderRadius: R.bouton, fontWeight: 600, fontSize: 12, cursor: "pointer" }}>
                  Arrêter
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <div style={{ background: C.surface, borderRadius: 8, border: `1px solid ${C.yellow}55`, padding: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <div style={{ color: C.yellow, fontWeight: "bold", fontSize: 13 }}><Icone nom="credits" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />{t("carnet_credits").toUpperCase()}</div>
          <span style={{ background: C.yellow + "22", color: C.yellow, border: `1px solid ${C.yellow}55`, borderRadius: 12, padding: "2px 8px", fontSize: 11, fontWeight: "bold" }}>
            {groupesClients.length} client(s) · {fmt(kpi.dettes)}
          </span>
        </div>

        {credits.length === 0 ? (
          <EtatVide compact icone="credits" titre={t("aucune_dette")}
            detail="Les crédits apparaissent ici dès qu'une vente est enregistrée en crédit." />
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {groupesClients.map(gc => (
              <div key={gc.cle} style={{ background: C.surface2, padding: 14, borderRadius: R.carte, border: `1px solid ${C.border}` }}>
                {/* EN-TÊTE DU CONTACT : le visage, le nom, et ce qu'il doit EN
                    TOUT. C'est la question qu'on se pose devant ce carnet,
                    donc elle est en haut et en gros. */}
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <AvatarClient photo={photoDuClient(gc.nom)} nom={gc.nom} taille={44} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, color: C.text, fontSize: TAILLES.moyen,
                      overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{gc.nom}</div>
                    <div style={{ color: C.muted, fontSize: TAILLES.texte }}>
                      {gc.lignes.length} crédit{gc.lignes.length > 1 ? "s" : ""}
                    </div>
                    {/* Les autres noms enregistrés sous ce numéro, sinon la
                        fiche unique serait mystérieuse. */}
                    {gc.noms.length > 1 && (
                      <div style={{ color: C.muted, fontSize: 11, fontStyle: "italic",
                        overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        aussi : {gc.noms.filter(n => normNom(n) !== normNom(gc.nom)).join(", ")}
                      </div>
                    )}
                  </div>
                  <div style={{ color: C.red, fontWeight: 700, fontSize: TAILLES.gros, flexShrink: 0, whiteSpace: "nowrap" }}>
                    {fmt(gc.total)}
                  </div>
                </div>

                {/* SES CRÉDITS, un par un : c'est à ce niveau que l'argent
                    s'encaisse, pas au niveau du contact. */}
                {gc.lignes.map(c => (
              <div key={c.id} style={{ borderTop: `1px solid ${C.border}`, paddingTop: 10, marginTop: 10 }}>
                {/* L'ARTICLE, ET CE QUI RESTE SUR CE CRÉDIT-LÀ. */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10 }}>
                  <div style={{ fontSize: TAILLES.texte, color: C.muted, flex: 1, minWidth: 0,
                    overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.article}</div>
                  <div style={{ color: C.red, fontWeight: 700, fontSize: TAILLES.moyen, flexShrink: 0, whiteSpace: "nowrap" }}>
                    {fmt(c.reste_a_payer)}
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 8, marginTop: 6 }}>
                  {c.date && (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: TAILLES.texte, color: C.muted }}>
                      <Icone nom="heure" taille={12} />{c.date}
                    </span>
                  )}
                  {(c.reste_a_payer || 0) > 0 && ageEnJours(c) >= SEUIL_RETARD && (
                    <span style={{ background: C.red + "22", color: C.red, border: `1px solid ${C.red}55`,
                      borderRadius: R.pastille, padding: "2px 9px", fontSize: TAILLES.texte, fontWeight: 700 }}>
                      ⏰ {ageEnJours(c)}j de retard
                    </span>
                  )}
                </div>

                {/* AVANCEMENT : la barre et son chiffre sur la même ligne. */}
                <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "12px 0" }}>
                  <div style={{ flex: 1, background: C.border, borderRadius: R.pastille, height: 6 }}>
                    <div style={{ background: C.green, borderRadius: R.pastille, height: 6,
                      width: `${pourcentRembourse(c)}%`, transition: "width 0.3s" }} />
                  </div>
                  <span style={{ fontSize: TAILLES.texte, color: C.muted, flexShrink: 0, whiteSpace: "nowrap" }}>
                    {pourcentRembourse(c)}% payé
                  </span>
                </div>
                <div style={{ fontSize: TAILLES.texte, color: C.muted, marginBottom: 10 }}>
                  Total {fmt(c.total)} · déjà versé {fmt(c.avance)}
                </div>

                {/* ENCAISSER : le champ sur toute la largeur, le bouton en dessous.
                    Avant, le champ et trois boutons se partageaient une seule
                    rangée : sur un téléphone, « Encaisser » tombait à une lettre
                    par ligne. */}
                <input type="number" inputMode="numeric" placeholder={t("somme_recue")}
                  value={montantsRembours[c.id] || ""}
                  onChange={e => setMontantsRembours(prev => ({ ...prev, [c.id]: e.target.value }))}
                  style={{ width: "100%", minHeight: 44, padding: "10px 12px", background: C.surface,
                    border: `1px solid ${C.border}`, borderRadius: R.champ, color: C.text,
                    fontSize: TAILLES.moyen, boxSizing: "border-box", outline: "none" }} />
                {/* LE MODE SE CHOISIT AVANT D'ENCAISSER, pas après : un
                    choix proposé après coup ne serait jamais fait. */}
                <div style={{ marginTop: 10 }}>
                  <ChoixMode valeur={modeDe(c.id)} compact
                    titre="Reçu par"
                    onChange={(m) => setModesVers(prev => ({ ...prev, [c.id]: m }))} />
                </div>

                <button onClick={() => encaisserCredit(c.id)}
                  style={{ width: "100%", minHeight: 46, marginTop: 8, background: C.yellow, color: C.bg,
                    border: "none", borderRadius: R.bouton, fontWeight: 700, cursor: "pointer", fontSize: TAILLES.moyen }}>
                  <Icone nom="argent" taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />
                  {t("encaisser")}
                </button>

                {/* RELANCER : deux boutons lisibles, avec leur nom écrit. */}
                <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                  <button onClick={() => relancer(c)}
                    style={{ flex: 1, minHeight: 44, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6,
                      background: "#25D36618", color: "#25D366", border: "1px solid #25D36644", borderRadius: R.bouton,
                      fontWeight: 600, cursor: "pointer", fontSize: TAILLES.texte }}>
                    <Icone nom="whatsapp" taille={16} />WhatsApp
                  </button>
                  <button onClick={() => relancerSMS(c)}
                    style={{ flex: 1, minHeight: 44, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6,
                      background: "transparent", color: C.muted, border: `1px solid ${C.border}`, borderRadius: R.bouton,
                      fontWeight: 600, cursor: "pointer", fontSize: TAILLES.texte }}>
                    <Icone nom="sms" taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />
                    SMS
                  </button>
                </div>
              </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
