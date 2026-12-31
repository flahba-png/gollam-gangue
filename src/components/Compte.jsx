import React, { useState, useEffect, useRef } from "react";
import { C, DEVISES, PAYS_DISPO, R, TAILLES, OMBRE, ESP, styleCarte } from "../theme";
import { autorisationNotifs, demanderNotifications } from "../notifications";
import { Icone, Pastille } from "../icones";
import { supabase } from "../supabase";
import { useBloquerFond } from "../defilement";
import { LANGUES_DISPO } from "../i18n";
import BoutiqueSwitcher from "./BoutiqueSwitcher";
import { msgErreur } from "../erreurs";
import { messageSignalement, versionServie, modeAffichage } from "../signalement";
import { ADMIN_WHATSAPP } from "../config";
import { envoyerWhatsApp } from "../theme";

// Un bloc de réglages : pastille + titre cliquable, contenu replié par défaut.
// On ne déroule que ce qu'on vient chercher : l'écran tient sur une hauteur.
function Bloc({ icone, titre, apercu, ton = "neutre", ouvertInitial = false, children, style }) {
  const [ouvert, setOuvert] = useState(ouvertInitial);
  return (
    <div style={styleCarte({ padding: ESP.lg, marginBottom: ESP.md, breakInside: "avoid", ...style })}>
      <button onClick={() => setOuvert(o => !o)} aria-expanded={ouvert}
        style={{ display: "flex", alignItems: "center", gap: ESP.sm, width: "100%", padding: 0, background: "transparent", border: "none", cursor: "pointer", textAlign: "left" }}>
        <Pastille nom={icone} ton={ton} diametre={30} taille={16} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: TAILLES.moyen, fontWeight: 600, color: C.text }}>{titre}</div>
          {apercu && <div style={{ fontSize: TAILLES.petit, color: C.muted, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{apercu}</div>}
        </div>
        <span style={{ color: C.muted, display: "flex", transform: ouvert ? "rotate(90deg)" : "none", transition: "transform .15s" }}>
          <Icone nom="fleche" taille={18} />
        </span>
      </button>
      {ouvert && <div style={{ marginTop: ESP.md }}>{children}</div>}
    </div>
  );
}

// Libellé discret au-dessus d'un champ
const Libelle = ({ children }) => (
  <div style={{ fontSize: TAILLES.petit, color: C.muted, marginBottom: ESP.xs }}>{children}</div>
);

// Écran "Mon compte" : boutiques, email, changer mot de passe, déconnexion
export default function Compte({ email, onClose, onLogout, onStatut, onExport, onRestaurer, theme = "sombre", onTheme, langue = "fr", onLangue,
  devise = "XOF", onDevise,
  pays = "CI", onPays,
  boutiques = [], boutiqueActive, vueGlobale, proprietaireId, estPatron, peutVoirToutes = false, peutCreerBoutique = false, onSelectBoutique, onGlobale, onBoutiqueCreated, onBoutiqueUpdated, onBoutiqueSupprimee , onCreerCode, onRetirerCode, codePose = false,
  comptesAppareil = [], onChangerPersonne, ecranActuel = ""}) {
  // LES CHAMPS FICHIER PASSENT PAR UNE RÉFÉRENCE, PAS PAR UN LABEL.
  //
  // Même cause que l'appareil photo du stock, corrigé le 14 décembre 2026 :
  // dans une PWA installée sur Android, cliquer un `<label>` n'ouvre pas de
  // façon fiable un `<input type="file">` caché en `display: none`. Le
  // sélecteur ne s'ouvre pas, et le bouton a l'air mort.
  //
  // Ici c'était plus grave qu'ailleurs : « Restaurer une sauvegarde » est le
  // bouton dont on a besoin le jour où tout est perdu. Un bouton qui n'ouvre
  // rien ce jour-là rend la sauvegarde inutile.
  const refLogo = useRef(null);
  const refRestaure = useRef(null);
  // Tant que ce panneau est ouvert, la page du fond ne défile plus.
  useBloquerFond(true);

  /* ─── LE MESSAGE DE SIGNALEMENT ───
     On ne l'envoie pas : on ouvre WhatsApp avec le texte pré-rempli, et
     c'est le commerçant qui appuie sur envoyer après l'avoir relu. Rien
     ne part dans son dos. */
  const signalerUnProbleme = () => {
    envoyerWhatsApp(ADMIN_WHATSAPP, messageSignalement({
      ecran: ecranActuel,
      boutiqueId: boutiqueActive?.id,
      version: versionServie(),
      mode: modeAffichage(),
    }));
  };
  const [notifs, setNotifs] = useState(autorisationNotifs());
  const [logoEnCours, setLogoEnCours] = useState(false);
  // Ordinateur : deux colonnes, comme le reste de l'app (même seuil que App.jsx)
  const [estBureau, setEstBureau] = useState(() => typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const maj = e => setEstBureau(e.matches);
    mq.addEventListener("change", maj);
    return () => mq.removeEventListener("change", maj);
  }, []);
  // Mentions légales des factures (RCCM, NCC, statut juridique, siège, paiement)
  const [rccm, setRccm] = useState(boutiqueActive?.rccm || "");
  const [ncc, setNcc] = useState(boutiqueActive?.ncc || "");
  const [statutJur, setStatutJur] = useState(boutiqueActive?.statut_juridique || "");
  const [siege, setSiege] = useState(boutiqueActive?.siege || "");
  const [infosPaiement, setInfosPaiement] = useState(boutiqueActive?.infos_paiement || "");

  // ---- Taux de TVA ----
  // Il vivait dans l'écran Stats, au milieu des chiffres du mois. On ne
  // règle pas la TVA en consultant ses résultats : on la règle une fois,
  // quand on se formalise, au même endroit que le RCCM et le NCC.
  //
  // Sauvegarde séparée des mentions légales, pour la même raison que le nom
  // de la boutique : `taux_tva` existe depuis toujours, les mentions
  // s'appuient sur des colonnes ajoutées tard. Les mettre dans le même
  // envoi ferait échouer l'un à cause de l'autre.
  const [tauxTva, setTauxTva] = useState(String(boutiqueActive?.taux_tva ?? 0));
  const [tvaEnCours, setTvaEnCours] = useState(false);
  const sauverTva = async () => {
    if (!boutiqueActive) return;
    const valeur = parseFloat(String(tauxTva).replace(",", ".")) || 0;
    // Un taux négatif ou délirant, ce sont des factures entières calculées
    // faux — et on ne s'en aperçoit qu'au contrôle.
    if (valeur < 0 || valeur > 100) {
      onStatut("❌ Le taux de TVA doit être compris entre 0 et 100.");
      return;
    }
    setTvaEnCours(true);
    const { error } = await supabase.from("boutiques").update({ taux_tva: valeur }).eq("id", boutiqueActive.id);
    setTvaEnCours(false);
    if (error) { onStatut(`❌ Le taux de TVA n'a pas été enregistré (${msgErreur(error)}). L'ancien taux s'applique toujours.`); return; }
    onBoutiqueUpdated && onBoutiqueUpdated({ ...boutiqueActive, taux_tva: valeur });
    onStatut(valeur > 0 ? `✅ TVA réglée à ${valeur} %.` : "✅ TVA désactivée.");
  };

  /* Le nom de l'entreprise n'était modifiable nulle part : une faute de
     frappe à la création restait sur tous les reçus et factures, et le
     patron devait vivre avec. Signalé le 9 déc. 2026.

     Il a sa propre sauvegarde, séparée des mentions légales. Les mentions
     s'appuient sur des colonnes ajoutées par une migration tardive : si
     elle manque, leur enregistrement échoue. Le nom et la ville, eux,
     existent depuis toujours — les mettre dans le même envoi aurait rendu
     un simple renommage impossible sur une base pas à jour. */
  const [nomEnt, setNomEnt] = useState(boutiqueActive?.nom || "");
  const [villeEnt, setVilleEnt] = useState(boutiqueActive?.ville || "");
  const [nomEnCours, setNomEnCours] = useState(false);

  // Si on change de boutique, les champs doivent suivre, sinon on éditerait
  // le nom de la boutique précédente sans s'en rendre compte.
  React.useEffect(() => {
    setNomEnt(boutiqueActive?.nom || "");
    setVilleEnt(boutiqueActive?.ville || "");
  }, [boutiqueActive?.id, boutiqueActive?.nom, boutiqueActive?.ville]);

  const sauverNom = async () => {
    if (!boutiqueActive) return;
    const net = nomEnt.trim();
    if (!net) { onStatut("⚠️ Le nom ne peut pas être vide."); return; }

    const patch = { nom: net, ville: villeEnt.trim() || null };
    setNomEnCours(true);
    const { error } = await supabase.from("boutiques").update(patch).eq("id", boutiqueActive.id);
    setNomEnCours(false);
    if (error) { onStatut(`❌ Le nom n'a PAS été modifié (${error.message}). Rien n'a changé.`); return; }

    onBoutiqueUpdated && onBoutiqueUpdated({ ...boutiqueActive, ...patch });
    onStatut(`✅ Renommé en « ${net} ». Tes prochains reçus et factures porteront ce nom.`);
  };

  const sauverMentions = async () => {
    if (!boutiqueActive) return;
    const patch = {
      rccm: rccm.trim() || null, ncc: ncc.trim() || null,
      statut_juridique: statutJur || null, siege: siege.trim() || null,
      infos_paiement: infosPaiement.trim() || null,
    };
    const { error } = await supabase.from("boutiques").update(patch).eq("id", boutiqueActive.id);
    if (error) { onStatut("⚠️ Mise à jour de la base requise (migrations 36-37) pour enregistrer ces informations."); return; }
    onBoutiqueUpdated && onBoutiqueUpdated({ ...boutiqueActive, ...patch });
    onStatut("✅ Informations enregistrées (visibles sur tes documents).");
  };

  // Logo de la boutique pour ses reçus/factures : on redimensionne avant de stocker
  const changerLogo = (file) => {
    if (!file || !boutiqueActive) return;
    setLogoEnCours(true);
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = async () => {
        const max = 240;
        const ratio = Math.min(max / img.width, max / img.height, 1);
        const cv = document.createElement("canvas");
        cv.width = Math.round(img.width * ratio);
        cv.height = Math.round(img.height * ratio);
        cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
        const dataUrl = cv.toDataURL("image/png");
        const { error } = await supabase.from("boutiques").update({ logo: dataUrl }).eq("id", boutiqueActive.id);
        setLogoEnCours(false);
        if (error) { onStatut(msgErreur(error)); return; }
        onBoutiqueUpdated && onBoutiqueUpdated({ ...boutiqueActive, logo: dataUrl });
        onStatut("✅ Logo de la boutique mis à jour.");
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  };

  const retirerLogo = async () => {
    if (!boutiqueActive) return;
    const { error } = await supabase.from("boutiques").update({ logo: null }).eq("id", boutiqueActive.id);
    if (error) { onStatut(`❌ Le logo n'a pas été retiré (${error.message}). Il est toujours sur tes documents.`); return; }
    onBoutiqueUpdated && onBoutiqueUpdated({ ...boutiqueActive, logo: null });
    onStatut("Logo retiré.");
  };
  const [nouveau, setNouveau] = useState("");
  const [voir, setVoir] = useState(false);
  const [enCours, setEnCours] = useState(false);

  // ---- Téléphone du patron, pour que Gollam puisse le joindre ----
  // La colonne `abonnements.telephone` existait depuis la migration 21 et
  // l'écran Admin savait l'afficher, mais AUCUN écran ne l'écrivait : elle
  // était vide pour tout le monde. Conséquence : à l'approche d'une
  // échéance, impossible de relancer un commerçant depuis l'app.
  //
  // C'est le patron qui saisit son propre numéro : il ne se trompe pas
  // dessus, là où quelqu'un qui le recopie de mémoire, oui.
  const [tel, setTel] = useState("");
  const [telInitial, setTelInitial] = useState("");
  const [telEnCours, setTelEnCours] = useState(false);
  useEffect(() => {
    // Un employé n'a pas d'abonnement : rien à montrer, rien à écrire.
    if (!estPatron || !proprietaireId) return;
    let vivant = true;
    supabase.from("abonnements").select("telephone").eq("proprietaire_id", proprietaireId).maybeSingle()
      .then(({ data, error }) => {
        // Sur erreur, on ne touche à rien. En pratique PostgREST renvoie
        // aussi `data` à null, donc le champ serait vide de toute façon et
        // le bouton resterait inactif : rien ne partirait en base. Ce
        // `error` est une ceinture, pas le garde-fou — le vrai garde-fou
        // est que le bouton ne s'active que si la valeur a changé.
        if (!vivant || error) return;
        setTel(data?.telephone || "");
        setTelInitial(data?.telephone || "");
      });
    return () => { vivant = false; };
  }, [estPatron, proprietaireId]);

  const enregistrerTel = async () => {
    const net = tel.trim();
    // Au moins 8 chiffres : c'est la longueur du plus court numéro des pays
    // servis (Mali, Burkina, Niger, Togo). En dessous, c'est une faute de
    // frappe, et un numéro faux est pire que pas de numéro — on croirait
    // pouvoir joindre quelqu'un.
    if (net && net.replace(/[^\d]/g, "").length < 8) {
      onStatut("❌ Numéro trop court. Mets-le en entier, par exemple 07 00 00 00 00.");
      return;
    }
    setTelEnCours(true);
    const { error } = await supabase.from("abonnements")
      .update({ telephone: net || null }).eq("proprietaire_id", proprietaireId);
    setTelEnCours(false);
    if (error) { onStatut(`❌ ${msgErreur(error)}`); return; }
    setTelInitial(net);
    onStatut(net ? "✅ Numéro enregistré." : "✅ Numéro retiré.");
  };

  const changer = async () => {
    if ((nouveau || "").length < 6) { onStatut("⚠️ Mot de passe trop court (min 6)."); return; }
    setEnCours(true);
    const { error } = await supabase.auth.updateUser({ password: nouveau });
    setEnCours(false);
    if (error) { onStatut(msgErreur(error)); return; }
    setNouveau("");
    onStatut("✅ Mot de passe modifié.");
    onClose();
  };

  const supprimerCompte = async () => {
    if (!confirm("⚠️ Supprimer ton compte effacera DÉFINITIVEMENT toutes tes boutiques, ventes, stocks et clients. Continuer ?")) return;
    if (!confirm("Es-tu vraiment sûr ? Cette action est irréversible.")) return;
    setEnCours(true);
    const { data: { session } } = await supabase.auth.getSession();
    const uid = session?.user?.id;
    if (uid) {
      /* Suppression définitive du compte. Le silence serait très grave ici :
         l'utilisateur partirait convaincu que tout est effacé alors que ses
         boutiques, son abonnement ou ses membres seraient encore en base. On
         vérifie chaque table et on nomme celles qui ont résisté. */
      const restantes = [];
      for (const [table, req] of [
        ["boutiques", () => supabase.from("boutiques").delete().eq("proprietaire_id", uid)],
        ["abonnements", () => supabase.from("abonnements").delete().eq("proprietaire_id", uid)],
        ["membres", () => supabase.from("membres").delete().eq("proprietaire_id", uid)],
        ["accès d'équipe", () => supabase.from("membres").delete().eq("user_id", uid)],
      ]) {
        const { error } = await req();
        if (error) restantes.push(table);
      }
      if (restantes.length > 0) {
        setEnCours(false);
        onStatut(`⚠️ Suppression INCOMPLÈTE : ${restantes.join(", ")} n'ont pas pu être effacés. Tes données ne sont pas toutes parties — réessaie ou préviens le support avant de quitter.`);
        return;
      }
    }
    await supabase.auth.signOut();
    // L'identifiant de connexion reste actif (suppression réservée à l'admin) :
    // on le dit clairement, sinon l'utilisateur croit pouvoir se réinscrire.
    onStatut("Données supprimées. Ton identifiant reste actif : reconnecte-toi avec le même email pour repartir de zéro (la réinscription avec cet email sera refusée).");
    onLogout();
  };

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 400, background: C.bg, overflowY: "auto", overscrollBehavior: "contain" }}>
      {/* En-tête fixe : on peut fermer sans remonter en haut */}
      <div style={{ position: "sticky", top: 0, zIndex: 2, background: C.bg, padding: `calc(${ESP.lg}px + var(--marge-haut)) ${ESP.lg}px ${ESP.md}px` }}>
        <div style={{ maxWidth: 960, margin: "0 auto", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", alignItems: "center", gap: ESP.sm }}>
            <div style={{ fontSize: TAILLES.gros, fontWeight: 600, color: C.text }}><Icone nom="profil" taille={20} couleur={C.green} />Réglages</div>
          </div>
          <button onClick={onClose} aria-label="Fermer" style={{ width: 40, height: 40, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", background: C.surface2, border: "none", borderRadius: R.bouton, color: C.text, cursor: "pointer" }}><Icone nom="fermer" taille={18} /></button>
        </div>
      </div>

      <div style={{ maxWidth: 960, margin: "0 auto", padding: `0 ${ESP.lg}px ${ESP.xl}px`, columnCount: estBureau ? 2 : 1, columnGap: ESP.md }}>

        {/* SÉLECTEUR DE BOUTIQUE — l'action la plus fréquente, toujours visible */}
        {onSelectBoutique && (
          <div style={styleCarte({ padding: ESP.lg, marginBottom: ESP.md, breakInside: "avoid" })}>
            <BoutiqueSwitcher
              boutiques={boutiques} active={boutiqueActive} vueGlobale={vueGlobale}
              proprietaireId={proprietaireId} estPatron={estPatron} peutVoirToutes={peutVoirToutes}
              peutCreer={peutCreerBoutique}
              onSelect={(b) => { onSelectBoutique(b); }}
              onGlobale={onGlobale}
              onCreated={onBoutiqueCreated}
              onSupprimee={onBoutiqueSupprimee}
              onStatut={onStatut} />
          </div>
        )}

        {/* IDENTITÉ SUR LES FACTURES — réglé une fois, donc replié */}
        {estPatron && !vueGlobale && boutiqueActive && (
          <Bloc icone="documents" titre="Identité sur tes documents"
            apercu={`${boutiqueActive.logo ? "Logo ajouté" : "Aucun logo"} · ${rccm ? "RCCM " + rccm : "RCCM non renseigné"}`}>
            {/* LOGO DE LA BOUTIQUE (reçus/factures) — patron */}
            <div>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <div style={{ width: 48, height: 48, borderRadius: R.petit, background: C.bg, border: "none", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", flexShrink: 0 }}>
                    {boutiqueActive.logo
                      ? <img src={boutiqueActive.logo} alt="logo" style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} />
                      : <span style={{ color: C.muted, fontSize: 18, fontWeight: "bold" }}>{(boutiqueActive.nom || "?").charAt(0).toUpperCase()}</span>}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ color: C.text, fontSize: 12, fontWeight: "bold" }}>Logo de la boutique</div>
                    <div style={{ color: C.muted, fontSize: 11 }}>Apparaît sur les reçus et factures de cette boutique.</div>
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
                  <input ref={refLogo} type="file" accept="image/*" style={{ display: "none" }}
                    onChange={e => { const f = e.target.files[0]; e.target.value = ""; changerLogo(f); }} />
                  <button type="button" onClick={() => refLogo.current?.click()} disabled={logoEnCours}
                    style={{ flex: 1, textAlign: "center", padding: "8px 0", background: C.green + "18", color: C.green, border: "none", borderRadius: R.petit, fontSize: 12, fontWeight: 600, cursor: logoEnCours ? "not-allowed" : "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
                    {logoEnCours ? "..." : (boutiqueActive.logo ? "Changer" : <><Icone nom="photo" taille={14} />Ajouter un logo</>)}
                  </button>
                  {boutiqueActive.logo && (
                    <button onClick={retirerLogo}
                      style={{ padding: "8px 12px", background: C.red + "18", color: C.red, border: "none", borderRadius: R.petit, fontSize: 12, fontWeight: 600, cursor: "pointer" }}>Retirer</button>
                  )}
                </div>
            </div>

            {/* NOM DE L'ENTREPRISE — c'est lui qui s'imprime en haut des
                reçus et des factures, et qui s'affiche dans l'en-tête. */}
            <div style={{ marginTop: ESP.md, paddingTop: ESP.md, borderTop: `1px solid ${C.border}` }}>
                <div style={{ color: C.text, fontSize: 12, fontWeight: 600 }}>
                  <Icone nom="boutique" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />
                  Nom de {boutiqueActive.type === "entrepot" ? "l'entrepôt" : "l'entreprise"}
                </div>
                <div style={{ color: C.muted, fontSize: 11, marginTop: 2, marginBottom: 8 }}>
                  Il s'imprime en haut de tes reçus et de tes factures.
                </div>
                <input value={nomEnt} onChange={e => setNomEnt(e.target.value)}
                  aria-label="Nom de l'entreprise" placeholder="Ex : Quincaillerie du Plateau" style={{ width: "100%", boxSizing: "border-box", padding: "9px 12px", background: C.bg, border: `1px solid ${C.border}`, borderRadius: 8, color: C.text, fontSize: 13 }} />
                <input value={villeEnt} onChange={e => setVilleEnt(e.target.value)}
                  aria-label="Ville" placeholder="Ville (ex : Bouaké)" style={{ ...{ width: "100%", boxSizing: "border-box", padding: "9px 12px", background: C.bg, border: `1px solid ${C.border}`, borderRadius: 8, color: C.text, fontSize: 13 }, marginTop: 8 }} />
                <button onClick={sauverNom} disabled={nomEnCours}
                  style={{ marginTop: 8, width: "100%", minHeight: 44, background: C.green, color: "#FFFFFF", border: "none", borderRadius: R.petit, fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
                  {nomEnCours ? "Enregistrement…" : "Enregistrer le nom"}
                </button>
            </div>

            {/* MENTIONS LÉGALES FACTURES (RCCM + compte contribuable) */}
            <div style={{ marginTop: ESP.md, paddingTop: ESP.md, borderTop: `1px solid ${C.border}` }}>
                <div style={{ color: C.text, fontSize: 12, fontWeight: 600 }}><Icone nom="documents" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />Mentions légales (factures)</div>
                <div style={{ color: C.muted, fontSize: 11, marginBottom: 8 }}>Imprimées sur tes factures, devis et exports comptables. Tout est facultatif.</div>
                <input value={rccm} onChange={e => setRccm(e.target.value)} placeholder="N° RCCM (ex: CI-ABJ-2026-A-12345)"
                  style={{ width: "100%", boxSizing: "border-box", padding: "9px 12px", marginBottom: 6, background: C.bg, border: `1px solid ${C.border}`, borderRadius: 8, color: C.text, fontSize: 13 }} />
                <input value={ncc} onChange={e => setNcc(e.target.value)} placeholder="N° compte contribuable (NCC)"
                  style={{ width: "100%", boxSizing: "border-box", padding: "9px 12px", marginBottom: 6, background: C.bg, border: `1px solid ${C.border}`, borderRadius: 8, color: C.text, fontSize: 13 }} />
                <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
                  <select value={statutJur} onChange={e => setStatutJur(e.target.value)}
                    style={{ flex: 1, padding: "9px 12px", background: C.bg, border: `1px solid ${C.border}`, borderRadius: 8, color: statutJur ? C.text : C.muted, fontSize: 13 }}>
                    <option value="">Statut juridique —</option>
                    {["EI", "EURL", "SARL", "SA", "SAS", "SASU", "GIE", "Coopérative"].map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <input value={siege} onChange={e => setSiege(e.target.value)} placeholder="Siège (ex: Daloa)"
                    style={{ flex: 1, boxSizing: "border-box", padding: "9px 12px", background: C.bg, border: `1px solid ${C.border}`, borderRadius: 8, color: C.text, fontSize: 13 }} />
                </div>
                <input value={infosPaiement} onChange={e => setInfosPaiement(e.target.value)} placeholder="Paiement (ex: Wave 07 69 69 14 15 · OM 05 xx)"
                  title="Affiché sur tes bons de vente pour que tes clients sachent où payer"
                  style={{ width: "100%", boxSizing: "border-box", padding: "9px 12px", marginBottom: 8, background: C.bg, border: `1px solid ${C.border}`, borderRadius: 8, color: C.text, fontSize: 13 }} />
                <button onClick={sauverMentions}
                  style={{ width: "100%", padding: "9px 0", background: C.green + "18", color: C.green, border: "none", borderRadius: R.petit, fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                  Enregistrer les mentions
                </button>

                {/* TAUX DE TVA — déplacé depuis l'écran Stats le 13 déc. 2026 */}
                <div style={{ marginTop: ESP.md, paddingTop: ESP.md, borderTop: `1px solid ${C.border}` }}>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <span style={{ color: C.text, fontSize: 12, fontWeight: 600, flex: 1 }}>Taux de TVA (%)</span>
                    <input type="text" inputMode="decimal" value={tauxTva} aria-label="Taux de TVA (%)"
                      onChange={e => setTauxTva(e.target.value)} placeholder="0"
                      style={{ width: 76, padding: "9px 12px", background: C.bg, border: `1px solid ${C.border}`, borderRadius: 8, color: C.text, fontSize: 13, textAlign: "right" }} />
                    <button onClick={sauverTva} disabled={tvaEnCours}
                      style={{ padding: "9px 14px", background: C.green + "18", color: C.green, border: "none", borderRadius: R.petit, fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                      {tvaEnCours ? "..." : "OK"}
                    </button>
                  </div>
                  <div style={{ color: C.muted, fontSize: 11, marginTop: 6 }}>
                    0 = pas de TVA. Les montants de tes ventes sont considérés TTC. Le détail du mois reste dans Stats.
                  </div>
                </div>
            </div>
          </Bloc>
        )}

        <Bloc icone="email" titre="Mon compte" apercu={email}>
          <Libelle>Email</Libelle>
          <div style={{ background: C.surface2, borderRadius: R.petit, padding: "10px 12px", color: C.text, fontSize: 13, marginBottom: ESP.lg }}>{email}</div>

          {estPatron && (
            <>
              <Libelle>Téléphone</Libelle>
              <div style={{ display: "flex", gap: ESP.sm, marginBottom: ESP.xs }}>
                <input type="tel" inputMode="tel" value={tel} onChange={e => setTel(e.target.value)}
                  placeholder="07 00 00 00 00" aria-label="Téléphone"
                  style={{ flex: 1, minWidth: 0, padding: "11px 14px", background: C.surface2, border: `1px solid ${C.border}`, borderRadius: R.champ, color: C.text, fontSize: 13, boxSizing: "border-box", outline: "none" }} />
                <button onClick={enregistrerTel} disabled={telEnCours || tel.trim() === telInitial.trim()}
                  style={{ padding: "11px 16px", background: (telEnCours || tel.trim() === telInitial.trim()) ? C.surface2 : C.green, color: (telEnCours || tel.trim() === telInitial.trim()) ? C.muted : "#fff", border: "none", borderRadius: R.bouton, fontWeight: 600, fontSize: 13, cursor: "pointer", whiteSpace: "nowrap" }}>
                  {telEnCours ? "..." : "Enregistrer"}
                </button>
              </div>
              <div style={{ fontSize: TAILLES.petit, color: C.muted, lineHeight: 1.5, marginBottom: ESP.lg }}>
                Pour que Gollam puisse vous joindre au sujet de votre abonnement.
              </div>
            </>
          )}

          <Libelle>Changer le mot de passe</Libelle>
          <div style={{ position: "relative", marginBottom: 10 }}>
          <input type={voir ? "text" : "password"} value={nouveau} onChange={e => setNouveau(e.target.value)}
            placeholder="Nouveau mot de passe"
            style={{ width: "100%", padding: "11px 44px 11px 14px", background: C.surface2, border: `1px solid ${C.border}`, borderRadius: R.champ, color: C.text, fontSize: 13, boxSizing: "border-box", outline: "none" }} />
          <button type="button" onClick={() => setVoir(v => !v)}
            aria-label={voir ? "Masquer le mot de passe" : "Afficher le mot de passe"}
            style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", background: "transparent", border: "none", cursor: "pointer", color: C.muted, display: "flex" }}>
            <Icone nom={voir ? "oeil_ferme" : "journal"} taille={17} />
          </button>
        </div>
        <button onClick={changer} disabled={enCours}
          style={{ width: "100%", padding: 12, background: enCours ? C.muted : C.green, color: "#fff", border: "none", borderRadius: R.bouton, fontWeight: 600, fontSize: 13, cursor: "pointer" }}>
          {enCours ? "..." : "Mettre à jour le mot de passe"}
        </button>
        </Bloc>

        {/* CODE DE DÉVERROUILLAGE — propre à cet appareil, pas au compte.
            C'est ce qui protège si quelqu'un prend le téléphone.
            Sur un appareil de comptoir, plusieurs personnes ont chacune le
            leur : la session de chacune est chiffrée avec son propre code. */}
        {onCreerCode && (
          <Bloc icone="verrou" titre="Code de déverrouillage"
            apercu={codePose
              ? (comptesAppareil.length > 1 ? `${comptesAppareil.length} personnes sur cet appareil` : "Actif sur cet appareil")
              : "Aucun code — l'app s'ouvre sans rien demander"}>
            <div style={{ fontSize: TAILLES.petit, color: C.muted, lineHeight: 1.5, marginBottom: ESP.md }}>
              {codePose
                ? "Ton code est demandé à chaque ouverture. Tant qu'il n'est pas tapé, les données de la boutique restent illisibles sur ce téléphone."
                : "Six chiffres pour rouvrir l'app, au lieu de ton email et ton mot de passe. Sans code, quiconque prend ce téléphone entre directement dans la boutique."}
            </div>
            {/* Qui d'autre travaille sur cet appareil. Le patron doit pouvoir
                le vérifier d'un coup d'œil : un nom de trop, c'est un accès
                de trop. */}
            {comptesAppareil.length > 1 && (
              <div style={{ background: C.surface2, borderRadius: R.petit, padding: ESP.md, marginBottom: ESP.md }}>
                <div style={{ fontSize: TAILLES.petit, color: C.muted, marginBottom: ESP.sm }}>SUR CET APPAREIL</div>
                {comptesAppareil.map(c => (
                  <div key={c.email} style={{ display: "flex", alignItems: "center", gap: ESP.sm, fontSize: 13, color: C.text, padding: "3px 0" }}>
                    <span style={{ width: 22, height: 22, borderRadius: R.pastille, background: C.green + "22", color: C.green, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 700, flexShrink: 0 }}>
                      {(c.nom || c.email || "?").charAt(0).toUpperCase()}
                    </span>
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.nom || c.email}</span>
                  </div>
                ))}
              </div>
            )}

            {onChangerPersonne && (
              <button onClick={onChangerPersonne}
                style={{ width: "100%", padding: 12, background: C.surface2, color: C.text, border: `1px solid ${C.border}`, borderRadius: R.bouton, fontWeight: 600, fontSize: 13, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, marginBottom: ESP.sm }}>
                <Icone nom="equipe" taille={16} />Passer la main à quelqu'un d'autre
              </button>
            )}

            {codePose ? (
              <button onClick={onRetirerCode}
                style={{ width: "100%", padding: 12, background: C.red + "18", color: C.red, border: "none", borderRadius: R.bouton, fontWeight: 600, fontSize: 13, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
                <Icone nom="danger" taille={16} />Retirer mon code de cet appareil
              </button>
            ) : (
              <button onClick={onCreerCode}
                style={{ width: "100%", padding: 12, background: C.green, color: "#fff", border: "none", borderRadius: R.bouton, fontWeight: 600, fontSize: 13, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
                <Icone nom="cle" taille={16} />Créer mon code
              </button>
            )}
          </Bloc>
        )}

        {(onExport || onRestaurer) && (
          <Bloc icone="sauvegarde" titre="Mes données" apercu="Sauvegarder ou restaurer un fichier .json">
            {onExport && (
              <button onClick={onExport}
                style={{ width: "100%", padding: 12, background: C.blue + "18", color: C.blue, border: "none", borderRadius: R.bouton, fontWeight: 600, fontSize: 13, cursor: "pointer", marginBottom: 10, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
                <Icone nom="sauvegarde" taille={16} />Sauvegarder mes données
              </button>
            )}
            {onRestaurer && (
              <>
                {/* `accept` inclut le type MIME ET une porte de sortie : un
                    .json reçu par WhatsApp ou rangé par un gestionnaire de
                    fichiers arrive souvent sans type reconnu, et Android le
                    grisait — la sauvegarde devenait impossible à rouvrir. */}
                <input ref={refRestaure} type="file" style={{ display: "none" }}
                  accept=".json,application/json,text/plain,*/*"
                  onChange={e => { const f = e.target.files[0]; e.target.value = ""; if (f) onRestaurer(f); }} />
                <button type="button" onClick={() => refRestaure.current?.click()}
                  style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, width: "100%", boxSizing: "border-box", padding: 12, background: C.green + "18", color: C.green, border: "none", borderRadius: R.bouton, fontWeight: 600, fontSize: 13, cursor: "pointer", marginBottom: ESP.sm }}>
                  <Icone nom="restaurer" taille={16} />Restaurer une sauvegarde
                </button>
              </>
            )}
            {onRestaurer && (
              <div style={{ fontSize: TAILLES.petit, color: C.muted, lineHeight: 1.45 }}>
                Réintègre les données d'un fichier <b>.json</b> sans créer de doublons (utile après une erreur ou un changement de téléphone).
              </div>
            )}
          </Bloc>
        )}

        {/* PARAMÈTRES */}
        <Bloc icone="theme" titre="Préférences"
          apercu={`${theme === "clair" ? "Clair" : "Sombre"} · ${(LANGUES_DISPO.find(l => l.id === langue) || {}).nom || langue} · ${devise}`}>
          <a href="/aide.html" target="_blank" rel="noopener"
            style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px", background: C.surface2, borderRadius: R.petit, marginBottom: ESP.sm, color: C.text, fontSize: 13, textDecoration: "none" }}>
            <span style={{ display: "flex", alignItems: "center", gap: ESP.sm }}><Icone nom="aide" taille={16} couleur={C.muted} />Aide &amp; FAQ</span>
            <Icone nom="fleche" taille={16} couleur={C.muted} />
          </a>

          {/* CE QUE L'ÉDITEUR VOIT — 29 décembre 2026.

              Gollam compte désormais les ouvertures d'écran, pour savoir
              quelles parties servent et lesquelles restent fermées. Ça se
              dit. Mesurer l'usage de quelqu'un sans le lui annoncer, c'est
              exactement ce qu'il ne faut pas faire : le jour où il le
              découvre, il ne croit plus rien du reste.

              Et le dire protège l'éditeur autant que le commerçant — à la
              question « qu'est-ce que vous voyez de ma boutique ? », la
              réponse est déjà écrite, avant qu'on la pose. */}
          <div style={{ padding: "12px", background: C.surface2, borderRadius: R.petit, marginBottom: ESP.sm }}>
            <div style={{ display: "flex", alignItems: "center", gap: ESP.sm, color: C.text, fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
              <Icone nom="aide" taille={16} couleur={C.muted} />Ce que l'éditeur de Gollam voit
            </div>
            <div style={{ color: C.muted, fontSize: 12, lineHeight: 1.5 }}>
              Gollam compte le nombre de fois que chaque écran est ouvert, par
              boutique et par jour. Ça sert à savoir quelles parties de
              l'application servent, et lesquelles restent fermées.
              <br /><br />
              <strong style={{ color: C.text }}>Ce qui n'est jamais enregistré :</strong> vos
              ventes, vos montants, vos marges, vos articles, vos clients et
              leurs dettes. Ni l'heure, ni qui a ouvert l'écran — le compteur
              ne distingue pas les personnes d'une même boutique.
              <br /><br />
              L'éditeur ne peut pas ouvrir votre boutique ni lire vos
              rapports. Pour toute question : 07 69 69 14 15.
            </div>
          </div>

          {/* ─── SIGNALER UN PROBLÈME — 31 décembre 2026 ───

              Le support était un numéro écrit ici. Un défaut arrivait donc
              par appel, en mots, sans contexte : quel écran, quelle
              boutique, et surtout QUELLE VERSION.

              Cette dernière est la plus coûteuse. La PWA télécharge à la
              première ouverture et sert à la deuxième : un commerçant qui
              n'a pas rouvert deux fois signale un défaut DÉJÀ CORRIGÉ, et
              on cherche un bug qui n'existe plus.

              Le bouton ne fait qu'ouvrir WhatsApp avec le message
              pré-rempli. Rien n'est envoyé sans que le commerçant appuie
              lui-même sur envoyer, et il voit tout ce qui part. */}
          <div style={{ ...styleCarte, padding: 12, marginBottom: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: ESP.sm, marginBottom: 8 }}>
              <Icone nom="aide" taille={15} />
              <span style={{ color: C.text, fontSize: 13, fontWeight: "bold" }}>Signaler un problème</span>
            </div>
            <div style={{ color: C.muted, fontSize: 12, lineHeight: 1.5, marginBottom: 10 }}>
              Quelque chose ne marche pas comme tu l'attends ? Appuie ici :
              WhatsApp s'ouvre avec l'écran, la version et le numéro de ta
              boutique déjà écrits. Tu n'as plus qu'à raconter ce que tu as vu.
              <br /><br />
              <strong style={{ color: C.text }}>Ce qui part :</strong> le nom de
              l'écran, la version de l'application et les 8 premiers caractères
              de l'identifiant de ta boutique. <strong style={{ color: C.text }}>Jamais</strong> tes
              ventes, tes montants, tes articles, tes clients ni leurs dettes.
              Tu relis le message avant de l'envoyer.
            </div>
            <button onClick={signalerUnProbleme}
              aria-label="Signaler un problème par WhatsApp, avec l'écran et la version déjà remplis"
              style={{ width: "100%", padding: "10px 0", background: C.surface2, color: C.text, border: `1px solid ${C.border}`, borderRadius: R.petit, fontWeight: "bold", fontSize: 13, cursor: "pointer" }}>
              Signaler un problème
            </button>
          </div>
          {/* THÈME */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "9px 12px", background: C.surface2, borderRadius: R.petit, marginBottom: ESP.sm }}>
            <span style={{ display: "flex", alignItems: "center", gap: ESP.sm, color: C.text, fontSize: 13 }}><Icone nom="theme" taille={16} couleur={C.muted} />Thème</span>
            <div style={{ display: "flex", gap: 4, background: C.bg, borderRadius: R.petit, padding: 3 }}>
              {[{ id: "sombre", l: "Sombre", i: "nuit" }, { id: "clair", l: "Clair", i: "jour" }].map(o => (
                <button key={o.id} onClick={() => onTheme && onTheme(o.id)}
                  style={{ display: "flex", alignItems: "center", gap: 5, padding: "6px 10px", borderRadius: 6, border: "none", cursor: "pointer", fontSize: 11, fontWeight: 600,
                    background: theme === o.id ? C.green : "transparent", color: theme === o.id ? "#fff" : C.muted }}>
                  <Icone nom={o.i} taille={13} />{o.l}
                </button>
              ))}
            </div>
          </div>

          {/* NOTIFICATIONS — l'autorisation doit suivre un clic : un navigateur
              refuse une demande spontanée, et un refus ferme la porte. */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "9px 12px", background: C.surface2, borderRadius: R.petit, marginBottom: ESP.sm }}>
            <span style={{ display: "flex", alignItems: "center", gap: ESP.sm, color: C.text, fontSize: 13 }}>
              <Icone nom="chat" taille={16} couleur={C.muted} />Alertes messages
            </span>
            {notifs === "granted" ? (
              <span style={{ fontSize: 11, fontWeight: 600, color: C.green }}>Activées</span>
            ) : notifs === "denied" ? (
              <span style={{ fontSize: 11, color: C.muted }}>Bloquées par le navigateur</span>
            ) : notifs === "unsupported" ? (
              <span style={{ fontSize: 11, color: C.muted }}>Indisponible ici</span>
            ) : (
              <button onClick={async () => setNotifs(await demanderNotifications())}
                style={{ padding: "6px 12px", borderRadius: 6, border: "none", cursor: "pointer", fontSize: 11, fontWeight: 600, background: C.green, color: "#fff" }}>
                Activer
              </button>
            )}
          </div>
          {notifs === "granted" && (
            <div style={{ fontSize: 11, color: C.muted, margin: "-4px 2px 10px", lineHeight: 1.6 }}>
              Tu seras prévenu d'un nouveau message quand l'application est
              ouverte mais que tu regardes ailleurs. Application fermée, l'alerte
              n'arrive pas — le compteur sur l'onglet, lui, reste toujours juste.
            </div>
          )}

          {/* LANGUE */}
          <div style={{ padding: "12px", background: C.surface2, borderRadius: R.petit, marginBottom: ESP.sm }}>
            <div style={{ display: "flex", alignItems: "center", gap: ESP.sm, color: C.text, fontSize: 13, marginBottom: ESP.sm }}><Icone nom="langue" taille={16} couleur={C.muted} />Langue</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
              {LANGUES_DISPO.map(l => (
                <button key={l.id} onClick={() => onLangue && onLangue(l.id)}
                  style={{ padding: "9px 6px", borderRadius: 6, cursor: "pointer", fontSize: 12, fontWeight: 600,
                    border: langue === l.id ? `1px solid ${C.green}` : "1px solid transparent",
                    background: langue === l.id ? C.green + "22" : C.bg,
                    color: langue === l.id ? C.green : C.text }}>
                  {l.drapeau} {l.nom}
                </button>
              ))}
            </div>
          </div>

          {/* PAYS (patron uniquement) — décide l'indicatif des numéros WhatsApp/SMS */}
          {estPatron && onPays && (
            <div style={{ padding: "12px", background: C.surface2, borderRadius: R.petit, marginBottom: ESP.sm }}>
              <div style={{ display: "flex", alignItems: "center", gap: ESP.sm, color: C.text, fontSize: 13, marginBottom: ESP.sm }}><Icone nom="whatsapp" taille={16} couleur={C.muted} />Pays de la boutique</div>
              <select value={pays} onChange={e => onPays(e.target.value)} aria-label="Pays de la boutique"
                style={{ width: "100%", padding: "10px", background: C.bg, border: `1px solid ${C.border}`, borderRadius: R.champ, color: C.text, fontSize: 13 }}>
                {PAYS_DISPO.map(p => <option key={p.code} value={p.code}>{p.drapeau} {p.nom} (+{p.indicatif})</option>)}
              </select>
              <div style={{ fontSize: TAILLES.petit, color: C.muted, marginTop: ESP.sm }}>Indicatif ajouté devant les numéros locaux de tes clients, fournisseurs et de l'équipe (WhatsApp, SMS, appels). Un numéro tapé avec + ou 00 n'est jamais modifié.</div>
            </div>
          )}

          {/* DEVISE (patron uniquement) */}
          {estPatron && onDevise && (
            <div style={{ padding: "12px", background: C.surface2, borderRadius: R.petit }}>
              <div style={{ display: "flex", alignItems: "center", gap: ESP.sm, color: C.text, fontSize: 13, marginBottom: ESP.sm }}><Icone nom="devise" taille={16} couleur={C.muted} />Devise affichée</div>
              <select value={devise} onChange={e => onDevise(e.target.value)} aria-label="Devise affichée"
                style={{ width: "100%", padding: "10px", background: C.bg, border: `1px solid ${C.border}`, borderRadius: R.champ, color: C.text, fontSize: 13 }}>
                {DEVISES.map(d => <option key={d.code} value={d.code}>{d.nom} — {d.symbole}</option>)}
              </select>
              <div style={{ fontSize: TAILLES.petit, color: C.muted, marginTop: ESP.sm }}>Change le symbole monétaire dans toute l'app (montants, reçus, rapports).</div>
            </div>
          )}
        </Bloc>

        {/* ZONE SENSIBLE */}
        <Bloc icone="danger" titre="Zone sensible" ton="rouge" apercu="Effacement définitif du compte">
          <div style={{ fontSize: TAILLES.petit, color: C.muted, marginBottom: ESP.md, lineHeight: 1.45 }}>
            Cette action est définitive : boutiques, ventes, stock et clients sont effacés.
          </div>
          <button onClick={supprimerCompte} disabled={enCours}
            style={{ width: "100%", padding: 11, background: C.red + "14", color: C.red, border: "none", borderRadius: R.bouton, fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
            Supprimer définitivement mon compte
          </button>
        </Bloc>

      </div>

      {/* PIED : déconnexion puis liens légaux, hors des colonnes */}
      <div style={{ maxWidth: 480, margin: "0 auto", padding: `0 ${ESP.lg}px ${ESP.xl}px` }}>
        <button onClick={onLogout}
          style={{ width: "100%", padding: 12, background: C.surface, color: C.text, border: "none", boxShadow: OMBRE.douce, borderRadius: R.bouton, fontWeight: 600, fontSize: 13, cursor: "pointer", marginBottom: ESP.lg, display: "flex", alignItems: "center", justifyContent: "center", gap: ESP.sm }}>
          <Icone nom="deconnexion" taille={16} />Se déconnecter
        </button>
        <div style={{ display: "flex", justifyContent: "center", gap: 14, fontSize: TAILLES.petit }}>
          <a href="/confidentialite.html" target="_blank" rel="noopener" style={{ color: C.muted }}>Confidentialité</a>
          <a href="/cgu.html" target="_blank" rel="noopener" style={{ color: C.muted }}>Conditions</a>
          <a href="/remboursement.html" target="_blank" rel="noopener" style={{ color: C.muted }}>Remboursement</a>
        </div>
      </div>
    </div>
  );
}
