import React, { useState, useEffect, useCallback } from "react";
import { C, fmt, appeler, envoyerWhatsApp , styleCarte} from "../theme";
import { Icone } from "../icones";
import { t } from "../i18n";
import { supabase } from "../supabase";
import { prixMensuel, PLAFOND_MENSUEL, LIMITES, PAYANTS, DUREE_ESSAI_JOURS } from "../plans";

// Panneau admin de la plateforme : activer / prolonger les abonnements
export default function Admin({ onStatut }) {
  const [abos, setAbos] = useState([]);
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

  const charger = useCallback(async () => {
    const { data } = await supabase.from("abonnements").select("*").order("date_fin");
    setAbos(data || []);
  }, []);

  const chargerActivite = useCallback(async () => {
    const { data, error } = await supabase.rpc("admin_activite");
    if (error || !data) { setActiviteOk(false); return; }
    const parId = {};
    data.forEach(l => { parId[l.proprietaire_id] = l; });
    setActivite(parId);
    setActiviteOk(true);
  }, []);

  useEffect(() => { charger(); chargerActivite(); }, [charger, chargerActivite]);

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
    prixMensuel(Math.min(a.boutiques_facturees || 1, LIMITES.pro.boutiques));

  const montantPour = (a, plan) =>
    plan === "entreprise" ? PLAFOND_MENSUEL : prixPro(a);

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

  const relancer = (a) => envoyerWhatsApp(a.telephone, `Bonjour ${a.nom || ""} 👋\nVotre abonnement Gollam arrive à échéance. Pensez à renouveler (${fmt(parseInt(a.montant) || prixMensuel(1))}/mois) pour continuer sans interruption. 🙏`);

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
    .reduce((t, a) => t + (parseInt(a.montant) || prixMensuel(1)), 0);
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

  return (
    <div style={{ padding: "0 12px 12px" }}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 12 }}>
        {[[t("admin_clients").toUpperCase(), abos.length, C.text],
          [t("revenu_mensuel").toUpperCase(), fmt(ca), C.green],
          ["ESSAIS EN COURS", essais, essais ? C.yellow : C.muted],
          ["EXPIRE SOUS 7 J", urgents, urgents ? C.red : C.muted],
          ["JAMAIS UTILISÉ", jamais === null ? "—" : jamais, jamais ? C.red : C.muted]].map(([titre, valeur, couleur]) => (
          <div key={titre} style={{ background: C.surface, padding: 14, borderRadius: 8, border: `1px solid ${C.border}` }}>
            <div style={{ fontSize: 10, color: C.muted, fontWeight: "bold" }}>{titre}</div>
            <div style={{ fontSize: 22, fontWeight: "bold", color: couleur, marginTop: 4 }}>{valeur}</div>
          </div>
        ))}
      </div>

      <input type="text" placeholder="🔍 Rechercher un client..." value={recherche} onChange={e => setRecherche(e.target.value)}
        style={{ width: "100%", padding: "10px 14px", background: C.surface, border: `1px solid ${C.border}`, borderRadius: 8, color: C.text, fontSize: 13, boxSizing: "border-box", marginBottom: 8 }} />

      {/* FILTRES RAPIDES */}
      <div style={{ display: "flex", gap: 6, marginBottom: 12 }}>
        {FILTRES.map(f => (
          <button key={f.id} onClick={() => setFiltre(f.id)}
            style={{ flex: 1, padding: "7px 0", borderRadius: 8, fontSize: 12, fontWeight: "bold", cursor: "pointer",
              border: `1px solid ${filtre === f.id ? C.green : C.border}`, background: filtre === f.id ? C.green + "22" : "transparent", color: filtre === f.id ? C.green : C.muted }}>
            {f.l}
          </button>
        ))}
      </div>

      <div style={{ ...styleCarte(), padding: 14 }}>
        <div style={{ color: C.muted, fontWeight: "bold", fontSize: 11, marginBottom: 10 }}><Icone nom="documents" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />{t("abonnements").toUpperCase()} ({filtres.length})</div>
        {filtres.length === 0 && <div style={{ color: C.muted, fontSize: 12, fontStyle: "italic" }}>Aucun client.</div>}
        {filtres.map(a => {
          const s = statut(a);
          const j = joursRestants(a);
          const act = badgeActivite(a);
          const ops = activite[a.proprietaire_id]?.ops_total || 0;
          const ops7 = activite[a.proprietaire_id]?.ops_7j || 0;
          const deplie = ouvert === a.proprietaire_id;
          return (
            <div key={a.proprietaire_id} style={{ padding: "10px 0", borderBottom: `1px solid ${C.border}` }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
                <div style={{ flex: 1 }}>
                  <div style={{ color: C.text, fontSize: 13, fontWeight: "bold" }}>{a.nom || "—"}</div>
                  <div style={{ color: C.muted, fontSize: 10 }}>{a.email}</div>
                  <div style={{ fontSize: 10, marginTop: 2 }}>
                    {a.created_at && <span style={{ color: C.muted }}>Inscrit le {dateFr(a.created_at)} · </span>}
                    <span style={{ color: C.muted }}>Échéance : {dateFr(a.date_fin)} · </span>
                    <span style={{ color: couleurJours(a), fontWeight: "bold" }}>
                      {estActif(a) ? `${j} jour${j > 1 ? "s" : ""} restant${j > 1 ? "s" : ""}` : `expiré depuis ${-j} j`}
                    </span>
                  </div>
                  {/* Le badge d'activité : est-ce que l'app vit chez lui ? */}
                  {act && (
                    <div style={{ marginTop: 5 }}>
                      <span style={{ background: act.c + "1E", color: act.c, border: `1px solid ${act.c}44`,
                        borderRadius: 999, padding: "2px 9px", fontSize: 10, fontWeight: 600 }}>
                        {act.t}
                      </span>
                      {ops > 0 && (
                        <span style={{ color: C.muted, fontSize: 10, marginLeft: 7 }}>
                          {ops} opération{ops > 1 ? "s" : ""} · {ops7} cette semaine
                        </span>
                      )}
                    </div>
                  )}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  {a.telephone && (
                    <>
                      <button onClick={() => appeler(a.telephone)} title="Appeler" style={{ background: C.green + "22", color: C.green, border: `1px solid ${C.green}44`, padding: "4px 7px", borderRadius: 6, fontSize: 12, cursor: "pointer" }}><Icone nom="appeler" taille={16} /></button>
                      <button onClick={() => relancer(a)} title="Relancer WhatsApp" style={{ background: "#25D36622", color: "#25D366", border: "1px solid #25D36644", padding: "4px 7px", borderRadius: 6, fontSize: 12, cursor: "pointer" }}><Icone nom="whatsapp" taille={16} /></button>
                    </>
                  )}
                  <span style={{ background: s.c + "22", color: s.c, border: `1px solid ${s.c}55`, borderRadius: 12, padding: "2px 8px", fontSize: 10, fontWeight: "bold" }}>{s.t}</span>
                  {/* Onze boutons par client rendaient la liste illisible dès
                      cinq clients. On les range derrière « Gérer ». */}
                  <button onClick={() => setOuvert(o => (o === a.proprietaire_id ? null : a.proprietaire_id))}
                    aria-expanded={deplie} data-puce
                    style={{ background: deplie ? C.surface2 : "transparent", color: C.text,
                      border: `1px solid ${C.border}`, borderRadius: 6, padding: "4px 10px",
                      fontSize: 11, fontWeight: 600, cursor: "pointer" }}>
                    {deplie ? "Fermer" : "Gérer"}
                  </button>
                </div>
              </div>
              {deplie && (<>
              {/* Le plan AVANT la durée : sans ce choix, "+1 mois" mettait tout
                  le monde en Pro, et un client qui venait de payer 25 000 F se
                  retrouvait facturé 5 000 sans que personne ne le voie. */}
              <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
                {[["pro", "Pro", prixPro(a)],
                  ["entreprise", "Entreprise", PLAFOND_MENSUEL]].map(([cle, nom, prix]) => {
                  const actif = planPour(a) === cle;
                  return (
                    <button key={cle}
                      onClick={() => setPlanChoisi(p => ({ ...p, [a.proprietaire_id]: cle }))}
                      style={{
                        flex: 1, padding: "7px 0", borderRadius: 6, fontSize: 12, cursor: "pointer",
                        fontWeight: actif ? "bold" : "normal",
                        background: actif ? C.text + "12" : "transparent",
                        color: actif ? C.text : C.muted,
                        border: `1px solid ${actif ? C.text + "55" : C.border}`,
                      }}>
                      {nom} · {fmt(prix)}
                    </button>
                  );
                })}
              </div>
              <div style={{ display: "flex", gap: 6 }}>
                <button onClick={() => prolonger(a, -1)} title="Retirer un mois (corriger une erreur)"
                  style={{ flex: 1, padding: "7px 0", background: "transparent", color: C.muted, border: `1px solid ${C.border}`, borderRadius: 6, fontSize: 12, fontWeight: "bold", cursor: "pointer" }}>
                  −1 mois
                </button>
                {[1, 3, 6, 12].map(m => (
                  <button key={m} onClick={() => prolonger(a, m)}
                    style={{ flex: 1, padding: "7px 0", background: C.green + "18", color: C.green, border: `1px solid ${C.green}44`, borderRadius: 6, fontSize: 12, fontWeight: "bold", cursor: "pointer" }}>
                    +{m} mois
                  </button>
                ))}
              </div>
              {/* Échéance à la main : pour corriger sans compter en mois. */}
              <div style={{ display: "flex", gap: 6, marginTop: 6, alignItems: "center" }}>
                <input type="date" aria-label="Échéance"
                  value={dateChoisie[a.proprietaire_id] ?? (a.date_fin ? String(a.date_fin).slice(0, 10) : "")}
                  onChange={e => setDateChoisie(d => ({ ...d, [a.proprietaire_id]: e.target.value }))}
                  style={{ flex: 1, padding: "6px 8px", background: C.bg, color: C.text, border: `1px solid ${C.border}`, borderRadius: 6, fontSize: 12 }} />
                <button onClick={() => fixerEcheance(a)}
                  style={{ padding: "7px 12px", background: C.surface2, color: C.text, border: `1px solid ${C.border}`, borderRadius: 6, fontSize: 12, fontWeight: "bold", cursor: "pointer" }}>
                  Fixer
                </button>
              </div>
              {/* Retirer est le geste courant et reste neutre ; supprimer est
                  rare, destructeur, et ne porte le rouge qu'au survol. */}
              <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                <button onClick={() => donnerEssai(a)}
                  title={`Essai gratuit de ${DUREE_ESSAI_JOURS} jours, toutes fonctions`}
                  style={{ flex: 1, padding: "7px 0", background: C.surface2, color: C.text, border: `1px solid ${C.border}`, borderRadius: 6, fontSize: 12, fontWeight: "bold", cursor: "pointer" }}>
                  Essai {DUREE_ESSAI_JOURS} j
                </button>
                <button onClick={() => retirer(a)} data-puce
                  style={{ flex: 1, padding: "7px 0", background: "transparent", color: C.muted, border: `1px solid ${C.border}`, borderRadius: 6, fontSize: 12, cursor: "pointer" }}>
                  Retirer l'abonnement
                </button>
                <button onClick={() => supprimer(a)} data-puce title="Supprimer la fiche"
                  style={{ padding: "7px 10px", background: "transparent", color: C.muted, border: `1px solid ${C.border}`, borderRadius: 6, fontSize: 12, cursor: "pointer", display: "flex", alignItems: "center" }}>
                  <Icone nom="supprimer" taille={15} />
                </button>
              </div>
              </>)}
            </div>
          );
        })}
      </div>
    </div>
  );
}
