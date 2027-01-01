import React, { useState, useMemo } from "react";
import { C, fmt, MODES_PAIEMENT, appeler, envoyerWhatsApp , styleCarte} from "../theme";
import { Icone } from "../icones";
import { t } from "../i18n";
import { supabase } from "../supabase";
import { CATEGORIES_PERMS, PERMS_VENDEUR, PERMS_GERANT, PERMS_TOUT } from "../permissions";
import { msgErreur } from "../erreurs";
import { entrepotsDe, lignesManquantes, memeEmail } from "../entrepotsAcces";
import { aTousLesAcces, emailsAdminParmi } from "../adminAcces";

/* Une constante, pas `= []` dans la signature : un tableau neuf à chaque
   rendu relancerait le chargement de l'équipe en boucle. */
const AUCUNE_BOUTIQUE = [];

// Gestion des employés d'une boutique + caisse par vendeur
export default function Equipe({ boutiqueActive, proprietaireId, historique, boutiques = AUCUNE_BOUTIQUE, onStatut }) {
  const [membres, setMembres] = useState([]);
  /* Une fiche sans user_id est une invitation que personne n'a encore
     réclamée : l'employé n'a pas créé son compte, ou l'a créé avec un
     autre email. Dans les deux cas il ne voit RIEN de la boutique. */
  const enAttente = membres.filter((m) => !m.user_id).length;
  const [email, setEmail] = useState("");
  const [nom, setNom] = useState("");
  const [tel, setTel] = useState("");
  const [role, setRole] = useState("vendeur");
  const [perms, setPerms] = useState(PERMS_VENDEUR);
  const [accesOuvert, setAccesOuvert] = useState(false);
  // Édition d'un employé : son identifiant, et les champs en cours de saisie.
  const [edition, setEdition] = useState(null);
  const [edNom, setEdNom] = useState("");
  const [edTel, setEdTel] = useState("");
  const [edEmail, setEdEmail] = useState("");
  const [enCours, setEnCours] = useState(false);
  /* Les emails d'admin présents dans l'équipe (voir adminAcces.js). */
  const [emailsAdmin, setEmailsAdmin] = useState(() => new Set());
  const estAdmin = (mail) => emailsAdmin.has(String(mail || "").trim().toLowerCase());

  /* MODIFIER LES ACCÈS D'UN EMPLOYÉ DÉJÀ EN PLACE — 23 déc. 2026.

     Les cases d'accès n'existaient qu'au moment de l'AJOUT. Après, on ne
     pouvait plus changer que le nom, le téléphone et l'email. Promouvoir
     un vendeur en gérant, ou retirer un accès à quelqu'un en qui on a
     moins confiance, obligeait à le retirer puis à le recréer — donc à
     lui faire perdre son accès le temps qu'il recrée son compte.

     C'est le même défaut que celui du 9 déc. 2026, à un cran plus loin :
     ce jour-là on avait rendu les COORDONNÉES modifiables, en écrivant
     noir sur blanc que recréer un employé lui coûtait « son rôle et ses
     permissions » — sans rendre ces deux-là modifiables pour autant.

     Aucune migration : les colonnes `role` et `permissions` de la table
     `membres` existent déjà, elles sont seulement en lecture seule. */
  const [edRole, setEdRole] = useState("vendeur");
  const [edPerms, setEdPerms] = useState({ ...PERMS_VENDEUR });
  const [edAccesOuvert, setEdAccesOuvert] = useState(false);

  /* Toucher un rôle REMET LES CASES AU MODÈLE. C'est voulu — c'est à ça
     que sert un rôle — mais il faut le dire à l'écran, sinon un réglage
     fin monté case par case disparaît sans prévenir. */
  const edChoisirRole = (r) => {
    setEdRole(r);
    setEdPerms(r === "gerant" ? { ...PERMS_GERANT } : { ...PERMS_VENDEUR });
  };
  const edTogglePerm = (id) => setEdPerms(p => ({ ...p, [id]: !p[id] }));

  // Choisir un rôle applique un preset (Vendeur = sans finances, Gérant = tout)
  const choisirRole = (r) => {
    setRole(r);
    setPerms(r === "gerant" ? { ...PERMS_GERANT } : { ...PERMS_VENDEUR });
  };
  const togglePerm = (id) => setPerms(p => ({ ...p, [id]: !p[id] }));

  /* TOUS LES EMPLOYÉS DE LA BOUTIQUE ONT SES ENTREPÔTS.
     31 décembre 2026. On s'assure que chaque employé de la boutique a
     une ligne d'accès sur chacun de ses entrepôts. On le fait ici, et
     non en changeant la sécurité de la base : la RLS reste intacte sur
     les 21 boutiques en service. Idempotent — n'insère que ce qui
     manque, donc on peut le rappeler à chaque ouverture sans doublon.
     Best-effort : si ça échoue (réseau), l'équipe reste lisible ; on
     réessaiera à la prochaine ouverture. */
  const synchroEnCours = React.useRef(Promise.resolve());
  const poserAcces = React.useCallback(async (membresBoutique) => {
    if (!boutiqueActive) return;
    /* La base réserve ces lignes au propriétaire (migration 54). Un gérant
       ne les voit même pas : il croirait tout manquant à chaque visite. */
    if (boutiqueActive.proprietaire_id && boutiqueActive.proprietaire_id !== proprietaireId) return;
    const entrepots = entrepotsDe(boutiqueActive.id, boutiques);
    if (!entrepots.length) return;
    const ids = entrepots.map((e) => e.id);
    const { data: dejaLa, error: errLire } = await supabase
      .from("membres").select("boutique_id, email").in("boutique_id", ids);
    if (errLire) return;
    const rows = lignesManquantes({
      membresBoutique, entrepots, membresEntrepots: dejaLa || [], proprietaireId,
    });
    if (!rows.length) return;
    const { error } = await supabase.from("membres").insert(rows);
    if (error) onStatut?.("⚠️ Accès aux entrepôts non synchronisé (réseau ?). Réessai à la prochaine ouverture.");
  }, [boutiqueActive, boutiques, proprietaireId, onStatut]);

  /* L'UNE APRÈS L'AUTRE. Deux synchros croisées liraient toutes deux
     « rien » et poseraient chacune la ligne : la table n'a pas de
     contrainte d'unicité pour l'empêcher. */
  const synchroniserEntrepots = React.useCallback((membresBoutique) => {
    synchroEnCours.current = synchroEnCours.current
      .then(() => poserAcces(membresBoutique)).catch(() => {});
    return synchroEnCours.current;
  }, [poserAcces]);

  /* CE QU'ON FAIT À UN EMPLOYÉ VAUT AUSSI POUR SES ENTREPÔTS.
     Rend `null` si tout est passé, sinon la raison. On relit les lignes
     touchées : la base peut refuser une écriture sans rendre d'erreur,
     et un accès resté ouvert doit se dire. */
  const surEntrepots = async (m, ecrire) => {
    try {
      // Une synchro en vol pourrait poser une ligne juste après notre lecture.
      await synchroEnCours.current;
      const ids = entrepotsDe(boutiqueActive?.id, boutiques).map((e) => e.id);
      if (!ids.length) return null;
      const { data, error } = await supabase.from("membres").select("id, email").in("boutique_id", ids);
      if (error) return error.message;
      const lignes = (data || []).filter((l) => memeEmail(l.email, m.email)).map((l) => l.id);
      if (!lignes.length) return null;
      const r = await ecrire(supabase.from("membres")).in("id", lignes).select("id");
      if (r.error) return r.error.message;
      return (r.data || []).length === lignes.length ? null : "refusé par la base";
    } catch (e) {
      return e?.message || "réseau coupé";
    }
  };

  const charger = React.useCallback(async () => {
    if (!boutiqueActive) return;
    const { data, error } = await supabase.from("membres").select("*").eq("boutique_id", boutiqueActive.id).order("created_at");
    // Une panne réseau ne doit pas se lire comme une liste vide.
    if (error) { onStatut?.("⚠️ Équipe illisible (réseau ?). La liste peut être incomplète."); return; }
    setMembres(data || []);
    // Qui, dans cette équipe, est un administrateur de Gollam ?
    const admins = await emailsAdminParmi(supabase, (data || []).map((m) => m.email));
    setEmailsAdmin(new Set(admins));
    // Rattrapage : employés et entrepôts qui existaient déjà avant.
    synchroniserEntrepots(data || []);
  }, [boutiqueActive, synchroniserEntrepots]);

  React.useEffect(() => { charger(); }, [charger]);

  const ajouter = async () => {
    if (!email.trim() || !nom.trim()) { onStatut("⚠️ Renseigne le nom et l'email."); return; }
    const mail = email.trim().toLowerCase();

    /* TOUT OU RIEN POUR L'EMAIL ADMIN. Si c'est l'administrateur de
       Gollam, on ne l'ajoute pas en vendeur : le patron accepte un accès
       complet en connaissance de cause, ou rien ne passe. */
    let roleFinal = role, permsFinal = perms;
    const estMailAdmin = (await emailsAdminParmi(supabase, [mail])).length > 0;
    if (estMailAdmin) {
      const ok = confirm(
        `Cette adresse est celle de l'administrateur de Gollam.\n\n` +
        `Il rejoint une boutique avec un accès complet : ventes, stock, ` +
        `caisse, prix d'achat, bénéfices et journal.\n\n` +
        `Tu restes le propriétaire, et tu peux retirer cet accès à tout ` +
        `moment depuis cet écran.\n\nL'ajouter à ton équipe ?`
      );
      if (!ok) { onStatut("Ajout annulé."); return; }
      roleFinal = "gerant"; permsFinal = PERMS_TOUT;
    }

    setEnCours(true);
    const { error } = await supabase.from("membres").insert({
      boutique_id: boutiqueActive.id,
      proprietaire_id: proprietaireId,
      email: mail,
      nom: nom.trim(),
      telephone: tel.trim(),
      role: roleFinal,
      permissions: permsFinal,
    });
    setEnCours(false);
    if (error) { onStatut(msgErreur(error)); return; }
    setEmail(""); setNom(""); setTel(""); setRole("vendeur"); setPerms({ ...PERMS_VENDEUR }); setAccesOuvert(false);
    onStatut(estMailAdmin
      ? `✅ ${nom.trim()} ajouté à ton équipe, avec un accès complet.`
      : `✅ ${nom.trim()} ajouté. Il doit créer un compte employé avec cet email pour accéder.`);
    charger();
  };

  /* Modifier les coordonnées d'un employé. Il n'y avait aucun moyen de le
     faire : un numéro qui change ou un nom mal écrit obligeait à retirer
     l'employé puis à le recréer — donc à lui faire perdre son accès, son
     rôle et ses permissions. Signalé par le patron le 9 déc. 2026.

     L'EMAIL EST UN CAS À PART. C'est la clé qui relie l'employé à son compte :
     tant qu'il ne s'est pas connecté, la fiche l'attend par son email, et une
     faute de frappe l'empêche d'entrer — il faut donc pouvoir la corriger.
     Une fois connecté (user_id rempli), le lien ne tient plus à l'email :
     le changer n'ouvrirait aucun accès et ne ferait que semer le doute sur
     qui est qui. On le montre alors, sans permettre d'y toucher. */
  const ouvrirEdition = (m) => {
    setEdition(m.id);
    setEdNom(m.nom || "");
    setEdTel(m.telephone || "");
    setEdEmail(m.email || "");
    /* ON PART DE CE QUI EST EN BASE, pas du modèle du rôle. Un employé
       réglé case par case verrait sinon ses accès remis au modèle au
       simple fait d'ouvrir sa fiche pour corriger son numéro. */
    setEdRole(m.role || "vendeur");
    setEdPerms({
      ...(m.role === "gerant" ? PERMS_GERANT : PERMS_VENDEUR),
      ...(m.permissions && typeof m.permissions === "object" ? m.permissions : {}),
    });
    /* L'email admin ne se règle pas à la main : tout ou rien. */
    if (estAdmin(m.email)) { setEdRole("gerant"); setEdPerms({ ...PERMS_TOUT }); }
    setEdAccesOuvert(false);
  };
  const annulerEdition = () => setEdition(null);

  const enregistrerEdition = async (m) => {
    const nomNet = edNom.trim();
    if (!nomNet) { onStatut("⚠️ Le nom ne peut pas être vide."); return; }

    const champs = { nom: nomNet, telephone: edTel.trim(), role: edRole, permissions: edPerms };
    /* Verrou : l'email admin garde tous les accès, quoi qu'on ait touché. */
    if (estAdmin(m.email)) { champs.role = "gerant"; champs.permissions = { ...PERMS_TOUT }; }
    // Email modifiable seulement tant que l'employé ne s'est pas connecté.
    if (!m.user_id) {
      const mailNet = edEmail.trim().toLowerCase();
      if (!mailNet) { onStatut("⚠️ L'email est nécessaire : c'est avec lui que l'employé crée son compte."); return; }
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mailNet)) { onStatut("⚠️ Cet email ne semble pas valide."); return; }
      champs.email = mailNet;
    }

    setEnCours(true);
    const { error } = await supabase.from("membres").update(champs).eq("id", m.id);
    setEnCours(false);
    if (error) { onStatut(`❌ La fiche de ${m.nom} n'a PAS été modifiée (${error.message}). Rien n'a changé.`); return; }

    const raison = await surEntrepots(m, (q) => q.update(champs));
    if (raison) {
      // La fiche reste ouverte : « Enregistrer » refait les deux.
      onStatut(`⚠️ Fiche de ${nomNet} modifiée dans la boutique, mais PAS à l'entrepôt (${raison}). Il y garde ses anciens droits : enregistre de nouveau.`);
      return;
    }

    setEdition(null);
    /* ON DIT SI LE RÔLE A CHANGÉ. « Fiche mise à jour » sur une
       promotion en gérant serait trop discret pour ce que ça ouvre. */
    onStatut(edRole !== (m.role || "vendeur")
      ? `✅ ${nomNet} est maintenant ${edRole}.`
      : `✅ Fiche de ${nomNet} mise à jour.`);
    charger();
  };

  /* DÉSACTIVER, C'EST RETIRER L'ACCÈS SANS EFFACER LE TRAVAIL.
     Migration 73 et 74, 28-29 décembre 2026.

     Retirer un employé voulait dire supprimer sa fiche. Or l'historique
     ne garde que `vendeur_nom`, en texte : un vendeur qui part emporte
     la preuve de ce qu'il a vendu, et plus personne ne peut vérifier
     une caisse d'il y a trois mois.

     La serrure n'est pas ici. Elle est dans `gollam_mes_appartenances()`,
     qui ne rend plus les boutiques d'un membre désactivé (migration 74) :
     sans elle, ce bouton ne serait qu'un rideau et l'accès direct à
     l'API resterait ouvert. */
  const basculerActif = async (m) => {
    const vers = !(m.actif !== false);
    const question = vers
      ? `Rendre l'accès à ${m.nom} ?`
      : `Retirer l'accès de ${m.nom} ?\n\nSa fiche et ses ventes restent. Il ne pourra plus entrer dans la boutique.`;
    if (!confirm(question)) return;
    /* POUR FERMER, L'ENTREPÔT D'ABORD. S'il résiste, on s'arrête : la
       fiche reste « active » et le même bouton permet de recommencer. */
    if (!vers) {
      const raison = await surEntrepots(m, (q) => q.update({ actif: false }));
      if (raison) {
        onStatut(`❌ L'accès de ${m.nom} n'a PAS été retiré : l'entrepôt n'a pas pu être fermé (${raison}). Recommence.`);
        return;
      }
    }
    const { error } = await supabase.from("membres").update({ actif: vers }).eq("id", m.id);
    if (error) {
      onStatut(`❌ Rien n'a changé pour ${m.nom} dans la boutique (${error.message}).${vers ? "" : " Il y garde son accès : recommence."}`);
      return;
    }
    if (vers) {
      const raison = await surEntrepots(m, (q) => q.update({ actif: true }));
      if (raison) {
        onStatut(`⚠️ ${m.nom} peut entrer dans la boutique, mais PAS à l'entrepôt (${raison}). Retire puis rends l'accès pour réessayer.`);
        charger();
        return;
      }
    }
    onStatut(vers
      ? `✅ ${m.nom} peut de nouveau entrer dans la boutique.`
      : `🔒 ${m.nom} n'a plus accès. Sa fiche et ses ventes sont gardées.`);
    charger();
  };

  /* DONNER TOUS LES ACCÈS À L'EMAIL ADMIN — depuis la bannière « à
     revoir ». C'est le geste du patron : il élève Amadou au complet. Le
     verrou base fera pareil, mais on l'écrit ici pour l'effet immédiat. */
  const donnerTousLesAcces = async (m) => {
    if (!confirm(`Autoriser l'accès complet pour ${m.nom}, administrateur de Gollam ?\n\nCela comprend les ventes, le stock, la caisse, les prix d'achat, les bénéfices et le journal.\n\nTu restes le propriétaire, et tu peux retirer cet accès à tout moment.`)) return;
    setEnCours(true);
    const champs = { role: "gerant", permissions: { ...PERMS_TOUT } };
    const { error } = await supabase.from("membres").update(champs).eq("id", m.id);
    setEnCours(false);
    if (error) { onStatut(`❌ Rien n'a changé pour ${m.nom} (${error.message}).`); return; }
    await surEntrepots(m, (q) => q.update(champs));
    onStatut(`✅ ${m.nom} a maintenant un accès complet.`);
    charger();
  };

  const retirer = async (m) => {
    /* On propose d'abord la porte sans dégât. La suppression reste
       possible — c'est la sienne, ses données — mais elle ne doit plus
       être le geste par défaut pour un employé qui part. */
    if (!confirm(`Supprimer DÉFINITIVEMENT la fiche de ${m.nom} ?\n\nSes ventes perdront leur lien avec lui : une caisse ancienne ne pourra plus être vérifiée.\n\nPour un employé qui part, utilise plutôt le cadenas — il retire l'accès et garde tout.`)) return;
    // L'entrepôt d'abord : la fiche partie, plus rien ne permettrait de recommencer.
    const raison = await surEntrepots(m, (q) => q.delete());
    if (raison) {
      onStatut(`❌ ${m.nom} n'a PAS été retiré : son accès à l'entrepôt n'a pas pu être supprimé (${raison}). Recommence.`);
      return;
    }
    const { error } = await supabase.from("membres").delete().eq("id", m.id);
    if (error) { onStatut(`❌ ${m.nom} n'a PAS été retiré (${error.message}). Il garde son accès à la boutique.`); return; }
    onStatut(`${m.nom} retiré.`);
    charger();
  };

  // Caisse par vendeur (ventes de la boutique active)
  const caisseParVendeur = useMemo(() => {
    const map = new Map();
    historique.forEach(h => {
      if (h.type !== "vente" && h.type !== "retour") return;
      const v = h.vendeur_nom || "Patron";
      if (!map.has(v)) map.set(v, { nom: v, total: 0, nb: 0, modes: {} });
      const e = map.get(v);
      const signe = h.type === "retour" ? -1 : 1;
      e.total += signe * (h.montant || 0);
      if (h.type === "vente") e.nb += 1;
      const mp = h.mode_paiement || "especes";
      e.modes[mp] = (e.modes[mp] || 0) + signe * (h.montant || 0);
    });
    return [...map.values()].sort((a, b) => b.total - a.total);
  }, [historique]);

  return (
    <div style={{ padding: "0 12px 12px" }}>
      {/* AJOUTER UN EMPLOYÉ */}
      <div style={{ ...styleCarte(), padding: 14, marginBottom: 12 }}>
        <div style={{ color: C.muted, fontWeight: "bold", fontSize: 11, marginBottom: 10 }}><Icone nom="ajouter" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />{t("ajouter_employe").toUpperCase()}</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <input value={nom} onChange={e => setNom(e.target.value)} placeholder="Nom de l'employé" style={inp} />
          <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="Email de l'employé" style={inp} />
          <input type="tel" value={tel} onChange={e => setTel(e.target.value)} placeholder="Téléphone (pour appeler)" style={inp} />
          <div style={{ display: "flex", gap: 6 }}>
            {[{ id: "vendeur", label: "Vendeur" }, { id: "gerant", label: "Gérant" }].map(r => (
              <button key={r.id} type="button" onClick={() => choisirRole(r.id)}
                style={{ flex: 1, padding: "8px 0", borderRadius: 8, fontSize: 12, fontWeight: "bold", cursor: "pointer",
                  border: `1px solid ${role === r.id ? C.green : C.border}`,
                  background: role === r.id ? C.green + "22" : "transparent",
                  color: role === r.id ? C.green : C.muted }}>
                {r.label}
              </button>
            ))}
          </div>

          {/* ACCORDÉON : PERSONNALISER LES ACCÈS */}
          <button type="button" onClick={() => setAccesOuvert(o => !o)}
            style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "9px 10px", background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 8, cursor: "pointer", color: C.text, fontSize: 12, fontWeight: "bold" }}>
            <span><Icone nom="profil" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />Personnaliser les accès de l'employé</span>
            <span style={{ color: C.muted }}>{accesOuvert ? "▲" : "▼"}</span>
          </button>
          {accesOuvert && (
            <div style={{ background: C.surface2, borderRadius: 8, padding: 10, display: "flex", flexDirection: "column", gap: 10 }}>
              {CATEGORIES_PERMS.map(cat => (
                <div key={cat.titre}>
                  <div style={{ fontSize: 11, color: C.muted, fontWeight: "bold", marginBottom: 4 }}>{cat.titre}</div>
                  {cat.perms.map(p => (
                    <label key={p.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "5px 0", cursor: "pointer", fontSize: 12, color: C.text }}>
                      <input type="checkbox" checked={!!perms[p.id]} onChange={() => togglePerm(p.id)} style={{ width: 16, height: 16, accentColor: C.green }} />
                      {p.label}
                    </label>
                  ))}
                </div>
              ))}
            </div>
          )}

          <div style={{ fontSize: 11, color: C.muted }}>
            Le <b>vendeur</b> encaisse sans voir tes bénéfices. Le <b>gérant</b> a tout. Tu peux ajuster au cas par cas ci-dessus.
          </div>
          <button onClick={ajouter} disabled={enCours}
            style={{ padding: 11, background: enCours ? C.muted : C.green, color: C.bg, border: "none", borderRadius: 8, fontWeight: "bold", fontSize: 13, cursor: "pointer" }}>
            {enCours ? "..." : "Ajouter l'employé"}
          </button>
        </div>
      </div>

      {/* LISTE DES EMPLOYÉS */}
      <div style={{ ...styleCarte(), padding: 14, marginBottom: 12 }}>
        {/* LE COMPTE, ET SURTOUT CE QUI N'EST PAS ENCORE ARRIVÉ.

            L'affaire de Duékoué, décembre 2026 : une invitation posée
            sur la mauvaise boutique n'a jamais été réclamée. Personne
            ne l'a vu — pas parce que l'information manquait, mais
            parce qu'elle était écrite en petit gris, collée au numéro
            de téléphone. Le gérant a fini par créer sa propre boutique
            et y charger 487 articles.

            Un chiffre qu'on ne regarde pas ne protège de rien. Celui
            des invitations en attente est donc sorti de la ligne et
            mis en couleur, à l'endroit où l'œil tombe. */}
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
          <div style={{ color: C.muted, fontWeight: "bold", fontSize: 11 }}>
            <Icone nom="equipe" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />ÉQUIPE ({membres.length})
          </div>
          {enAttente > 0 && (
            <span style={{
              fontSize: 11, fontWeight: "bold", color: C.yellow,
              border: `1px solid ${C.yellow}`, borderRadius: 6, padding: "2px 8px",
            }}>
              {enAttente} invitation{enAttente > 1 ? "s" : ""} jamais réclamée{enAttente > 1 ? "s" : ""}
            </span>
          )}
        </div>
        {enAttente > 0 && (
          <div style={{ fontSize: 11, color: C.muted, marginBottom: 10, lineHeight: 1.45 }}>
            Tant qu'une invitation n'est pas réclamée, la personne ne voit
            rien de cette boutique. Si elle dit travailler dedans, vérifie
            son email ci-dessous — c'est avec celui-là qu'elle doit créer
            son compte.
          </div>
        )}
        {membres.filter((m) => estAdmin(m.email) && m.actif !== false && !aTousLesAcces(m)).map((m) => (
          <div key={`admin-${m.id}`} style={{ border: `1px solid ${C.yellow}`, background: C.yellow + "14", borderRadius: 8, padding: 10, marginBottom: 10 }}>
            <div style={{ fontSize: 12, color: C.text, fontWeight: 600, marginBottom: 6 }}>
              {m.nom}, administrateur de Gollam : accès à confirmer
            </div>
            <div style={{ fontSize: 11, color: C.muted, marginBottom: 8, lineHeight: 1.45 }}>
              Il fait partie de ton équipe. Tu peux autoriser son accès complet (ventes, stock, caisse, prix d'achat, bénéfices, journal) ou le retirer. C'est toi qui décides, et tu peux changer d'avis à tout moment.
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={() => donnerTousLesAcces(m)} disabled={enCours}
                style={{ flex: 1, minHeight: 40, background: C.green, color: "#fff", border: "none", borderRadius: 8, fontSize: 12, fontWeight: "bold", cursor: "pointer" }}>
                Autoriser l'accès
              </button>
              <button onClick={() => basculerActif(m)} disabled={enCours}
                style={{ flex: 1, minHeight: 40, background: C.surface2, color: C.text, border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 12, cursor: "pointer" }}>
                Retirer l'accès
              </button>
            </div>
          </div>
        ))}
        {membres.length === 0 && <div style={{ color: C.muted, fontSize: 12, fontStyle: "italic" }}>Aucun employé sur cette boutique.</div>}
        {membres.map(m => (edition === m.id ? (
          /* FICHE EN COURS DE MODIFICATION — elle remplace la ligne, pour
             qu'on voie bien qu'on est en train de changer CET employé-là. */
          <div key={m.id} style={{ padding: "12px 0", borderBottom: `1px solid ${C.border}`, display: "grid", gap: 8 }}>
            <div style={{ fontSize: 11, color: C.muted, fontWeight: 600 }}>Modifier la fiche</div>

            <input value={edNom} onChange={e => setEdNom(e.target.value)}
              placeholder="Nom de l'employé" aria-label="Nom de l'employé" style={inp} />

            <input value={edTel} onChange={e => setEdTel(e.target.value)} type="tel" inputMode="tel"
              placeholder="Téléphone" aria-label="Téléphone de l'employé" style={inp} />

            {m.user_id ? (
              <div>
                <input value={m.email || ""} disabled aria-label="Email de l'employé (non modifiable)"
                  style={{ ...inp, opacity: 0.6 }} />
                <div style={{ fontSize: 11, color: C.muted, marginTop: 4 }}>
                  {m.nom} s'est déjà connecté : son compte n'est plus rattaché par l'email, le changer ne servirait à rien.
                </div>
              </div>
            ) : (
              <div>
                <input value={edEmail} onChange={e => setEdEmail(e.target.value)} type="email" inputMode="email"
                  placeholder="Email" aria-label="Email de l'employé" style={inp} />
                <div style={{ fontSize: 11, color: C.muted, marginTop: 4 }}>
                  C'est avec cet email que {m.nom || "l'employé"} créera son compte. Corrige-le s'il n'arrive pas à entrer.
                </div>
              </div>
            )}

            {/* LE RÔLE ET LES ACCÈS, MODIFIABLES ICI AUSSI. */}
            {estAdmin(m.email) ? (
              <div style={{ fontSize: 11, color: C.muted, background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 8, padding: 10, lineHeight: 1.45 }}>
                <b style={{ color: C.text }}>Administrateur de Gollam.</b> Il a un accès complet à cette boutique. Tu peux le retirer à tout moment avec le cadenas sur sa ligne.
              </div>
            ) : (<>
            <div style={{ fontSize: 11, color: C.muted, fontWeight: 600, marginTop: 4 }}>Rôle et accès</div>
            <div style={{ display: "flex", gap: 6 }} aria-label="Rôle de l'employé">
              {[{ id: "vendeur", label: "Vendeur" }, { id: "gerant", label: "Gérant" }].map(r => (
                <button key={r.id} type="button" onClick={() => edChoisirRole(r.id)}
                  aria-pressed={edRole === r.id}
                  style={{ flex: 1, minHeight: 40, borderRadius: 8, fontSize: 12, fontWeight: "bold", cursor: "pointer",
                    border: `1px solid ${edRole === r.id ? C.green : C.border}`,
                    background: edRole === r.id ? C.green + "22" : "transparent",
                    color: edRole === r.id ? C.green : C.muted }}>
                  {r.label}
                </button>
              ))}
            </div>
            <div style={{ fontSize: 11, color: C.muted }}>
              Toucher un rôle remet toutes les cases ci-dessous à son modèle.
            </div>

            <button type="button" onClick={() => setEdAccesOuvert(o => !o)}
              aria-label={`Personnaliser les accès de ${m.nom}`}
              style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "9px 10px", background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 8, cursor: "pointer", color: C.text, fontSize: 12, fontWeight: "bold" }}>
              <span>Personnaliser les accès</span>
              <span style={{ color: C.muted }}>{edAccesOuvert ? "▲" : "▼"}</span>
            </button>
            {edAccesOuvert && (
              <div style={{ background: C.surface2, borderRadius: 8, padding: 10, display: "flex", flexDirection: "column", gap: 10 }}>
                {CATEGORIES_PERMS.map(cat => (
                  <div key={cat.titre}>
                    <div style={{ fontSize: 11, color: C.muted, fontWeight: "bold", marginBottom: 4 }}>{cat.titre}</div>
                    {cat.perms.map(pm => (
                      <label key={pm.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "5px 0", cursor: "pointer", fontSize: 12, color: C.text }}>
                        <input type="checkbox" checked={!!edPerms[pm.id]} onChange={() => edTogglePerm(pm.id)}
                          aria-label={pm.label} style={{ width: 16, height: 16, accentColor: C.green }} />
                        {pm.label}
                      </label>
                    ))}
                  </div>
                ))}
              </div>
            )}
            </>)}

            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={() => enregistrerEdition(m)} disabled={enCours}
                style={{ flex: 1, minHeight: 44, background: C.green, color: "#fff", border: "none", borderRadius: 12, fontSize: 13, fontWeight: "bold", cursor: "pointer" }}>
                {enCours ? "Enregistrement…" : "Enregistrer"}
              </button>
              <button onClick={annulerEdition} disabled={enCours}
                style={{ flex: 1, minHeight: 44, background: C.surface2, color: C.text, border: `1px solid ${C.border}`, borderRadius: 12, fontSize: 13, cursor: "pointer" }}>
                Annuler
              </button>
            </div>
          </div>
        ) : (
          /* Deux lignes, pas une. Avec le nom et quatre boutons côte à côte,
             « AMINATA Diallo » tombait à « AMINATA Di… » et le téléphone à
             « 05… » — mesuré en 375 px. Le nom prend donc toute la largeur,
             les actions passent dessous, alignées à droite. */
          <div key={m.id} style={{ padding: "9px 0", borderBottom: `1px solid ${C.border}` }}>
            {/* Ce bloc doit pouvoir rétrécir : sans minWidth: 0 il garde la
                largeur de son texte et pousse les boutons hors de l'écran.
                C'est ce qui est arrivé en ajoutant le crayon — la corbeille
                se retrouvait coupée au bord droit. */}
            <div style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, minWidth: 0 }}>
              <div style={{ width: 32, height: 32, flexShrink: 0, borderRadius: "50%", background: C.surface2, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: "bold", color: C.green }}>
                {m.nom?.charAt(0).toUpperCase()}
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ color: C.text, fontSize: 13, fontWeight: "bold", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.nom}</div>
                <div style={{ color: C.muted, fontSize: 11, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  <span style={{ color: m.role === "gerant" ? C.purple : C.blue, fontWeight: 600 }}>{m.role}</span>
                  {m.telephone ? ` · ${m.telephone}` : ""}
                  {m.actif === false ? (
                    /* Le plus fort des trois états : cette personne est
                       dans la liste mais ne peut pas entrer. Le dire en
                       rouge évite qu'on cherche pourquoi « son écran est
                       vide » — c'est exactement ce qui a coûté trois
                       jours à Duékoué. */
                    <span style={{ color: C.red, fontWeight: "bold" }}> · accès retiré</span>
                  ) : m.user_id ? (
                    <span> · actif</span>
                  ) : (
                    /* En couleur et en gras : la même information en gris
                       est passée inaperçue pendant trois jours. */
                    <span style={{ color: C.yellow, fontWeight: "bold" }}> · jamais connecté</span>
                  )}
                </div>
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0, justifyContent: "flex-end", marginTop: 8 }}>
              {m.telephone && (
                <>
                  <button onClick={() => appeler(m.telephone)} title="Appeler" style={{ background: C.green + "22", color: C.green, border: `1px solid ${C.green}44`, padding: "4px 8px", borderRadius: 6, fontSize: 12, cursor: "pointer" }}><Icone nom="appeler" taille={16} /></button>
                  <button onClick={() => envoyerWhatsApp(m.telephone, `Bonjour ${m.nom}`)} title="WhatsApp" style={{ background: "#25D36622", color: "#25D366", border: "1px solid #25D36644", padding: "4px 8px", borderRadius: 6, fontSize: 12, cursor: "pointer" }}><Icone nom="whatsapp" taille={16} /></button>
                </>
              )}
                            <button aria-label={`Modifier la fiche de ${m.nom}`} title="Modifier le nom, le rôle et les accès" onClick={() => ouvrirEdition(m)}
                style={{ background: C.blue + "22", color: C.blue, border: `1px solid ${C.blue}44`, padding: "2px 6px", borderRadius: 4, fontSize: 11, cursor: "pointer" }}><Icone nom="modifier" taille={16} /></button>
              <button aria-label={m.actif === false ? `Rendre l'accès à ${m.nom}` : `Retirer l'accès de ${m.nom}`}
                title={m.actif === false ? "Rendre l'accès — sa fiche n'a jamais été effacée" : "Retirer l'accès sans effacer sa fiche ni ses ventes"}
                onClick={() => basculerActif(m)}
                style={{ background: (m.actif === false ? C.green : C.yellow) + "22", color: m.actif === false ? C.green : C.yellow, border: `1px solid ${m.actif === false ? C.green : C.yellow}44`, padding: "2px 8px", borderRadius: 4, fontSize: 11, cursor: "pointer" }}>
                {m.actif === false ? "🔓" : "🔒"}
              </button>
              <button aria-label="Supprimer définitivement la fiche" title="Supprimer définitivement la fiche et le lien avec ses ventes" onClick={() => retirer(m)} style={{ background: C.red + "22", color: C.red, border: `1px solid ${C.red}44`, padding: "2px 8px", borderRadius: 4, fontSize: 11, cursor: "pointer" }}><Icone nom="supprimer" taille={16} /></button>
            </div>
          </div>
        )))}
      </div>

      {/* CAISSE PAR VENDEUR */}
      <div style={{ ...styleCarte(), padding: 14 }}>
        <div style={{ color: C.muted, fontWeight: "bold", fontSize: 11, marginBottom: 10 }}><Icone nom="argent" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />{t("caisse_par_vendeur").toUpperCase()}</div>
        {caisseParVendeur.length === 0 && <div style={{ color: C.muted, fontSize: 12, fontStyle: "italic" }}>Aucune vente enregistrée.</div>}
        {caisseParVendeur.map(v => (
          <div key={v.nom} style={{ padding: "9px 0", borderBottom: `1px solid ${C.border}` }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ color: C.text, fontSize: 13, fontWeight: "bold" }}>{v.nom === "Patron"
                  ? <><Icone nom="boutique" taille={13} style={{ verticalAlign: -2, marginRight: 4 }} />Patron</>
                  : <><Icone nom="personne" taille={13} style={{ verticalAlign: -2, marginRight: 4 }} />{v.nom}</>}</div>
              <div style={{ color: C.green, fontWeight: "bold", fontSize: 13 }}>{fmt(v.total)}</div>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
              <span style={{ color: C.muted, fontSize: 11 }}>{v.nb} vente(s)</span>
              {MODES_PAIEMENT.filter(mp => v.modes[mp.id] > 0).map(mp => (
                <span key={mp.id} style={{ color: mp.color, fontSize: 11 }}>
                  {mp.emoji} {fmt(v.modes[mp.id])}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const inp = {
  width: "100%", padding: "9px 12px", background: C.surface2,
  border: `1px solid ${C.border}`, borderRadius: 12, color: C.text,
  fontSize: 13, boxSizing: "border-box", outline: "none",
};
