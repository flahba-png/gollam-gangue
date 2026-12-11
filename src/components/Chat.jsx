import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { C, styleCarte, etiquetteJour, memeJour } from "../theme";
import { Icone } from "../icones";
import { t } from "../i18n";
import { supabase } from "../supabase";
import { demarrerEnregistrement, arreterEnregistrement } from "../recorder";
import { msgErreur } from "../erreurs";
import { apercuCitation, peutSupprimer, aMarquerLus, etatLecture, messageCite, TEXTE_SUPPRIME,
         referenceDe, resumeJoint } from "../chat";

// Chat d'équipe : canal groupe + discussions privées (DM), par boutique
export default function Chat({ boutiqueActive, userId, monNom, onStatut, produits = [], historique = [], credits = [] }) {
  const [messages, setMessages] = useState([]);
  const [membres, setMembres] = useState([]);
  const [canal, setCanal] = useState("groupe"); // "groupe" ou un user_id (DM)
  const [texte, setTexte] = useState("");
  const [enregistre, setEnregistre] = useState(false);
  const [envoiMedia, setEnvoiMedia] = useState(false);
  const [repondA, setRepondA] = useState(null);   // message cite en cours
  const [menuMsg, setMenuMsg] = useState(null);   // id du message dont le menu est ouvert
  const [joint, setJoint] = useState(null);       // piece jointe en cours de redaction
  const [choixJoint, setChoixJoint] = useState(null); // "produit" | "vente" | "credit"
  const [rechJoint, setRechJoint] = useState("");
  const finRef = useRef(null);
  const listeRef = useRef(null);      // la zone qui défile vraiment
  const premierRenduRef = useRef(true);
  // Mon propre message me ramène toujours en bas : je viens de l'écrire,
  // je dois le voir. Ne pas le faire était le défaut de ma première version.
  const forcerBasRef = useRef(false);
  const canalRef = useRef(null);   // conversation affichée au tour précédent
  // Messages partis mais pas encore confirmés par le serveur.
  const [enAttente, setEnAttente] = useState([]);
  const [hauteur, setHauteur] = useState(null);
  const fileRef = useRef(null);
  // Photos et notes vocales : on ne sert plus d'URL publique (n'importe qui
  // pouvait lister le stockage et télécharger les médias de n'importe quelle
  // boutique). On demande une URL signée, valable 1 h, pour les seuls médias
  // des boutiques où l'on a le droit d'être.
  const [urlsSignees, setUrlsSignees] = useState({});

  // Participants pour les DM : le patron + les employés actifs (sauf moi)
  const participants = useMemo(() => {
    const list = [];
    if (boutiqueActive?.proprietaire_id && boutiqueActive.proprietaire_id !== userId) {
      list.push({ id: boutiqueActive.proprietaire_id, nom: "Patron" });
    }
    membres.forEach(m => {
      if (m.user_id && m.user_id !== userId) list.push({ id: m.user_id, nom: m.nom || m.email });
    });
    return list;
  }, [membres, boutiqueActive, userId]);

  // Retrouve le chemin dans le stockage à partir de l'URL enregistrée.
  const cheminMedia = (valeur) => {
    if (!valeur) return null;
    const i = valeur.indexOf("/chat-media/");
    // Anciens messages : une URL publique complète. Nouveaux : le chemin seul.
    if (i !== -1) return decodeURIComponent(valeur.slice(i + "/chat-media/".length).split("?")[0]);
    return /^https?:\/\//.test(valeur) ? null : valeur;
  };

  // URL à afficher : la signée dès qu'on l'a, sinon celle enregistrée (les
  // anciens messages restent lisibles le temps que la signature arrive).
  const urlMedia = (m) => {
    const ch = cheminMedia(m.media_url);
    return (ch && urlsSignees[ch]) || m.media_url;
  };

  useEffect(() => {
    const manquants = [...new Set(messages
      .map(m => cheminMedia(m.media_url))
      .filter(ch => ch && !urlsSignees[ch]))];
    if (manquants.length === 0) return;
    let vivant = true;
    supabase.storage.from("chat-media").createSignedUrls(manquants, 3600).then(({ data }) => {
      if (!vivant || !data) return;
      const ajout = {};
      data.forEach((d, i) => { if (d?.signedUrl) ajout[manquants[i]] = d.signedUrl; });
      if (Object.keys(ajout).length > 0) setUrlsSignees(prev => ({ ...prev, ...ajout }));
    }).catch(() => {});
    return () => { vivant = false; };
  }, [messages, urlsSignees]);

  const charger = useCallback(async () => {
    if (!boutiqueActive) return;
    const [{ data: msgs }, { data: mbs }] = await Promise.all([
      supabase.from("messages").select("*").eq("boutique_id", boutiqueActive.id).order("created_at").limit(300),
      supabase.from("membres").select("user_id, nom, email").eq("boutique_id", boutiqueActive.id),
    ]);
    setMessages(msgs || []);
    setMembres(mbs || []);
  }, [boutiqueActive]);

  useEffect(() => { charger(); }, [charger]);

  // Temps réel
  useEffect(() => {
    if (!boutiqueActive) return;
    const channel = supabase.channel(`chat-${boutiqueActive.id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `boutique_id=eq.${boutiqueActive.id}` },
        (payload) => setMessages((m) => m.some(x => x.id === payload.new.id) ? m : [...m, payload.new]))
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [boutiqueActive]);

  // Messages du canal courant
  const messagesCanal = useMemo(() => messages.filter(m => {
    if (canal === "groupe") return !m.destinataire_id;
    return (m.expediteur_id === userId && m.destinataire_id === canal) ||
           (m.expediteur_id === canal && m.destinataire_id === userId);
  }), [messages, canal, userId]);

  /* DÉFILEMENT. Trois défauts, signalés par le patron : « en défilant
     l'écran message, ça me paraît un peu bizarre ».

     1. scrollIntoView fait défiler le PREMIER PARENT QUI DÉFILE — souvent
        la page entière, pas la liste. L'app entière sautait.
     2. Il descendait à chaque message, même pendant qu'on relisait une
        conversation plus haut : on était ramené en bas de force.
     3. L'animation « smooth » au premier affichage donnait un long
        glissement au lieu d'ouvrir directement en bas.

     On fait donc défiler la LISTE elle-même, seulement si on y est déjà
     presque en bas, et sans animation à l'ouverture. */
  const PRES_DU_BAS = 120; // px de tolérance : on relit rarement à 2 lignes près

  /* Element.scrollTo n'existe pas sur les navigateurs des téléphones les
     plus anciens — et ce sont précisément ceux de beaucoup de nos
     commerçants. Sans ce repli, l'écran plantait au premier message. */
  const descendre = (el, doux) => {
    if (typeof el.scrollTo === "function") el.scrollTo({ top: el.scrollHeight, behavior: doux ? "smooth" : "auto" });
    else el.scrollTop = el.scrollHeight;
  };

  useEffect(() => {
    const el = listeRef.current;
    if (!el) return;

    /* LE CHANGEMENT DE CONVERSATION SE DÉTECTE ICI, pas dans un effet à
       part. Signalé par le patron : « dans le chat privé d'un employé, ça
       reste comme avant ». La remise à zéro vivait dans un second effet,
       déclaré APRÈS celui-ci. React exécute les effets dans l'ordre où ils
       sont écrits : au changement de conversation, le défilement passait
       d'abord — avec l'ancien drapeau, donc sans sauter en bas — et la
       remise à zéro n'arrivait qu'ensuite, un temps trop tard.
       Le groupe semblait marcher parce que c'est la conversation ouverte
       au démarrage, où le drapeau est vrai dès le départ. */
    if (canalRef.current !== canal) {
      canalRef.current = canal;
      premierRenduRef.current = true;
    }

    if (premierRenduRef.current) {
      el.scrollTop = el.scrollHeight;          // ouverture : directement en bas
      /* On ne baisse le drapeau que lorsqu'il y a vraiment quelque chose à
         montrer : une conversation privée peut s'afficher vide le temps
         d'un souffle, et on descendrait alors dans le vide. */
      if (messagesCanal.length > 0) premierRenduRef.current = false;
      return;
    }
    if (forcerBasRef.current) {
      forcerBasRef.current = false;
      descendre(el, true);
      return;
    }
    const enBas = el.scrollHeight - el.scrollTop - el.clientHeight <= PRES_DU_BAS;
    if (enBas) descendre(el, true);
  }, [messagesCanal, enAttente, canal]);

  /* HAUTEUR. Elle valait calc(100dvh - 200px) : un chiffre deviné. Selon
     le téléphone — et sur ordinateur, où la barre du bas devient une
     barre latérale — la liste débordait ou laissait un trou, et la page
     se mettait à défiler EN PLUS de la liste. Deux ascenseurs pour un
     seul écran : c'est ça qui paraissait bizarre.
     On mesure plutôt où la zone commence réellement. */
  const mesurer = useCallback(() => {
    const el = listeRef.current;
    if (!el) return;
    const haut = el.getBoundingClientRect().top;
    const basReserve = 150; // barre de saisie + barre de navigation
    setHauteur(Math.max(220, Math.round(window.innerHeight - haut - basReserve)));
  }, []);

  useEffect(() => {
    mesurer();
    window.addEventListener("resize", mesurer);
    window.addEventListener("orientationchange", mesurer);
    return () => {
      window.removeEventListener("resize", mesurer);
      window.removeEventListener("orientationchange", mesurer);
    };
  }, [mesurer, canal]);

  // Ce qu'on peut joindre, filtre par la recherche. Limite a 25 : au-dela
  // on ne choisit plus, on fait defiler.
  const listeJoignable = useMemo(() => {
    if (!choixJoint) return [];
    const source = choixJoint === "produit" ? produits : choixJoint === "credit" ? credits
                 : historique.filter(h => h.type === "vente");
    const q = rechJoint.trim().toLowerCase();
    const texteDe = (o) => `${o.nom || ""} ${o.client || ""} ${o.nom_client || ""} ${o.details_facture?.client || ""}`.toLowerCase();
    return (source || []).filter(o => !q || texteDe(o).includes(q)).slice(0, 25);
  }, [choixJoint, rechJoint, produits, credits, historique]);

  const nomCanal = canal === "groupe" ? t("equipe") : `${participants.find(p => p.id === canal)?.nom || ""} · Privé`;

  const envoyer = async (e) => {
    e.preventDefault();
    const tx = texte.trim();
    // Une piece jointe seule suffit : envoyer la fiche d'un produit sans
    // commentaire est un message complet.
    if ((!tx && !joint) || !boutiqueActive) return;
    setTexte("");
    const cite = repondA, piece = joint;
    setRepondA(null); setJoint(null);
    await poster(tx, cite, piece);
  };

  /* ENVOI OPTIMISTE. Avant, le texte disparaissait de la boîte de saisie
     et RIEN ne s'affichait tant que le serveur n'avait pas répondu. Sur
     un réseau faible, c'est plusieurs secondes de silence complet : on
     croit que c'est perdu, on renvoie, et on se retrouve avec deux
     messages — ou aucun. L'envoi d'une PHOTO, lui, affichait déjà un
     indicateur ; le texte, non. C'était un oubli, pas un choix.

     Le message apparaît donc tout de suite, grisé, puis se confirme ou
     passe en « non envoyé · Renvoyer ». Rien n'est jamais perdu en
     silence. */
  const poster = async (tx, cite, piece, idExistant = null) => {
    const id = idExistant || `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const brouillon = {
      id,
      boutique_id: boutiqueActive.id,
      expediteur_id: userId,
      expediteur_nom: monNom,
      texte: tx,
      destinataire_id: canal === "groupe" ? null : canal,
      repond_a: cite?.id || null,
      piece_jointe: piece || null,
      created_at: new Date().toISOString(),
      _local: true,
      _echec: false,
    };
    forcerBasRef.current = true;
    setEnAttente(prev => [...prev.filter(m => m.id !== id), brouillon]);

    const { error } = await supabase.from("messages").insert({
      boutique_id: brouillon.boutique_id, expediteur_id: userId, expediteur_nom: monNom, texte: tx,
      destinataire_id: brouillon.destinataire_id,
      repond_a: brouillon.repond_a,
      piece_jointe: brouillon.piece_jointe,
    });

    if (error) {
      // On NE prévient PAS par un bandeau : le message reste à l'écran
      // avec son bouton Renvoyer, c'est plus clair qu'une alerte qui passe.
      setEnAttente(prev => prev.map(m => m.id === id ? { ...m, _echec: true, _erreur: msgErreur(error) } : m));
      return;
    }
    setEnAttente(prev => prev.filter(m => m.id !== id));
    charger();
  };

  const renvoyer = (m) => {
    setEnAttente(prev => prev.map(x => x.id === m.id ? { ...x, _echec: false } : x));
    poster(m.texte, m.repond_a ? { id: m.repond_a } : null, m.piece_jointe, m.id);
  };

  const abandonner = (id) => setEnAttente(prev => prev.filter(m => m.id !== id));

  // Upload d'un fichier (photo ou audio) puis envoi du message média
  const uploadEtEnvoyer = async (blob, type, ext) => {
    if (!boutiqueActive || !blob) return;
    setEnvoiMedia(true);
    try {
      const chemin = `${boutiqueActive.id}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error: upErr } = await supabase.storage.from("chat-media").upload(chemin, blob, { contentType: blob.type || undefined });
      if (upErr) throw upErr;
      // On enregistre le CHEMIN, pas une URL publique : le média ne sera
      // servi que via une URL signée, aux membres de la boutique.
      const { error } = await supabase.from("messages").insert({
        boutique_id: boutiqueActive.id, expediteur_id: userId, expediteur_nom: monNom, texte: "",
        media_url: chemin, media_type: type,
        destinataire_id: canal === "groupe" ? null : canal,
      });
      if (error) throw error;
      charger();
    } catch (e) { onStatut && onStatut(msgErreur(e, "L'envoi du média")); }
    setEnvoiMedia(false);
  };

  const choisirPhoto = (e) => {
    const f = e.target.files[0]; e.target.value = "";
    if (f) uploadEtEnvoyer(f, "image", (f.name.split(".").pop() || "jpg").toLowerCase());
  };

  const demarrerVocal = async () => {
    try { await demarrerEnregistrement(); setEnregistre(true); }
    catch { onStatut && onStatut("Accès au micro refusé."); }
  };
  const arreterVocal = async (annuler) => {
    setEnregistre(false);
    const blob = await arreterEnregistrement(annuler);
    if (blob) uploadEtEnvoyer(blob, "audio", "wav");
  };

  // Supprimer : on leve un drapeau, on n'efface pas la ligne. La base
  // n'autorise que l'auteur, cette verification evite juste un echec visible.
  const supprimerMessage = async (m) => {
    if (!peutSupprimer(m, userId)) return;
    setMenuMsg(null);
    const { error } = await supabase.from("messages")
      .update({ supprime: true, supprime_le: new Date().toISOString(), texte: "", media_url: null })
      .eq("id", m.id);
    if (error) { onStatut && onStatut(msgErreur(error, "La suppression")); return; }
    setMessages(liste => liste.map(x => x.id === m.id ? { ...x, supprime: true, texte: "", media_url: null } : x));
  };

  // Marquer comme lu en ouvrant le fil. Passe par une fonction en base :
  // une policy ouverte aux membres aurait laisse chacun modifier le message
  // des autres. On ne marque que ce qui ne l'est pas deja.
  useEffect(() => {
    if (!userId || messagesCanal.length === 0) return;
    const aLire = aMarquerLus(messagesCanal, userId);
    if (aLire.length === 0) return;
    let vivant = true;
    (async () => {
      for (const m of aLire) {
        const { error } = await supabase.rpc("marquer_message_lu", { p_message_id: m.id });
        if (error) return; // migration 46 pas encore passee : on se tait
      }
      if (vivant) charger();
    })();
    return () => { vivant = false; };
  }, [messagesCanal, userId, charger]);

  const heureDe = (iso) => { try { return new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }); } catch { return ""; } };

  const ongletStyle = (actif) => ({
    padding: "6px 12px", borderRadius: 16, fontSize: 12, fontWeight: "bold", cursor: "pointer", whiteSpace: "nowrap",
    border: `1px solid ${actif ? C.green : C.border}`, background: actif ? C.green + "22" : "transparent", color: actif ? C.green : C.muted,
  });

  return (
    <div style={{ padding: "0 12px 12px", display: "flex", flexDirection: "column" }}>
      {/* SÉLECTEUR DE CANAL */}
      <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 8, marginBottom: 4 }}>
        <button onClick={() => setCanal("groupe")} style={ongletStyle(canal === "groupe")}><Icone nom="equipe" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />{t("equipe")}</button>
        {participants.map(p => (
          <button key={p.id} onClick={() => setCanal(p.id)} style={ongletStyle(canal === p.id)}><Icone nom="caisse" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />{p.nom}</button>
        ))}
      </div>

      {/* overscrollBehavior: "contain" — signalé par le patron : « quand on
          défile trop vers le bas, même l'en-tête de l'application bouge ».
          Arrivé au bout de la liste, le geste continuait de pousser LA PAGE :
          elle rebondissait, et l'en-tête collé en haut partait avec elle.
          « contain » arrête le mouvement à la liste : rien ne déborde. */}
      <div ref={listeRef} data-liste-messages
        style={{ ...styleCarte(), padding: 12, overflowY: "auto", marginBottom: 10,
                 overscrollBehavior: "contain",
                 height: hauteur ? `${hauteur}px` : "55dvh" }}>
        <div style={{ color: C.muted, fontSize: 11, fontWeight: "bold", textAlign: "center", marginBottom: 10 }}>
          {nomCanal}{canal === "groupe" ? ` · ${boutiqueActive?.nom}` : ""}
        </div>
        {messagesCanal.length === 0 && (
          <div style={{ color: C.muted, fontSize: 12, fontStyle: "italic", textAlign: "center", padding: "20px 0" }}>
            {canal === "groupe" ? t("aucun_message") : "Démarre la conversation privée 👇"}
          </div>
        )}
        {messagesCanal.map((m, i) => {
          const moi = m.expediteur_id === userId;
          // Séparateur de jour : seulement quand le jour change, comme dans
          // WhatsApp. Sans lui, un message de mardi et un de ce matin se
          // suivent avec la même heure et plus rien ne les distingue.
          const precedent = messagesCanal[i - 1];
          const nouveauJour = !precedent || !memeJour(precedent.created_at, m.created_at);
          const cite = messageCite(m, messages);
          const lecture = etatLecture(m, userId, canal === "groupe");
          const menuOuvert = menuMsg === m.id;
          const resume = m.supprime ? null : resumeJoint(m.piece_jointe, { produits, historique, credits });
          return (
            <React.Fragment key={m.id}>
            {nouveauJour && (
              <div style={{ display: "flex", justifyContent: "center", margin: "10px 0 8px" }}>
                <span style={{
                  background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 999,
                  padding: "3px 11px", fontSize: 11, fontWeight: 600, color: C.muted,
                }}>{etiquetteJour(m.created_at)}</span>
              </div>
            )}
            <div style={{ display: "flex", justifyContent: moi ? "flex-end" : "flex-start", marginBottom: 8 }}>
              <div style={{ position: "relative", maxWidth: "78%", background: moi ? C.green + "22" : C.surface2, border: `1px solid ${moi ? C.green + "44" : C.border}`, borderRadius: 12, padding: "7px 11px" }}>
                {!moi && canal === "groupe" && <div style={{ color: C.blue, fontSize: 11, fontWeight: "bold", marginBottom: 2 }}>{m.expediteur_nom || "?"}</div>}

                {/* La citation du message auquel on repond. Des qu'on est
                    trois dans le groupe, sans elle on ne sait plus qui
                    repond a quoi. */}
                {cite && (
                  <div style={{
                    borderLeft: `3px solid ${C.blue}`, background: C.bg + "88", borderRadius: 6,
                    padding: "4px 8px", marginBottom: 5, fontSize: 11, lineHeight: 1.35,
                  }}>
                    <div style={{ color: C.blue, fontWeight: 600, fontSize: 11 }}>
                      {cite.expediteur_id === userId ? "Toi" : (cite.expediteur_nom || "?")}
                    </div>
                    <div style={{ color: C.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {apercuCitation(cite)}
                    </div>
                  </div>
                )}
                {/* La fiche metier. Les valeurs sont relues MAINTENANT : le
                    vendeur demande a 8h, le patron lit a midi, et entre les
                    deux on a vendu. C'est le stock de midi qui compte. */}
                {resume && (
                  <div style={{
                    display: "flex", gap: 8, alignItems: "center", marginBottom: 5,
                    background: C.bg + "88", border: `1px solid ${resume.alerte ? C.red + "55" : C.border}`,
                    borderRadius: 8, padding: "6px 9px",
                  }}>
                    <span style={{ color: resume.alerte ? C.red : C.muted, flexShrink: 0 }}>
                      <Icone nom={resume.type === "produit" ? "stock" : resume.type === "credit" ? "credits" : "panier"} taille={16} />
                    </span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: "block", fontSize: 12, fontWeight: 600, color: C.text,
                        overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{resume.titre}</span>
                      <span style={{ display: "block", fontSize: 11, color: resume.alerte ? C.red : C.muted }}>
                        {resume.lignes.join(" · ")}
                      </span>
                    </span>
                  </div>
                )}

                {m.supprime ? (
                  <div style={{ color: C.muted, fontSize: 13, fontStyle: "italic" }}>{TEXTE_SUPPRIME}</div>
                ) : m.media_url && m.media_type === "image" ? (
                  <div>
                    <a href={urlMedia(m)} target="_blank" rel="noopener">
                      <img src={urlMedia(m)} alt="photo" style={{ maxWidth: "100%", maxHeight: 220, borderRadius: 8, display: "block" }}
                        onError={(e) => { e.currentTarget.style.display = "none"; const n = e.currentTarget.nextSibling; if (n) n.style.display = "inline"; }} />
                    </a>
                    <a href={urlMedia(m)} target="_blank" rel="noopener" style={{ display: "none", color: C.blue, fontSize: 13 }}>Ouvrir la photo</a>
                  </div>
                ) : m.media_url && m.media_type === "audio" ? (
                  <div>
                    <audio controls preload="metadata" src={urlMedia(m)} style={{ width: 210, height: 38, display: "block" }}
                      onError={(e) => { e.currentTarget.style.display = "none"; const n = e.currentTarget.nextSibling; if (n) n.style.display = "inline"; }} />
                    <a href={urlMedia(m)} target="_blank" rel="noopener" style={{ display: "none", color: C.blue, fontSize: 13 }}>Ouvrir la note vocale</a>
                  </div>
                ) : m.media_url ? (
                  <a href={urlMedia(m)} target="_blank" rel="noopener" style={{ color: C.blue, fontSize: 13 }}>Ouvrir le fichier</a>
                ) : m.texte ? (
                  <div style={{ color: C.text, fontSize: 13, wordBreak: "break-word" }}>{m.texte}</div>
                ) : resume ? null : (
                  <div style={{ color: C.muted, fontSize: 13 }}>—</div>
                )}
                {/* Les actions sont un bouton VISIBLE, pas un appui long : un
                    geste cache n'existe pas pour qui ne l'a jamais appris, et
                    les vendeurs decouvrent Gollam sans formation. */}
                {!m.supprime && (
                  <button onClick={() => setMenuMsg(menuOuvert ? null : m.id)}
                    aria-label="Actions du message" data-puce
                    style={{ position: "absolute", top: 2, right: 2, background: "transparent", border: "none",
                      color: C.muted, cursor: "pointer", padding: "2px 4px", fontSize: 13, lineHeight: 1 }}>
                    ⋮
                  </button>
                )}
                {menuOuvert && (
                  <div style={{ display: "flex", gap: 6, marginTop: 6, paddingTop: 6, borderTop: `1px solid ${C.border}` }}>
                    <button onClick={() => { setRepondA(m); setMenuMsg(null); }}
                      style={{ flex: 1, padding: "5px 0", background: "transparent", border: `1px solid ${C.border}`,
                        borderRadius: 6, color: C.text, fontSize: 11, cursor: "pointer" }}>
                      Répondre
                    </button>
                    {peutSupprimer(m, userId) && (
                      <button onClick={() => supprimerMessage(m)}
                        style={{ flex: 1, padding: "5px 0", background: "transparent", border: `1px solid ${C.border}`,
                          borderRadius: 6, color: C.red, fontSize: 11, cursor: "pointer" }}>
                        Supprimer
                      </button>
                    )}
                  </div>
                )}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 6, marginTop: 2 }}>
                  {lecture && (
                    <span style={{ color: lecture.lu ? C.blue : C.muted, fontSize: 11, fontWeight: 600 }}>
                      {lecture.lu ? "✓✓ " : "✓ "}{lecture.texte}
                    </span>
                  )}
                  <span style={{ color: C.muted, fontSize: 11 }}>{heureDe(m.created_at)}</span>
                </div>
              </div>
            </div>
            </React.Fragment>
          );
        })}
        {/* MESSAGES PARTIS, PAS ENCORE CONFIRMÉS.
            Grisés tant qu'ils voyagent ; en rouge avec « Renvoyer » si le
            réseau a lâché. Ils ne disparaissent jamais tout seuls. */}
        {enAttente.filter(m => (canal === "groupe" ? m.destinataire_id === null : m.destinataire_id === canal)).map(m => (
          <div key={m.id} style={{ display: "flex", justifyContent: "flex-end", marginBottom: 8 }}>
            <div style={{ maxWidth: "78%", background: C.surface2, border: `1px solid ${m._echec ? C.red + "66" : C.border}`,
                          borderRadius: 12, padding: "7px 10px", opacity: m._echec ? 1 : 0.6 }}>
              <div style={{ fontSize: 13, color: C.text, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{m.texte}</div>
              {m._echec ? (
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 5 }}>
                  <span style={{ fontSize: 11, color: C.red, fontWeight: 600 }}>Non envoyé</span>
                  <button type="button" onClick={() => renvoyer(m)}
                    style={{ background: "transparent", border: "none", color: C.blue, fontSize: 11, fontWeight: 700, cursor: "pointer", padding: 0 }}>
                    Renvoyer
                  </button>
                  <button type="button" onClick={() => abandonner(m.id)}
                    style={{ background: "transparent", border: "none", color: C.muted, fontSize: 11, cursor: "pointer", padding: 0 }}>
                    Supprimer
                  </button>
                </div>
              ) : (
                <div style={{ fontSize: 11, color: C.muted, marginTop: 3 }}>envoi…</div>
              )}
            </div>
          </div>
        ))}
        <div ref={finRef} />
      </div>

      <input ref={fileRef} type="file" accept="image/*" onChange={choisirPhoto} style={{ display: "none" }} />

      {enregistre ? (
        <div style={{ display: "flex", gap: 10, alignItems: "center", background: C.surface2, borderRadius: 24, padding: "6px 8px 6px 14px" }}>
          <span style={{ width: 9, height: 9, borderRadius: "50%", background: C.red, animation: "pulse 1s infinite", flexShrink: 0 }} />
          <span style={{ flex: 1, color: C.text, fontSize: 13 }}>Enregistrement…</span>
          <button onClick={() => arreterVocal(true)} title="Annuler" aria-label="Annuler"
            style={{ width: 36, height: 36, display: "flex", alignItems: "center", justifyContent: "center",
              background: "transparent", border: "none", borderRadius: 999, color: C.muted, cursor: "pointer" }}>
            <Icone nom="supprimer" taille={17} />
          </button>
          <button onClick={() => arreterVocal(false)} title="Envoyer" aria-label="Envoyer la note vocale"
            style={{ width: 40, height: 40, display: "flex", alignItems: "center", justifyContent: "center",
              background: C.green, color: "#FFFFFF", border: "none", borderRadius: 999, cursor: "pointer" }}>
            <Icone nom="envoyer" taille={18} />
          </button>
        </div>
      ) : (
        /* A quoi je suis en train de repondre. Sans ce rappel au-dessus du
           champ, on tape sa reponse sans savoir ou elle va atterrir. */
        <>
        {choixJoint && (
          <div style={{ ...styleCarte(), padding: 8, marginBottom: 6, maxHeight: 240, overflowY: "auto", overscrollBehavior: "contain" }}>
            <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
              {[["produit", "Produit"], ["credit", "Crédit"], ["vente", "Vente"]].map(([cle, nom]) => (
                <button key={cle} type="button" onClick={() => { setChoixJoint(cle); setRechJoint(""); }}
                  style={{ flex: 1, padding: "6px 0", borderRadius: 6, fontSize: 11, cursor: "pointer",
                    fontWeight: choixJoint === cle ? "bold" : "normal",
                    background: choixJoint === cle ? C.text + "12" : "transparent",
                    color: choixJoint === cle ? C.text : C.muted,
                    border: `1px solid ${choixJoint === cle ? C.text + "55" : C.border}` }}>
                  {nom}
                </button>
              ))}
              <button type="button" onClick={() => setChoixJoint(null)} aria-label="Fermer" data-puce
                style={{ background: "transparent", border: "none", color: C.muted, fontSize: 16, cursor: "pointer", padding: "0 6px" }}>×</button>
            </div>
            <input value={rechJoint} onChange={(e) => setRechJoint(e.target.value)} placeholder="Chercher…"
              style={{ width: "100%", boxSizing: "border-box", padding: "7px 10px", marginBottom: 6,
                background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 8, color: C.text, fontSize: 12, outline: "none" }} />
            {listeJoignable.length === 0 ? (
              <div style={{ padding: "14px 8px", textAlign: "center", color: C.muted, fontSize: 12 }}>Rien à montrer ici.</div>
            ) : listeJoignable.map(o => {
              const ref = referenceDe(choixJoint, o);
              return (
                <button key={o.id} type="button"
                  onClick={() => { setJoint(ref); setChoixJoint(null); setRechJoint(""); }}
                  style={{ width: "100%", textAlign: "left", padding: "7px 8px", background: "transparent",
                    border: "none", borderBottom: `1px solid ${C.border}`, color: C.text, fontSize: 12, cursor: "pointer" }}>
                  {ref?.libelle || "—"}
                </button>
              );
            })}
          </div>
        )}

        {joint && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6,
            background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 8, padding: "6px 9px" }}>
            <span style={{ color: C.muted, flexShrink: 0 }}>
              <Icone nom={joint.type === "produit" ? "stock" : joint.type === "credit" ? "credits" : "panier"} taille={15} />
            </span>
            <span style={{ flex: 1, minWidth: 0, fontSize: 12, color: C.text,
              overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{joint.libelle}</span>
            <button type="button" onClick={() => setJoint(null)} aria-label="Retirer la pièce jointe"
              style={{ background: "transparent", border: "none", color: C.muted, fontSize: 16, cursor: "pointer", padding: "0 4px" }}>×</button>
          </div>
        )}

        {repondA && (
          <div style={{
            display: "flex", alignItems: "center", gap: 8, marginBottom: 6,
            borderLeft: `3px solid ${C.blue}`, background: C.surface2, borderRadius: 6, padding: "5px 8px",
          }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ color: C.blue, fontSize: 11, fontWeight: 600 }}>
                Réponse à {repondA.expediteur_id === userId ? "toi" : (repondA.expediteur_nom || "?")}
              </div>
              <div style={{ color: C.muted, fontSize: 11, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {apercuCitation(repondA)}
              </div>
            </div>
            <button type="button" onClick={() => setRepondA(null)} aria-label="Annuler la réponse"
              style={{ background: "transparent", border: "none", color: C.muted, fontSize: 16, cursor: "pointer", padding: "0 4px" }}>
              ×
            </button>
          </div>
        )}
        <form onSubmit={envoyer} style={{ display: "flex", gap: 2, alignItems: "flex-end" }}>
          {/* Les trois actions sont des ICONES NUES, sans cercle ni bordure :
              trois pastilles grises cotes a cotes faisaient une rangee de
              boutons qui pesait plus lourd que le champ lui-meme. Seul
              l'envoi porte une forme pleine, parce que c'est la seule action
              qui conclut. */}
          {[["photo", "Envoyer une photo", () => fileRef.current?.click()],
            ["trombone", "Joindre un produit, un crédit ou une vente", () => setChoixJoint(c => c ? null : "produit")],
            ["micro", "Note vocale", demarrerVocal]].map(([nom, titre, action]) => (
            <button key={nom} type="button" onClick={action} disabled={envoiMedia} title={titre} aria-label={titre}
              style={{ width: 40, height: 40, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center",
                background: "transparent", border: "none", borderRadius: 999,
                color: (nom === "trombone" && choixJoint) || (nom === "photo" && envoiMedia) ? C.text : C.muted,
                cursor: envoiMedia ? "default" : "pointer", opacity: envoiMedia ? 0.5 : 1 }}>
              <Icone nom={nom} taille={20} />
            </button>
          ))}
          <input value={texte} onChange={(e) => setTexte(e.target.value)}
            placeholder={envoiMedia ? "Envoi du média…" : canal === "groupe" ? t("ecrire_message") : "Message privé…"}
            style={{ flex: 1, minWidth: 0, padding: "11px 16px", margin: "0 4px",
              background: C.surface2, border: "none", borderRadius: 22,
              color: C.text, fontSize: 14, outline: "none" }} />
          {/* Le bouton d'envoi ne s'allume que lorsqu'il y a quelque chose a
              envoyer : un rond vert permanent sur un champ vide invite a un
              geste qui ne fait rien. */}
          <button type="submit" aria-label="Envoyer" disabled={!texte.trim() && !joint}
            style={{ width: 44, height: 44, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center",
              background: (texte.trim() || joint) ? C.green : "transparent",
              color: (texte.trim() || joint) ? "#FFFFFF" : C.muted,
              border: "none", borderRadius: 999,
              cursor: (texte.trim() || joint) ? "pointer" : "default",
              transition: "background 0.15s ease" }}>
            <Icone nom="envoyer" taille={19} />
          </button>
        </form>
        </>
      )}
    </div>
  );
}
