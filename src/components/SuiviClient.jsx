import React, { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { C, fmt, appeler, heure, todayISO, envoyerWhatsApp , styleCarte} from "../theme";
import { Icone } from "../icones";
import PhotoCamera from "./PhotoCamera";
import { supabase } from "../supabase";
import { relancerWhatsApp } from "../relance";
import { msgErreur } from "../erreurs";
import { estIndisponible, estLocal, lireLocal, ecrireLocal, supprimerLocal } from "../fallback";
import { esc } from "../securite";
import { ouvrirImpression, BLOQUEE } from "../impression";
import { echapperLike } from "../like";
import { compresserPhoto } from "../affiche";
import AvatarClient from "./AvatarClient";
import { chiffresTel, cleClient, nomsDe, estLui } from "../clients";

// Suivi Client : ergonomie type messagerie (liste de discussions + fil par client).
// Le fil mélange : transactions/reçus (historique), alerte "reste à payer" (crédits)
// et notes texte internes (table notes_client).
const norm = (s) => String(s || "").trim().toLowerCase();



// Même arithmétique que pour les articles : une vignette pèse un ordre de
// grandeur de moins qu'une photo, et c'est ce rapport-là qui rend une liste
// de cinquante clients transportable sur un réseau faible.
const VIGNETTE_PX = 200;
const VIGNETTE_Q = 0.62;


const jourLabel = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d)) return "";
  const auj = new Date(); auj.setHours(0, 0, 0, 0);
  const j = new Date(d); j.setHours(0, 0, 0, 0);
  const diff = Math.round((auj - j) / 86400000);
  if (diff === 0) return "Aujourd'hui";
  if (diff === 1) return "Hier";
  if (diff > 1 && diff < 7) return d.toLocaleDateString("fr-FR", { weekday: "long" });
  return d.toLocaleDateString("fr-FR");
};
const heureDe = (iso) => { try { return new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }); } catch { return ""; } };

export default function SuiviClient({ credits, historique, boutiqueId, boutique, boutiqueActive, estPatron = false, monNom, onImprimer, onNouvelleVente, onDevis, onStatut, onRefresh, onClientsChange, peutModifierClient = false }) {
  const [recherche, setRecherche] = useState("");
  const [clientSel, setClientSel] = useState(null);
  const [notes, setNotes] = useState([]);
  const [texte, setTexte] = useState("");
  const [paiementOuvert, setPaiementOuvert] = useState(false);
  const [montantPaiement, setMontantPaiement] = useState("");
  const [plafonds, setPlafonds] = useState({}); // client(lower) -> plafond
  const [editPlaf, setEditPlaf] = useState("");
  const [clientsManuels, setClientsManuels] = useState([]);
  const [archives, setArchives] = useState([]); // noms (lower) masqués de la liste
  const [ajoutOuvert, setAjoutOuvert] = useState(false);
  const [nvNom, setNvNom] = useState("");
  const [nvPhone, setNvPhone] = useState("");
  // Modification d'un client existant (nom + numéro)
  const [editOuvert, setEditOuvert] = useState(false);
  const [edNom, setEdNom] = useState("");
  const [edPhone, setEdPhone] = useState("");
  const [edPhoto, setEdPhoto] = useState("");      // image complète
  const [edPhotoMin, setEdPhotoMin] = useState(""); // vignette
  const refGal = useRef(null);
  // Appareil photo intégré : sur Android, passer par celui du téléphone
  // faisait tuer la PWA en arrière-plan. Voir PhotoCamera.jsx.
  const [cameraOuverte, setCameraOuverte] = useState(false);
  const [edEnCours, setEdEnCours] = useState(false);
  const finRef = useRef(null);

  /* RELIRE ICI *ET* PRÉVENIR L'APPLICATION.

     Cet écran tient sa propre liste de clients (colonnes différentes,
     repli hors-ligne). Jusqu'au 22 déc. 2026, il la relisait seul après
     chaque ajout : le client apparaissait ici et nulle part ailleurs.
     Le commerçant créait une fiche, allait vendre, et ne la retrouvait
     pas. `rechargerPartout` fait les deux d'un coup, pour qu'on ne
     puisse plus oublier l'un des deux côtés. */
  const chargerClients = useCallback(async () => {
    if (!boutiqueId) { setClientsManuels([]); return; }
    const cle = `clients_${boutiqueId}`;
    // On demande la vignette, jamais la photo pleine : cinquante clients
    // photographiés feraient sinon plusieurs mégaoctets à chaque ouverture.
    let { data, error } = await supabase.from("clients")
      .select("id, boutique_id, nom, phone, created_at, photo_min").eq("boutique_id", boutiqueId);
    if (error && estIndisponible(error)) {
      // Migration 62 pas encore appliquée : on se rabat sur l'ancien schéma.
      ({ data, error } = await supabase.from("clients").select("*").eq("boutique_id", boutiqueId));
    }
    if (error) {
      // Table absente ou réseau coupé : on retombe sur les clients gardés en local.
      if (estIndisponible(error)) { setClientsManuels(lireLocal(cle)); return; }
      setClientsManuels([]); return;
    }
    // Fusionne les clients restés en local (pas encore synchronisés) avec ceux de la base.
    const enBase = data || [];
    const locaux = lireLocal(cle).filter(l => !enBase.some(d => norm(d.nom) === norm(l.nom)));
    setClientsManuels([...enBase, ...locaux]);
  }, [boutiqueId]);

  const ajouterClient = async () => {
    const nom = nvNom.trim();
    if (!nom || !boutiqueId) { onStatut && onStatut("⚠️ Donne au moins un nom."); return; }
    if (clients.some(c => norm(c.nom) === norm(nom))) {
      onStatut && onStatut(`ℹ️ Le client « ${nom} » existe déjà.`);
      setNvNom(""); setNvPhone(""); setAjoutOuvert(false);
      return;
    }
    const phone = nvPhone.trim() || null;
    const { error } = await supabase.from("clients").insert({ boutique_id: boutiqueId, nom, phone });
    if (error && !estIndisponible(error)) { onStatut && onStatut(msgErreur(error)); return; }
    if (error) {
      // Indisponible (table pas encore créée ou hors-ligne) : on garde le client en local.
      // Il reste utilisable tout de suite et se synchronisera quand la base sera prête.
      const cle = `clients_${boutiqueId}`;
      const locaux = lireLocal(cle);
      if (!locaux.some(l => norm(l.nom) === norm(nom))) {
        locaux.push({ id: `local-${Date.now()}`, boutique_id: boutiqueId, nom, phone, _local: true });
        ecrireLocal(cle, locaux);
      }
    }
    setNvNom(""); setNvPhone(""); setAjoutOuvert(false);
    rechargerPartout();
    onStatut && onStatut(`✅ Client « ${nom} » ajouté.`);
  };

  const rechargerPartout = useCallback(async () => {
    await chargerClients();
    onClientsChange && onClientsChange();
  }, [chargerClients, onClientsChange]);

  // Capture de la photo du client. On produit les deux tailles d'un coup :
  // l'image de la fiche et la vignette des listes. Les refaire plus tard
  // coûterait un second décodage sur un téléphone déjà lent.
  /* Un seul traitement pour les deux chemins : un `File` venu de la
     galerie, ou un `Blob` sorti de l'appareil photo intégré. */
  const traiterPhoto = async (f) => {
    if (!f) return;
    try {
      const [pleine, mini] = await Promise.all([
        compresserPhoto(f),
        compresserPhoto(f, VIGNETTE_PX, VIGNETTE_Q),
      ]);
      setEdPhoto(pleine); setEdPhotoMin(mini);
    } catch {
      onStatut && onStatut("⚠️ Photo illisible. Réessaie, ou prends-la depuis la galerie.");
    }
  };

  const capturerPhoto = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = ""; // permet de reprendre la même photo après un retrait
    await traiterPhoto(f);
  };

  // Ouvre le panneau de modification et va chercher la photo pleine, qui
  // n'est pas dans la liste. Un échec ici ne doit rien bloquer : on peut
  // toujours corriger le nom et le numéro sans image.
  const ouvrirEdition = (c) => {
    if (!peutModifierClient) { onStatut && onStatut("⚠️ Tu n'as pas le droit de modifier un client."); return; }
    setEdNom(c.nom); setEdPhone(c.phone || "");
    setEdPhoto(""); setEdPhotoMin(c.photo_min || "");
    setEditOuvert(o => !o);
    const enr = clientsManuels.find(m => norm(m.nom) === norm(c.nom));
    if (!enr || estLocal(enr.id)) return;
    supabase.from("clients").select("photo").eq("id", enr.id).single()
      .then(({ data, error }) => {
        if (error || !data || !data.photo) return;
        setEdPhoto(p => p || data.photo);
      })
      .catch(() => {});
  };

  // Modifier le nom et/ou le numéro d'un client.
  // Le nom sert d'identifiant partout dans l'app, et le numéro est recopié dans chaque
  // fiche de crédit : c'est de là que part la relance WhatsApp. Si on ne corrige que la
  // fiche client, la relance continue d'appeler l'ancien numéro. On reprend donc tout.
  const modifierClient = async () => {
    if (!clientSel || !boutiqueId) return;
    const ancien = clientSel.nom;
    const nom = edNom.trim();
    const phone = edPhone.trim() || null;
    if (!nom) { onStatut && onStatut("⚠️ Le nom ne peut pas être vide."); return; }
    if (norm(nom) !== norm(ancien) && clients.some(x => norm(x.nom) === norm(nom))) {
      onStatut && onStatut(`⚠️ Un client « ${nom} » existe déjà.`); return;
    }
    const photoChangee = (edPhotoMin || "") !== (clientSel.photo_min || "") || !!edPhoto;
    if (nom === ancien && (clientSel.phone || "") === (phone || "") && !photoChangee) { setEditOuvert(false); return; }

    setEdEnCours(true);
    const rates = [];
    const essayer = async (quoi, fn) => {
      const { error } = await fn();
      // Table absente ou réseau coupé : on n'en fait pas une erreur bloquante.
      if (error && !estIndisponible(error)) rates.push(quoi);
    };

    // 1. La fiche client elle-même
    // La photo part avec le reste — mais jamais au prix du reste.
    //
    // `essayer` avale les erreurs « colonne absente ». Si on envoyait la
    // photo dans le même paquet que le nom et le numéro, une base sans la
    // migration 62 ferait échouer tout le paquet en silence : le patron
    // corrigerait un numéro, l'application dirait « enregistré », et rien
    // ne serait enregistré. On tente donc avec la photo, et on recommence
    // sans elle si la base ne la connaît pas encore.
    const champsPhoto = { photo: edPhoto || null, photo_min: edPhotoMin || null };
    const avecPhoto = async (fn, sansPhoto) => {
      const { error } = await fn();
      if (!error) return;
      if (!estIndisponible(error)) { rates.push("fiche client"); return; }
      await essayer("fiche client", sansPhoto);
    };

    const enr = clientsManuels.find(m => norm(m.nom) === norm(ancien));
    if (enr && !estLocal(enr.id)) {
      await avecPhoto(
        () => supabase.from("clients").update({ nom, phone, ...champsPhoto }).eq("id", enr.id),
        () => supabase.from("clients").update({ nom, phone }).eq("id", enr.id));
    } else if (enr) {
      const cle = `clients_${boutiqueId}`;
      ecrireLocal(cle, lireLocal(cle).map(x => (x.id === enr.id ? { ...x, nom, phone, photo_min: edPhotoMin || "" } : x)));
    } else {
      // Client connu seulement par son historique : on lui crée une fiche.
      await avecPhoto(
        () => supabase.from("clients").insert({ boutique_id: boutiqueId, nom, phone, ...champsPhoto }),
        () => supabase.from("clients").insert({ boutique_id: boutiqueId, nom, phone }));
    }

    // 2. Les crédits — la source du numéro utilisé par la relance.
    await essayer("crédits", () => supabase.from("credits")
      .update({ client: nom, client_phone: phone })
      .eq("boutique_id", boutiqueId).ilike("client", echapperLike(ancien)));

    // 3. Factures, reçus et devis déjà émis
    await essayer("documents", () => supabase.from("documents")
      .update({ client: nom, client_phone: phone })
      .eq("boutique_id", boutiqueId).ilike("client", echapperLike(ancien)));

    // 4. Notes internes (rattachées au nom)
    if (norm(nom) !== norm(ancien)) {
      await essayer("notes", () => supabase.from("notes_client")
        .update({ client: nom })
        .eq("boutique_id", boutiqueId).ilike("client", echapperLike(ancien)));
    }

    // 5. L'historique garde le client dans un champ JSON : on reprend ligne par ligne.
    // On part de l'historique déjà chargé, donc déjà limité à cette boutique.
    const concernees = (historique || []).filter(h => norm(h.details_facture?.client) === norm(ancien));
    for (const h of concernees) {
      const d = h.details_facture || {};
      const { error } = await supabase.from("historique")
        .update({ details_facture: { ...d, client: nom, clientPhone: phone || null } })
        .eq("id", h.id);
      if (error && !estIndisponible(error)) { rates.push("historique"); break; }
    }

    // Retire aussi toute trace locale de l'ancien nom.
    const cle = `clients_${boutiqueId}`;
    ecrireLocal(cle, lireLocal(cle).map(x => (norm(x.nom) === norm(ancien) ? { ...x, nom, phone } : x)));

    setEdEnCours(false);
    setEditOuvert(false);
    setClientSel(c => (c ? { ...c, nom, phone, photo_min: edPhotoMin || "" } : c));
    await rechargerPartout();
    onRefresh && onRefresh();
    if (rates.length) onStatut && onStatut(`⚠️ Modifié, sauf : ${[...new Set(rates)].join(", ")}.`);
    else onStatut && onStatut(`✅ Client mis à jour.`);
  };

  // Supprimer (client manuel sans historique) ou masquer (client avec ventes/crédits).
  const supprimerClient = async (c) => {
    /* LE GARDE EST ICI AUSSI, pas seulement sur le bouton. Masquer un
       bouton ne protège de rien : la fonction reste appelable. */
    if (!peutModifierClient) { onStatut && onStatut("⚠️ Tu n'as pas le droit de supprimer un client."); return; }
    const aHistorique = (c.totalAchats || 0) > 0 || (c.dette || 0) > 0;
    if (aHistorique) {
      if (!confirm(`Masquer « ${c.nom} » de la liste ?\nSon historique de ventes et de crédits sera conservé.`)) return;
      const cle = `clients_archives_${boutiqueId}`;
      const arch = lireLocal(cle);
      if (!arch.includes(norm(c.nom))) { arch.push(norm(c.nom)); ecrireLocal(cle, arch); }
      setArchives(arch.slice());
      onStatut && onStatut(`👁️ « ${c.nom} » masqué de la liste.`);
    } else {
      if (!confirm(`Supprimer définitivement le client « ${c.nom} » ?`)) return;
      const enr = clientsManuels.find(m => norm(m.nom) === norm(c.nom));
      if (enr && !estLocal(enr.id)) {
        const { error } = await supabase.from("clients").delete().eq("id", enr.id);
        if (error && !estIndisponible(error)) { onStatut && onStatut(msgErreur(error)); return; }
      }
      // Retire aussi toute trace locale du même nom.
      const cle = `clients_${boutiqueId}`;
      if (enr) supprimerLocal(cle, enr.id);
      ecrireLocal(cle, lireLocal(cle).filter(x => norm(x.nom) !== norm(c.nom)));
      onStatut && onStatut(`🗑️ Client « ${c.nom} » supprimé.`);
    }
    setClientSel(null);
    rechargerPartout();
  };

  // Config fidélité (portée par la boutique). Le patron l'active/règle.
  const fid = {
    active: !!boutiqueActive?.fidelite_active,
    seuil: parseInt(boutiqueActive?.fidelite_seuil) || 1000,
    palier: parseInt(boutiqueActive?.fidelite_palier) || 10,
    valeur: parseInt(boutiqueActive?.fidelite_valeur) || 1000,
  };
  const [cfgFid, setCfgFid] = useState(fid);
  const [cfgOuvert, setCfgOuvert] = useState(false);
  const [rachats, setRachats] = useState({}); // client(lower) -> points déjà rachetés

  const chargerRachats = useCallback(async () => {
    if (!boutiqueId) { setRachats({}); return; }
    const { data } = await supabase.from("fidelite_rachats").select("client, points").eq("boutique_id", boutiqueId);
    const map = {}; (data || []).forEach(r => { const k = (r.client || "").toLowerCase(); map[k] = (map[k] || 0) + (r.points || 0); });
    setRachats(map);
  }, [boutiqueId]);
  useEffect(() => { chargerRachats(); }, [chargerRachats]);

  // Points effectifs = gagnés (total/seuil) − déjà rachetés
  const pointsDe = (totalAchats, nom) => {
    if (fid.seuil <= 0) return 0;
    const gagnes = Math.floor((totalAchats || 0) / fid.seuil);
    return Math.max(0, gagnes - (rachats[(nom || "").toLowerCase()] || 0));
  };

  // Utiliser une récompense : consomme `palier` points et le note dans le fil
  const utiliserRecompense = async (c) => {
    if (!boutiqueId) return;
    /* Une récompense consomme des points. Si l'écriture échoue sans rien
       dire, le patron accorde la remise en boutique et les points restent :
       le client peut réclamer la même récompense une deuxième fois. */
    const { error: errRachat } = await supabase.from("fidelite_rachats").insert({ boutique_id: boutiqueId, client: c.nom, points: fid.palier, valeur: fid.valeur, auteur: monNom });
    if (errRachat) {
      onStatut && onStatut(`❌ La récompense de ${c.nom} n'a PAS été enregistrée (${errRachat.message}). Ses points n'ont pas été consommés : ne lui accorde pas la remise.`);
      return;
    }
    await supabase.from("notes_client").insert({ boutique_id: boutiqueId, client: c.nom, auteur: monNom, texte: `🎁 Récompense fidélité utilisée : -${fid.palier} pts (valeur ${fmt(fid.valeur)})` });
    onStatut && onStatut(`🎁 Récompense de ${fmt(fid.valeur)} appliquée pour ${c.nom}.`);
    chargerRachats();
    chargerNotes();
  };

  const enregistrerFidelite = async () => {
    if (!boutiqueId) return;
    const { error: errFid } = await supabase.from("boutiques").update({
      fidelite_active: cfgFid.active, fidelite_seuil: parseInt(cfgFid.seuil) || 1000,
      fidelite_palier: parseInt(cfgFid.palier) || 10, fidelite_valeur: parseInt(cfgFid.valeur) || 1000,
    }).eq("id", boutiqueId);
    if (errFid) { onStatut && onStatut(`❌ Les réglages de fidélité n'ont pas été enregistrés (${errFid.message}).`); return; }
    setCfgOuvert(false);
    onRefresh && onRefresh();
  };

  // Plafonds de crédit
  const chargerPlafonds = useCallback(async () => {
    if (!boutiqueId) { setPlafonds({}); return; }
    const { data, error } = await supabase.from("plafonds").select("*").eq("boutique_id", boutiqueId);
    /* UNE PANNE N'EST PAS UNE ABSENCE. L'erreur était ignorée : réseau
       coupé, `data` vide, et l'écran affichait « aucun plafond » pour
       tous les clients. Le commerçant pouvait croire qu'il n'en avait
       jamais posé, et en reposer un plus haut. On garde les plafonds
       déjà connus et on dit que la lecture a raté. */
    if (error) { onStatut?.("⚠️ Plafonds illisibles (réseau ?). Ceux affichés peuvent être incomplets."); return; }
    const map = {}; (data || []).forEach(p => { map[p.client.toLowerCase()] = p.plafond; });
    setPlafonds(map);
  }, [boutiqueId]);
  useEffect(() => { chargerPlafonds(); }, [chargerPlafonds]);
  useEffect(() => { chargerClients(); }, [chargerClients]);
  useEffect(() => { setArchives(boutiqueId ? lireLocal(`clients_archives_${boutiqueId}`) : []); }, [boutiqueId]);

  const definirPlafond = async (nomClient) => {
    if (!boutiqueId) return;
    // Une limite de crédit qui ne s'enregistre pas, c'est un client qu'on
    // croit bridé et qui ne l'est pas.
    const { error } = await supabase.from("plafonds").upsert({ boutique_id: boutiqueId, client: nomClient, plafond: parseInt(editPlaf) || 0 }, { onConflict: "boutique_id,client" });
    if (error) { onStatut && onStatut(`❌ La limite de crédit de ${nomClient} n'a pas été enregistrée (${error.message}).`); return; }
    setEditPlaf("");
    chargerPlafonds();
  };

  // Agrège les clients depuis crédits + historique (ventes nominatives)
  const clients = useMemo(() => {
    const map = new Map();
    /* On range par NUMÉRO quand il y en a un, par nom sinon.
       Regrouper par le nom seul avait deux défauts symétriques, et le second
       était déjà là avant qu'on touche à quoi que ce soit :
       - « Ahmad » et « Flaba » au même numéro faisaient deux contacts ;
       - deux « Amadou » à des numéros DIFFÉRENTS n'en faisaient qu'un, et
         leurs dettes se mélangeaient. C'est le plus grave des deux. */
    const getC = (nom, phone) => {
      const k = cleClient(nom, phone);
      if (!map.has(k)) map.set(k, { nom: String(nom || "").trim(), phone: phone || "", noms: [], dette: 0, totalAchats: 0, dernierTs: 0, apercu: "" });
      const c = map.get(k);
      if (phone && !c.phone) c.phone = phone;
      /* On collecte ICI chaque orthographe rencontrée. C'est le seul endroit
         où elles passent : une fois rangées sous le même numéro, « Ahmad »
         et « Flaba » tombent dans la même fiche et la seconde serait perdue
         sans retour — or c'est par ces noms-là que le fil, les notes et les
         crédits retrouvent les transactions d'avant. */
      const n = String(nom || "").trim();
      if (n && !c.noms.some(x => norm(x) === norm(n))) c.noms.push(n);
      return c;
    };
    credits.forEach(cr => {
      if (!cr.client) return;
      const c = getC(cr.client, cr.client_phone);
      c.dette += cr.reste_a_payer || 0;
      const ts = new Date(cr.created_at || cr.date || 0).getTime();
      if (ts > c.dernierTs) { c.dernierTs = ts; c.apercu = `📒 Crédit : ${cr.article || ""}`; if (cr.client) c.nom = String(cr.client).trim(); }
    });
    historique.forEach(h => {
      const nom = h.details_facture?.client;
      if (!nom || nom === "Client Comptoir") return;
      const c = getC(nom, h.details_facture?.clientPhone);
      c.totalAchats += h.montant || 0;
      const ts = new Date(h.created_at || `${h.date_iso}T${h.heure || "00:00"}`).getTime();
      if (ts > c.dernierTs) { c.dernierTs = ts; c.apercu = h.texte || ""; c.nom = String(nom).trim(); }
    });
    // Clients ajoutés manuellement (apparaissent même sans achat)
    clientsManuels.forEach(cl => {
      if (!cl.nom) return;
      const c = getC(cl.nom, cl.phone);
      if (cl.photo_min && !c.photo_min) c.photo_min = cl.photo_min;
      if (!c.apercu) c.apercu = "Nouveau client";
    });
    /* FUSION DES FICHES D'UNE MÊME PERSONNE — LE NUMÉRO FAIT FOI.

       Décision du patron, prise sur le terrain contre la prudence
       théorique : « Ahmad » et « Flaba » au même numéro étaient le même
       client, et rien dans les deux noms ne permettait de le deviner. Il
       note le surnom, le prénom, parfois le quartier, mais il compose
       toujours le même numéro.

       Contrepartie assumée : un téléphone partagé (un mari et sa femme)
       réunira deux personnes et additionnera leurs dettes. La fiche affiche
       pour cette raison les autres orthographes sous le nom.

       Chaque fiche fusionnée GARDE toutes ses orthographes dans `noms` : le
       fil, les notes et les crédits sont retrouvés par le nom tel qu'il a
       été écrit à l'époque. Sans ça, fusionner ferait disparaître de
       l'écran les achats enregistrés sous l'ancienne orthographe — ce qui
       serait pire que le doublon qu'on corrige. */
    /* Une même personne peut tout de même arriver en deux morceaux : notée
       avec son numéro sur un crédit, sans numéro sur une vente. On rattache
       donc les fiches SANS numéro à celle qui en a un et qui porte le même
       nom. Deux fiches sans numéro, elles, ne se rejoignent jamais : elles
       n'ont aucun repère commun. */
    const fiches = [...map.values()].map(c => ({ ...c, noms: c.noms.length ? [...c.noms] : [c.nom] }));
    const avecTel = fiches.filter(f => chiffresTel(f.phone));
    const fusionnees = [];
    for (const f of fiches) {
      const tel = chiffresTel(f.phone);
      const jumeau = tel
        ? fusionnees.find(g => chiffresTel(g.phone) === tel)
        : avecTel.find(g => norm(g.nom) === norm(f.nom)) && fusionnees.find(g => norm(g.nom) === norm(f.nom) && chiffresTel(g.phone));
      if (!jumeau) { fusionnees.push(f); continue; }
      jumeau.dette += f.dette;
      jumeau.totalAchats += f.totalAchats;
      if (!jumeau.photo_min && f.photo_min) jumeau.photo_min = f.photo_min;
      // L'orthographe retenue est la plus récente : celle que le patron
      // écrit aujourd'hui, donc celle qu'il reconnaîtra.
      if (f.dernierTs > jumeau.dernierTs) {
        jumeau.dernierTs = f.dernierTs; jumeau.apercu = f.apercu; jumeau.nom = f.nom;
      }
      f.noms.forEach(n => { if (!jumeau.noms.some(x => norm(x) === norm(n))) jumeau.noms.push(n); });
    }
    return fusionnees.sort((a, b) => b.dernierTs - a.dernierTs);
  }, [credits, historique, clientsManuels]);


  // La recherche porte sur toutes les orthographes : taper « Ahmad » doit
  // retrouver le contact même s'il s'affiche « Flaba ».
  const filtres = clients.filter(c => !archives.includes(norm(c.nom)) &&
    (!recherche || nomsDe(c).some(n => norm(n).includes(norm(recherche)))));

  // Clients endormis : pas d'achat depuis 60 jours (et joignables) → à relancer
  const SEUIL_INACTIF_JOURS = 60;
  const inactifs = clients.filter(c =>
    !archives.includes(norm(c.nom)) && c.phone && c.dernierTs > 0 &&
    (Date.now() - c.dernierTs) > SEUIL_INACTIF_JOURS * 86400000
  );
  const [relanceOuvert, setRelanceOuvert] = useState(false);
  const [relances, setRelances] = useState({}); // nom -> true (envoyé)

  const relancerInactif = (c) => {
    const prenom = (c.nom || "").split(" ")[0];
    envoyerWhatsApp(c.phone, `Bonjour ${prenom} ! 😊 Ça fait un moment qu'on ne t'a pas vu chez ${boutique?.nom || "nous"}. De nouveaux articles sont arrivés, passe nous voir quand tu veux !`);
    setRelances(prev => ({ ...prev, [c.nom]: true }));
  };

  // Notes du client sélectionné
  const chargerNotes = useCallback(async () => {
    if (!clientSel || !boutiqueId) { setNotes([]); return; }
    const { data } = await supabase.from("notes_client").select("*")
      .eq("boutique_id", boutiqueId).in("client", nomsDe(clientSel)).order("created_at");
    setNotes(data || []);
  }, [clientSel, boutiqueId]);
  useEffect(() => { chargerNotes(); }, [chargerNotes]);

  // Construit le fil chronologique (transactions + notes)
  const fil = useMemo(() => {
    if (!clientSel) return [];
    const items = [];
    historique.forEach(h => {
      if (!estLui(clientSel, h.details_facture?.client)) return;
      const ts = new Date(h.created_at || `${h.date_iso}T${h.heure || "00:00"}`).getTime();
      const estVersement = ["Remboursement Partiel", "Solde de Compte"].includes(h.details_facture?.type) || (h.texte || "").includes("Versement");
      items.push({ ts, kind: estVersement ? "paiement" : (h.type === "retour" ? "retour" : "achat"), h });
    });
    notes.forEach(n => items.push({ ts: new Date(n.created_at).getTime(), kind: "note", n }));
    return items.sort((a, b) => a.ts - b.ts);
  }, [clientSel, historique, notes]);

  useEffect(() => { finRef.current?.scrollIntoView({ behavior: "smooth" }); }, [fil]);

  const envoyer = async (e) => {
    e.preventDefault();
    const tx = texte.trim();
    if (!tx || !clientSel || !boutiqueId) return;
    setTexte("");
    const { error } = await supabase.from("notes_client").insert({ boutique_id: boutiqueId, client: clientSel.nom, auteur: monNom, texte: tx });
    if (error) { onStatut && onStatut(msgErreur(error)); setTexte(tx); return; }
    chargerNotes();
  };

  // Encaisse un paiement : l'applique aux crédits du client (plus anciens d'abord)
  /* MÊME VERROU QUE LE CARNET DES CRÉDITS.

     Ici c'est pire : l'encaissement répartit le paiement sur PLUSIEURS
     fiches de crédit, les plus anciennes d'abord. Un double appui écrit donc
     deux séries de versements au journal — la recette du jour compte le
     paiement deux fois — pendant que les dettes ne baissent que d'une série. */
  const encaissementEnCours = useRef(false);

  const encaisser = async () => {
    if (encaissementEnCours.current) return;
    const montant = parseInt(montantPaiement) || 0;
    if (montant <= 0 || !clientSel || !boutiqueId) { onStatut && onStatut("⚠️ Entre un montant valide."); return; }
    if ((clientSel.dette || 0) <= 0) { onStatut && onStatut("ℹ️ Ce client n'a pas de dette à encaisser."); return; }
    if (montant > (clientSel.dette || 0)) { onStatut && onStatut(`⚠️ Dépasse la dette (${fmt(clientSel.dette)}).`); return; }

    // Le verrou se pose APRÈS les contrôles de montant : un montant refusé
    // ne doit pas bloquer la saisie suivante.
    encaissementEnCours.current = true;
    try {
      const fiches = credits
        .filter(c => estLui(clientSel, c.client) && (c.reste_a_payer || 0) > 0)
        .sort((a, b) => new Date(a.created_at || a.date || 0) - new Date(b.created_at || b.date || 0));

      /* Un client solde plusieurs fiches de crédit d'un coup. Aucune de ces
         écritures n'était vérifiée : si l'une échouait, l'app affichait quand
         même « encaissé ». Deux dégâts possibles, opposés et aussi graves :
         l'argent compté sans que la dette bouge (on relance un client qui a
         payé), ou la dette effacée sans trace du paiement (l'argent disparaît
         des comptes). On s'arrête à la première casse et on dit exactement où
         on en est, fiche par fiche. */
      let reste = montant;
      let encaisse = 0;
      for (const f of fiches) {
        if (reste <= 0) break;
        const aPayer = Math.min(reste, f.reste_a_payer);
        const nouveau = f.reste_a_payer - aPayer;

        const { error: errHisto } = await supabase.from("historique").insert({
          boutique_id: boutiqueId, heure: heure(), date_iso: todayISO(),
          texte: `💰 Versement de ${f.client} (${f.article})`, type: "vente", montant: aPayer, benefice_etabli: 0,
          details_facture: { client: f.client, article: `Acompte : ${f.article}`, total: aPayer, reste: nouveau, type: nouveau === 0 ? "Solde de Compte" : "Remboursement Partiel" }
        });
        if (errHisto) {
          onStatut && onStatut(encaisse > 0
            ? `⚠️ ${fmt(encaisse)} ont été encaissés, puis ça a coupé (${errHisto.message}). Les ${fmt(montant - encaisse)} restants ne sont PAS enregistrés : reprends avec ce montant.`
            : `❌ Le paiement n'a pas été enregistré (${errHisto.message}). Rien n'a changé, recommence.`);
          onRefresh && onRefresh();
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
          .update({ avance: (f.avance || 0) + aPayer, reste_a_payer: nouveau })
          .eq("id", f.id);
        if (errCredit) {
          // L'argent est compté mais la dette n'a pas bougé : sans ce message,
          // le patron relancerait par WhatsApp un client qui a déjà payé.
          onStatut && onStatut(`⚠️ Les ${fmt(aPayer)} de ${f.client} sont bien comptés, MAIS sa dette n'a pas pu être mise à jour (${errCredit.message}). Vérifie sa fiche avant de le relancer.`);
          onRefresh && onRefresh();
          return;
        }

        encaisse += aPayer;
        reste -= aPayer;
      }

      // La note est un commentaire : son échec ne remet pas l'argent en cause.
      const { error: errNote } = await supabase.from("notes_client").insert({ boutique_id: boutiqueId, client: clientSel.nom, auteur: monNom, texte: `💰 Paiement reçu : ${fmt(montant)}` });

      setMontantPaiement(""); setPaiementOuvert(false);
      onStatut && onStatut(errNote
        ? `✅ Paiement de ${fmt(encaisse)} encaissé. (La note n'a pas pu être ajoutée à sa fiche.)`
        : `✅ Paiement de ${fmt(encaisse)} encaissé.`);
      onRefresh && onRefresh();
      chargerNotes();
    } finally {
      encaissementEnCours.current = false;
    }
  };

  // PDF état de compte du client (achats, versements, solde)
  const etatDeCompte = () => {
    const lignes = fil.filter(i => i.kind !== "note").map(i => {
      const h = i.h;
      const signe = i.kind === "paiement" ? "+ payé" : i.kind === "retour" ? "retour" : "achat";
      return `<tr><td>${esc(h.date_iso || "")}</td><td>${esc(h.texte || "")}</td><td style="text-align:right">${signe}</td><td style="text-align:right">${fmt(h.montant || 0)}</td></tr>`;
    }).join("");
    const titre = `État de compte — ${esc(clientSel.nom)}`;
    const r = ouvrirImpression({
      titre,
      taille: "width=720,height=900",
      styles: `
      body{font-family:Arial,sans-serif;padding:30px;color:#222;max-width:700px;margin:auto}
      h1{font-size:20px;margin:0} .sub{color:#666;font-size:13px;margin-bottom:18px}
      table{width:100%;border-collapse:collapse;font-size:13px;margin-top:10px}
      th,td{padding:7px 8px;border-bottom:1px solid #eee;text-align:left}
      th{background:#f5f5f5;font-size:11px;text-transform:uppercase}
      .solde{margin-top:18px;font-size:18px;font-weight:bold;text-align:right;color:${clientSel.dette > 0 ? "#c00" : "#0a0"}}
    `,
      corps: `
      <h1>${esc(boutique?.nom || "Boutique")}</h1>
      <div class="sub">État de compte — ${esc(clientSel.nom)}${clientSel.phone ? " · " + esc(clientSel.phone) : ""} · ${new Date().toLocaleDateString("fr-FR")}</div>
      <table><tr><th>Date</th><th>Opération</th><th style="text-align:right">Type</th><th style="text-align:right">Montant</th></tr>${lignes || '<tr><td colspan="4">Aucune opération</td></tr>'}</table>
      <div class="solde">RESTE À PAYER : ${fmt(clientSel.dette)}</div>
    `,
    });
    if (r === BLOQUEE && onStatut) onStatut("⚠️ Le navigateur a bloqué la fenêtre. Autorise les fenêtres pour imprimer l'état de compte.");
  };

  // ---------- VUE LISTE ----------
  if (!clientSel) {
    return (
      <div style={{ padding: "0 12px 12px" }}>
        {/* CONFIG FIDÉLITÉ (patron) */}
        {estPatron && boutiqueId && (
          <div style={{ background: C.surface, borderRadius: 8, border: `1px solid ${fid.active ? C.green + "55" : C.border}`, padding: 12, marginBottom: 10 }}>
            <div onClick={() => setCfgOuvert(o => !o)} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", cursor: "pointer" }}>
              <span style={{ color: C.text, fontSize: 13, fontWeight: "bold" }}><Icone nom="cadeau" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />Programme de fidélité</span>
              <span style={{ fontSize: 11, fontWeight: "bold", color: fid.active ? C.green : C.muted }}>{fid.active ? `Actif · 1 pt / ${fmt(fid.seuil)}` : "Désactivé"} {cfgOuvert ? "▲" : "▼"}</span>
            </div>
            {cfgOuvert && (
              <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 8 }}>
                <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: C.text }}>
                  <input type="checkbox" checked={cfgFid.active} onChange={e => setCfgFid(c => ({ ...c, active: e.target.checked }))} /> Activer la fidélité
                </label>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12, color: C.muted }}><span>1 point tous les</span><input type="number" value={cfgFid.seuil} onChange={e => setCfgFid(c => ({ ...c, seuil: e.target.value }))} style={miniInp} /><span>F</span></div>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12, color: C.muted }}><span>Récompense dès</span><input type="number" value={cfgFid.palier} onChange={e => setCfgFid(c => ({ ...c, palier: e.target.value }))} style={miniInp} /><span>pts</span></div>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12, color: C.muted }}><span>Valeur récompense</span><input type="number" value={cfgFid.valeur} onChange={e => setCfgFid(c => ({ ...c, valeur: e.target.value }))} style={miniInp} /><span>F</span></div>
                <button onClick={enregistrerFidelite} style={{ padding: 9, background: C.green, color: C.bg, border: "none", borderRadius: 8, fontWeight: "bold", fontSize: 13, cursor: "pointer" }}>Enregistrer</button>
              </div>
            )}
          </div>
        )}
        <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
          <input type="text" placeholder="Rechercher un client..." value={recherche} onChange={e => setRecherche(e.target.value)}
            style={{ flex: 1, padding: "11px 14px", background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, color: C.text, fontSize: 13, boxSizing: "border-box" }} />
          <button onClick={() => setAjoutOuvert(o => !o)} title="Nouveau client"
            style={{ flexShrink: 0, padding: "0 14px", background: C.green, color: C.bg, border: "none", borderRadius: 10, fontSize: 18, fontWeight: "bold", cursor: "pointer" }}>＋</button>
        </div>

        {/* CLIENTS ENDORMIS : à faire revenir */}
        {inactifs.length > 0 && (
          <div style={{ background: C.surface, borderRadius: 10, border: `1px solid ${C.yellow}55`, padding: 12, marginBottom: 10 }}>
            <div onClick={() => setRelanceOuvert(o => !o)} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", cursor: "pointer" }}>
              <span style={{ color: C.yellow, fontSize: 12, fontWeight: "bold" }}><Icone nom="dormant" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />{inactifs.length} client(s) sans achat depuis {SEUIL_INACTIF_JOURS} j</span>
              <span style={{ color: C.muted, fontSize: 11, fontWeight: "bold" }}>{relanceOuvert ? "▲" : "Faire revenir ▼"}</span>
            </div>
            {relanceOuvert && inactifs.map(c => (
              <div key={c.nom} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "6px 0", borderTop: `1px solid ${C.border}`, marginTop: 6 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ color: C.text, fontSize: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{c.nom}</div>
                  <div style={{ color: C.muted, fontSize: 11 }}>Dernier achat : {jourLabel(new Date(c.dernierTs).toISOString())}</div>
                </div>
                {relances[c.nom]
                  ? <span style={{ color: C.green, fontSize: 12, fontWeight: "bold", flexShrink: 0 }}><Icone nom="valide" taille={13} style={{ verticalAlign: -2, marginRight: 4 }} />Relancé</span>
                  : <button onClick={() => relancerInactif(c)}
                      style={{ flexShrink: 0, background: "#25D36622", color: "#25D366", border: "1px solid #25D36644", borderRadius: 8, padding: "6px 12px", fontSize: 12, fontWeight: "bold", cursor: "pointer" }}>
                      <Icone nom="whatsapp" taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />
                      Relancer
                    </button>}
              </div>
            ))}
          </div>
        )}

        {/* FORMULAIRE NOUVEAU CLIENT */}
        {ajoutOuvert && (
          <div style={{ background: C.surface, borderRadius: 10, border: `1px solid ${C.green}55`, padding: 12, marginBottom: 10 }}>
            <div style={{ fontSize: 12, color: C.text, fontWeight: "bold", marginBottom: 8 }}><Icone nom="ajouter" taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />Nouveau client</div>
            <input value={nvNom} onChange={e => setNvNom(e.target.value)} placeholder="Nom du client"
              style={{ width: "100%", boxSizing: "border-box", padding: "9px 12px", marginBottom: 8, background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 8, color: C.text, fontSize: 13 }} />
            <input type="tel" value={nvPhone} onChange={e => setNvPhone(e.target.value)} placeholder="Téléphone (facultatif)"
              style={{ width: "100%", boxSizing: "border-box", padding: "9px 12px", marginBottom: 8, background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 8, color: C.text, fontSize: 13 }} />
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={() => { setAjoutOuvert(false); setNvNom(""); setNvPhone(""); }}
                style={{ padding: "9px 14px", background: C.surface2, color: C.muted, border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 13, cursor: "pointer" }}>Annuler</button>
              <button onClick={ajouterClient}
                style={{ flex: 1, padding: 9, background: C.green, color: C.bg, border: "none", borderRadius: 8, fontWeight: "bold", fontSize: 13, cursor: "pointer" }}>Enregistrer</button>
            </div>
          </div>
        )}

        <div style={{ ...styleCarte(), overflow: "hidden" }}>
          {filtres.length === 0 && <div style={{ color: C.muted, fontSize: 12, fontStyle: "italic", padding: 16, textAlign: "center" }}>Aucun client. Ajoute-en un avec ＋, ou ils apparaissent dès une vente nominative / un crédit.</div>}
          {filtres.map((c, i) => (
            <div key={i} onClick={() => setClientSel(c)}
              style={{ display: "flex", alignItems: "center", gap: 12, padding: "11px 12px", borderBottom: i < filtres.length - 1 ? `1px solid ${C.border}` : "none", cursor: "pointer" }}>
              <AvatarClient photo={c.photo_min} nom={c.nom} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ color: C.text, fontSize: 14, fontWeight: "bold", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{c.nom}</div>
                {/* Les autres noms enregistrés sous ce numéro. Sans ça, la
                    fiche unique serait mystérieuse : le patron chercherait
                    « Ahmad » sans comprendre où il est passé. */}
                {nomsDe(c).length > 1 && (
                  <div style={{ color: C.muted, fontSize: 11, fontStyle: "italic", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    aussi : {nomsDe(c).filter(n => norm(n) !== norm(c.nom)).join(", ")}
                  </div>
                )}
                <div style={{ color: C.muted, fontSize: 12, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{c.apercu || "—"}</div>
              </div>
              <div style={{ textAlign: "right", flexShrink: 0 }}>
                <div style={{ color: C.muted, fontSize: 11 }}>{c.dernierTs ? jourLabel(new Date(c.dernierTs).toISOString()) : ""}</div>
                {c.dette > 0 && (
                  <div style={{ marginTop: 4, background: C.red, color: "#fff", borderRadius: 12, padding: "1px 8px", fontSize: 11, fontWeight: "bold", display: "inline-block" }}>
                    {fmt(c.dette)}
                  </div>
                )}
                {fid.active && pointsDe(c.totalAchats, c.nom) > 0 && (
                  <div style={{ marginTop: 3, fontSize: 11, fontWeight: "bold", color: pointsDe(c.totalAchats, c.nom) >= fid.palier ? C.green : C.yellow }}>
                    {pointsDe(c.totalAchats, c.nom) >= fid.palier
                      ? <><Icone nom="cadeau" taille={12} style={{ verticalAlign: -2, marginRight: 3 }} />récompense</>
                      : <><Icone nom="etoile" taille={12} style={{ verticalAlign: -2, marginRight: 3 }} />{pointsDe(c.totalAchats, c.nom)} pt</>}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // ---------- VUE FIL ----------
  let dernierJour = "";
  return (
    <div style={{ display: "flex", flexDirection: "column", height: "calc(100dvh - 150px)" }}>
      {/* En-tête du fil */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderBottom: `1px solid ${C.border}`, background: C.surface }}>
        <button onClick={() => setClientSel(null)} style={{ background: "transparent", border: "none", color: C.text, fontSize: 20, cursor: "pointer" }}>‹</button>
        <AvatarClient photo={edPhoto || clientSel.photo_min} nom={clientSel.nom} taille={38} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ color: C.text, fontSize: 14, fontWeight: "bold" }}>{clientSel.nom}</div>
          <div style={{ color: C.muted, fontSize: 11 }}>{clientSel.phone || "Pas de numéro"}</div>
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          {clientSel.phone && (
            <button onClick={() => appeler(clientSel.phone)} title="Appeler" style={{ background: C.green + "22", color: C.green, border: `1px solid ${C.green}44`, borderRadius: 8, padding: "6px 9px", fontSize: 14, cursor: "pointer" }}><Icone nom="appeler" taille={16} /></button>
          )}
          {clientSel.phone && clientSel.dette > 0 && (
            <button onClick={() => relancerWhatsApp({ nom: clientSel.nom, phone: clientSel.phone, reste: clientSel.dette }, boutique)} title="Relancer (WhatsApp)" style={{ background: "#25D36622", color: "#25D366", border: "1px solid #25D36644", borderRadius: 8, padding: "6px 9px", fontSize: 14, cursor: "pointer" }}><Icone nom="whatsapp" taille={16} /></button>
          )}
          {/* MODIFIER ET SUPPRIMER SONT SOUS PERMISSION depuis le
              23 déc. 2026. Renommer un client réécrit son nom dans les
              crédits, les documents, les notes et l'historique : qui peut
              renommer peut changer qui doit de l'argent. CRÉER un client
              reste libre — c'est le geste de tous les jours. */}
          {peutModifierClient && <button onClick={() => ouvrirEdition(clientSel)}
            title="Modifier le nom, le numéro ou la photo"
            style={{ background: C.surface2, color: C.text, border: `1px solid ${C.border}`, borderRadius: 8, padding: "6px 9px", fontSize: 14, cursor: "pointer" }}><Icone nom="modifier" taille={16} /></button>}
          {peutModifierClient && <button onClick={() => supprimerClient(clientSel)}
            title={(clientSel.totalAchats || 0) > 0 || (clientSel.dette || 0) > 0 ? "Masquer de la liste (garde l'historique)" : "Supprimer le client"}
            style={{ background: C.red + "18", color: C.red, border: `1px solid ${C.red}44`, borderRadius: 8, padding: "6px 9px", fontSize: 14, cursor: "pointer" }}><Icone nom="supprimer" taille={16} /></button>}
        </div>
      </div>

      {/* Modification du client */}
      {editOuvert && (
        <div style={{ padding: "12px", background: C.surface2, borderBottom: `1px solid ${C.border}`, display: "flex", flexDirection: "column", gap: 8 }}>
          <input value={edNom} onChange={e => setEdNom(e.target.value)} placeholder="Nom du client"
            style={{ padding: "10px", background: C.bg, border: `1px solid ${C.border}`, borderRadius: 8, color: C.text, fontSize: 14 }} />
          <input value={edPhone} onChange={e => setEdPhone(e.target.value)} placeholder="Numéro de téléphone" inputMode="tel"
            style={{ padding: "10px", background: C.bg, border: `1px solid ${C.border}`, borderRadius: 8, color: C.text, fontSize: 14 }} />
          {/* PHOTO DU CLIENT — facultative, et elle le reste.
              Reconnaître un visage demande moins que lire un nom : c'est ce
              qui permet à un commerçant qui lit mal de retrouver seul qui
              lui doit de l'argent. */}
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <AvatarClient photo={edPhoto || edPhotoMin} nom={edNom} taille={52} />
            <div style={{ display: "flex", gap: 6, flex: 1, minWidth: 0 }}>
              <button type="button" onClick={() => setCameraOuverte(true)}
                style={{ flex: 1, minWidth: 0, padding: "9px 0", background: C.surface2, color: C.text, border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                <Icone nom="photo" taille={15} style={{ verticalAlign: -2, marginRight: 6 }} />
                Photo
              </button>
              <button type="button" onClick={() => refGal.current?.click()}
                style={{ flex: 1, minWidth: 0, padding: "9px 0", background: C.surface2, color: C.text, border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                Galerie
              </button>
              {(edPhoto || edPhotoMin) && (
                <button type="button" onClick={() => { setEdPhoto(""); setEdPhotoMin(""); }}
                  style={{ padding: "9px 11px", background: C.red + "18", color: C.red, border: `1px solid ${C.red}44`, borderRadius: 8, fontSize: 12, cursor: "pointer" }}>Retirer</button>
              )}
            </div>
          </div>
          {/* L'APPAREIL PHOTO NE PASSE PLUS PAR LE TÉLÉPHONE — 27 déc. 2026.

              Il y avait ici un `<input capture="environment">`, qui lance
              l'application appareil photo d'Android. Gollam passait à
              l'arrière-plan, et Android le tuait pour récupérer la mémoire :
              au retour, la photo n'avait nulle part où revenir. On prend
              donc la photo DANS l'application (PhotoCamera). La galerie,
              elle, garde son sélecteur : il est léger et il a toujours
              marché. */}
          {cameraOuverte && (
            <PhotoCamera
              titre="Prends la photo du client"
              onClose={() => setCameraOuverte(false)}
              onGalerie={() => { setCameraOuverte(false); refGal.current?.click(); }}
              onPhoto={async (blob) => { setCameraOuverte(false); await traiterPhoto(blob); }}
            />
          )}
          <input ref={refGal} type="file" accept="image/*"
            onChange={capturerPhoto} style={{ display: "none" }} aria-label="Choisir la photo du client dans la galerie" />
          <div style={{ fontSize: 11, color: C.muted, lineHeight: 1.45 }}>
            Le numéro est aussi corrigé dans les crédits, les factures et l'historique — c'est lui que la relance WhatsApp utilise.
            Pour un client d'un autre pays, écris le numéro avec l'indicatif : <strong>+223 76 12 34 56</strong>.
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={modifierClient} disabled={edEnCours}
              style={{ flex: 1, padding: 10, background: C.green, color: C.bg, border: "none", borderRadius: 8, fontWeight: "bold", fontSize: 13, cursor: edEnCours ? "wait" : "pointer", opacity: edEnCours ? 0.6 : 1 }}>
              {edEnCours ? "Enregistrement…" : "Enregistrer"}
            </button>
            <button onClick={() => setEditOuvert(false)} disabled={edEnCours}
              style={{ padding: "10px 14px", background: "transparent", color: C.muted, border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 13, cursor: "pointer" }}>Annuler</button>
          </div>
        </div>
      )}

      {/* Alerte financière épinglée */}
      {clientSel.dette > 0 && (
        <div style={{ background: C.red + "18", borderBottom: `1px solid ${C.red}44`, padding: "8px 14px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ color: C.red, fontSize: 11, fontWeight: "bold", letterSpacing: 0.5 }}><Icone nom="alerte" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />RESTE À PAYER</span>
          <span style={{ color: C.red, fontSize: 16, fontWeight: "bold" }}>{fmt(clientSel.dette)}</span>
        </div>
      )}

      {/* Infos client : fidélité + plafond */}
      {(fid.active || estPatron) && (
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", padding: "8px 12px", borderBottom: `1px solid ${C.border}`, background: C.surface, fontSize: 11 }}>
          {fid.active && (() => {
            const pts = pointsDe(clientSel.totalAchats, clientSel.nom);
            const reco = fid.palier > 0 && pts >= fid.palier;
            return (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                <span style={{ color: reco ? C.green : C.yellow, fontWeight: "bold" }}><Icone nom="cadeau" taille={13} style={{ verticalAlign: -2, marginRight: 4 }} />{pts} pt{reco ? ` · ${fmt(fid.valeur)} dispo` : ` (à ${fid.palier})`}</span>
                {reco && (
                  <button onClick={() => utiliserRecompense(clientSel)}
                    style={{ background: C.green, color: C.bg, border: "none", borderRadius: 8, padding: "3px 9px", fontSize: 11, fontWeight: "bold", cursor: "pointer" }}>
                    Utiliser
                  </button>
                )}
              </span>
            );
          })()}
          {estPatron && (() => {
            const plaf = plafonds[clientSel.nom.toLowerCase()] || 0;
            const depasse = plaf > 0 && clientSel.dette > plaf;
            return (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, marginLeft: "auto" }}>
                <span style={{ color: plaf > 0 ? (depasse ? C.red : C.muted) : C.muted }}>Plafond : {plaf > 0 ? fmt(plaf) : "—"}</span>
                <input type="number" placeholder="définir" value={editPlaf} onChange={e => setEditPlaf(e.target.value)} style={{ width: 70, padding: "3px 6px", background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 6, color: C.text, fontSize: 11 }} />
                <button onClick={() => definirPlafond(clientSel.nom)} style={{ background: C.green + "22", color: C.green, border: `1px solid ${C.green}44`, borderRadius: 6, padding: "3px 8px", fontSize: 11, fontWeight: "bold", cursor: "pointer" }}>OK</button>
              </span>
            );
          })()}
        </div>
      )}

      {/* Fil de bulles */}
      <div style={{ flex: 1, overflowY: "auto", padding: "12px", background: C.bg }}>
        {fil.length === 0 && <div style={{ color: C.muted, fontSize: 12, fontStyle: "italic", textAlign: "center", padding: 20 }}>Aucune opération. Écris une note ou enregistre une vente ci-dessous.</div>}
        {fil.map((it, idx) => {
          const jour = jourLabel(new Date(it.ts).toISOString());
          const sep = jour !== dernierJour ? (dernierJour = jour, jour) : null;
          return (
            <React.Fragment key={idx}>
              {sep && (
                <div style={{ textAlign: "center", margin: "10px 0" }}>
                  <span style={{ background: C.surface2, color: C.muted, fontSize: 11, padding: "3px 10px", borderRadius: 10 }}>{sep}</span>
                </div>
              )}
              {it.kind === "note" ? (
                <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 8 }}>
                  <div style={{ maxWidth: "80%", background: C.green + "22", border: `1px solid ${C.green}44`, borderRadius: 12, padding: "8px 11px" }}>
                    <div style={{ color: C.text, fontSize: 13, wordBreak: "break-word" }}>{it.n.texte}</div>
                    <div style={{ color: C.muted, fontSize: 11, textAlign: "right", marginTop: 2 }}>{it.n.auteur || ""} · {heureDe(it.n.created_at)}</div>
                  </div>
                </div>
              ) : (
                <div style={{ display: "flex", justifyContent: "flex-start", marginBottom: 8 }}>
                  <div style={{ maxWidth: "85%", background: C.surface, border: `1px solid ${C.border}`, borderRadius: 12, padding: "10px 12px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                      <span style={{ display: "inline-flex", alignItems: "center" }}>
                        <Icone nom={it.kind === "paiement" ? "argent" : it.kind === "retour" ? "annulation" : "recu"} taille={15} />
                      </span>
                      <span style={{ fontSize: 11, fontWeight: "bold", color: it.kind === "paiement" ? C.green : it.kind === "retour" ? C.red : C.blue }}>
                        {it.kind === "paiement" ? "VERSEMENT" : it.kind === "retour" ? "RETOUR" : "ACHAT / REÇU"}
                      </span>
                    </div>
                    <div style={{ color: C.text, fontSize: 13 }}>{it.h.texte}</div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 6 }}>
                      <span style={{ color: it.kind === "retour" ? C.red : C.green, fontWeight: "bold", fontSize: 13 }}>{fmt(it.h.montant || 0)}</span>
                      {it.kind === "achat" && onImprimer && (
                        <button onClick={() => onImprimer(it.h)} style={{ background: C.blue + "18", color: C.blue, border: `1px solid ${C.blue}44`, borderRadius: 6, padding: "3px 8px", fontSize: 11, cursor: "pointer", fontWeight: "bold" }}><Icone nom="imprimer" taille={13} style={{ verticalAlign: -2, marginRight: 4 }} />Reçu</button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </React.Fragment>
          );
        })}
        <div ref={finRef} />
      </div>

      {/* Raccourcis + saisie */}
      <div style={{ borderTop: `1px solid ${C.border}`, background: C.surface, padding: "8px 10px" }}>
        <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
          <button onClick={() => onNouvelleVente && onNouvelleVente(clientSel.nom)}
            style={{ flex: 1, padding: "8px 0", background: C.green + "18", color: C.green, border: `1px solid ${C.green}44`, borderRadius: 8, fontSize: 12, fontWeight: "bold", cursor: "pointer" }}>
            <Icone nom="panier" taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />
            Vente
          </button>
          <button onClick={() => { setPaiementOuvert(o => !o); setMontantPaiement(""); }}
            style={{ flex: 1, padding: "8px 0", background: (clientSel.dette > 0 ? C.yellow : C.muted) + "18", color: clientSel.dette > 0 ? C.yellow : C.muted, border: `1px solid ${(clientSel.dette > 0 ? C.yellow : C.border)}44`, borderRadius: 8, fontSize: 12, fontWeight: "bold", cursor: "pointer" }}>
            <Icone nom="argent" taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />
            Paiement
          </button>
          <button onClick={() => onDevis && onDevis(clientSel.nom, clientSel.phone)}
            style={{ flex: 1, padding: "8px 0", background: C.blue + "18", color: C.blue, border: `1px solid ${C.blue}44`, borderRadius: 8, fontSize: 12, fontWeight: "bold", cursor: "pointer" }}>
            <Icone nom="devis" taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />
            Devis
          </button>
          <button onClick={etatDeCompte}
            style={{ flex: 1, padding: "8px 0", background: C.surface2, color: C.text, border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 12, fontWeight: "bold", cursor: "pointer" }}>
            <Icone nom="documents" taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />
            État
          </button>
        </div>

        {/* ENCAISSEMENT D'UN PAIEMENT */}
        {paiementOuvert && (
          <div style={{ background: C.surface2, borderRadius: 8, border: `1px solid ${C.yellow}55`, padding: 10, marginBottom: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: C.muted, marginBottom: 6 }}>
              <span><Icone nom="argent" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />Paiement reçu de {clientSel.nom}</span>
              <span style={{ color: clientSel.dette > 0 ? C.red : C.green, fontWeight: "bold" }}>Dette : {fmt(clientSel.dette || 0)}</span>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <input type="number" inputMode="numeric" value={montantPaiement} onChange={e => setMontantPaiement(e.target.value)}
                placeholder="Montant reçu" autoFocus
                style={{ flex: 1, padding: "9px 12px", background: C.surface, border: `1px solid ${C.border}`, borderRadius: 8, color: C.text, fontSize: 13 }} />
              <button onClick={encaisser}
                style={{ padding: "9px 16px", background: C.green, color: C.bg, border: "none", borderRadius: 8, fontWeight: "bold", fontSize: 13, cursor: "pointer" }}>Encaisser</button>
            </div>
          </div>
        )}
        <form onSubmit={envoyer} style={{ display: "flex", gap: 8 }}>
          <input value={texte} onChange={e => setTexte(e.target.value)} placeholder="Écrire une note sur ce client..."
            style={{ flex: 1, padding: "10px 14px", background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 20, color: C.text, fontSize: 13, outline: "none" }} />
          <button type="submit" aria-label="Envoyer la note" style={{ width: 42, height: 42, background: C.green, color: C.bg, border: "none", borderRadius: "50%", cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center" }}><Icone nom="envoyer" taille={18} /></button>
        </form>
      </div>
    </div>
  );
}

const miniInp = { width: 80, padding: "6px 8px", background: "var(--surface2)", border: "1px solid var(--border)", borderRadius: 12, color: "var(--text)", fontSize: 12, textAlign: "right" };
