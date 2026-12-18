import React from "react";
import { C, fmt, envoyerWhatsApp, styleCarte } from "../theme";
import { Icone } from "../icones";
import { nettoyer, messageErreur, rechargerApp } from "../codes";
import { supabase } from "../supabase";
import { ADMIN_WHATSAPP, PAIEMENT_INFOS } from "../config";
import {
  prixMensuel, prixAnnuel, economieAnnuelle,
  plafondMensuel, prixParBoutique, tarifConnu, HISTORIQUE_GRATUIT_JOURS, planRequis,
  LIMITES,
} from "../plans";

// Écran d'offre, affiché à la fin de l'essai.
//
// Ce n'est PAS un mur. Au 31e jour le commerçant bascule en gratuit : l'app
// continue de marcher, mais il perd les bénéfices qu'il consultait tous les
// matins. Perdre fait beaucoup plus mal que ne jamais avoir eu — et même s'il
// ne paie pas aujourd'hui, il reste, ses données s'accumulent, il en parle
// autour de lui. Un mur, lui, fait perdre le client définitivement.
//
// Les trois offres sont toujours montrées ensemble. Seul, un prix est un
// montant ; à côté de deux autres, c'est un choix. Le cerveau compare, il
// n'évalue pas dans le vide.
export default function Paywall({
  abonnement, nomBoutique, email, stats, onDeconnexion,
  boutiquesEmploye = [], onAllerBoutique, onContinuerGratuit,
  nbBoutiques = 1, consultation = false,
}) {
  /* Aucun prix n'est affiché dans une devise pour laquelle aucun tarif n'a
     été décidé : l'app propose 22 pays, et annoncer « 5 000 » suivi du
     symbole local donnait moins d'un euro en Guinée et des centaines au
     Ghana. Mieux vaut inviter à nous écrire qu'annoncer un tarif qu'on ne
     peut ni tenir ni encaisser dans ce pays. */
  const prixEtabli = tarifConnu();

  /* LE CODE D'ACTIVATION. Le commerçant paie comme il veut, puis tape son
     code : l'abonnement s'ouvre tout seul, la nuit comme le dimanche.
     Tout le contrôle est fait par la base (fonction utiliser_code) : l'app
     ne décide rien, elle ne fait que transmettre et afficher. C'est
     indispensable — tout ce qui est décidé ici serait contournable depuis
     la console du navigateur. */
  const [code, setCode] = React.useState("");
  const [codeEnCours, setCodeEnCours] = React.useState(false);
  const [codeMsg, setCodeMsg] = React.useState(null); // { ok, texte }

  const activerParCode = async () => {
    const propre = nettoyer(code);
    if (!propre) { setCodeMsg({ ok: false, texte: "Entre ton code d'activation." }); return; }

    setCodeEnCours(true);
    setCodeMsg(null);
    const { data, error } = await supabase.rpc("utiliser_code", { p_code: propre });
    setCodeEnCours(false);

    if (error) { setCodeMsg({ ok: false, texte: messageErreur("reseau") }); return; }
    if (!data?.ok) { setCodeMsg({ ok: false, texte: messageErreur(data?.erreur) }); return; }

    setCode("");
    setCodeMsg({ ok: true, texte: `✅ C'est bon ! ${data.jours} jours ajoutés. L'application s'ouvre…` });
    /* On recharge nous-mêmes plutôt que de demander au commerçant de le
       faire : il vient de payer, il ne doit pas avoir une manœuvre à
       comprendre. Le délai laisse le temps de lire le message. */
    setTimeout(rechargerApp, 1600);
  };
  const mensuel = prixMensuel(nbBoutiques, undefined, "pro");
  const annuel = prixAnnuel(nbBoutiques, undefined, "pro");
  const plafond = plafondMensuel();
  /* Le Pro s'arrête à 4 boutiques : au-delà il ne suffit plus, et c'est
     l'Entreprise qu'il faut. La phrase du plafond se dit à ce moment-là.
     (Elle se déclenchait sur « mensuel >= plafond », devenu impossible
     depuis que le Pro plafonne à 20 000 F : elle ne se serait plus jamais
     affichée.) */
  const auPlafond = prixEtabli && planRequis(nbBoutiques) === "entreprise";

  /* LE MESSAGE PORTE LE PLAN DEMANDÉ. Les deux boutons — « Prendre
     l'abonnement Pro » et, sous l'Entreprise, « Parler à quelqu'un » —
     envoyaient le MÊME message, avec le prix du Pro. Le commerçant
     lisait 25 000 F sur la carte Entreprise, cliquait, et le patron
     recevait une demande chiffrée à 5 000 F. Il devait alors annoncer
     cinq fois le prix lu : céder 20 000 F par mois, ou passer pour
     quelqu'un qui change ses prix. */
  const demander = (formule, plan = "pro") => {
    const estAnnuel = formule === "an";
    const montant = estAnnuel
      ? prixAnnuel(nbBoutiques, undefined, plan)
      : prixMensuel(nbBoutiques, undefined, plan);
    envoyerWhatsApp(ADMIN_WHATSAPP,
      `Bonjour,\n\n` +
      `Je souhaite m'abonner a Gollam.\n` +
      `Boutique : ${nomBoutique || "—"}\n` +
      `Email : ${email || "—"}\n` +
      `Nombre de boutiques : ${nbBoutiques}\n` +
      `Plan : ${plan === "entreprise" ? "Entreprise" : "Pro"}\n` +
      `Formule : ${estAnnuel ? "Annuelle (12 mois, 2 offerts)" : "Mensuelle"}\n` +
      `Montant : ${fmt(montant)}${estAnnuel ? "/an" : "/mois"}\n\n` +
      `J'ai effectue / je vais effectuer le paiement par Mobile Money.`);
  };

  const aDesDonnees = stats && stats.boutiques > 0;
  const finEssai = abonnement?.plan === "essai";
  // consultation = le commerçant est venu voir les offres de lui-même, depuis
  // un onglet verrouillé. Lui annoncer que son essai est terminé serait faux.
  const titre = consultation ? "Les offres Gollam"
    : finEssai ? "Ton essai est terminé" : "Ton abonnement a expiré";
  const sousTitre = consultation
    ? "Tes ventes, ton stock et tes crédits restent gratuits et illimités. L'abonnement ouvre ce que tu ne vois pas encore."
    : "Tu peux continuer gratuitement — tes ventes et ton stock restent illimités. Seuls tes bénéfices et tes statistiques sont en pause.";

  const Ligne = ({ ok, children }) => (
    <div style={{ display: "flex", gap: 7, alignItems: "flex-start", marginBottom: 3 }}>
      <span style={{ color: ok ? C.green : C.muted, fontSize: 12, lineHeight: "18px", flexShrink: 0 }}>
        {ok ? <Icone nom="valide" taille={14} /> : "—"}
      </span>
      <span style={{ color: ok ? C.text : C.muted, fontSize: 12, lineHeight: "18px" }}>{children}</span>
    </div>
  );

  return (
    <div style={{ background: C.bg, minHeight: "100dvh", padding: "28px 16px 32px" }}>
      <div style={{ width: "100%", maxWidth: 420, margin: "0 auto" }}>

        <div style={{ textAlign: "center", marginBottom: 22 }}>
          <div style={{ fontSize: 20, fontWeight: "bold", color: C.text }}>
            {titre}
          </div>
          <div style={{ fontSize: 13, color: C.muted, marginTop: 6, lineHeight: 1.6 }}>
            {sousTitre}
          </div>
        </div>

        {/* Ce qu'il a déjà construit ici. Ce n'est pas une menace : ses données
            lui restent. C'est le rappel de ce qu'il perdrait en recommençant
            ailleurs — son vrai coût de départ. */}
        {aDesDonnees && (
          <div style={{ ...styleCarte(), padding: 16, marginBottom: 18 }}>
            <div style={{ color: C.muted, fontWeight: "bold", fontSize: 11, letterSpacing: 0.6, marginBottom: 12 }}>
              TON TRAVAIL EST EN SÉCURITÉ
            </div>
            <div style={{ display: "flex", justifyContent: "space-around", textAlign: "center" }}>
              <div>
                <div style={{ fontSize: 22, fontWeight: "bold", color: C.text }}>{stats.boutiques}</div>
                <div style={{ fontSize: 11, color: C.muted }}>boutique{stats.boutiques > 1 ? "s" : ""}</div>
              </div>
              {stats.produits > 0 && (
                <div>
                  <div style={{ fontSize: 22, fontWeight: "bold", color: C.text }}>{stats.produits}</div>
                  <div style={{ fontSize: 11, color: C.muted }}>produits</div>
                </div>
              )}
              {stats.ventes > 0 && (
                <div>
                  <div style={{ fontSize: 22, fontWeight: "bold", color: C.text }}>{stats.ventes}</div>
                  <div style={{ fontSize: 11, color: C.muted }}>ventes</div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ————— GRATUIT ————— */}
        <div style={{ ...styleCarte(), padding: 18, marginBottom: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 12 }}>
            <span style={{ fontSize: 14, fontWeight: "bold", color: C.text }}>Gratuit</span>
            <span style={{ fontSize: 20, fontWeight: "bold", color: C.text }}>0 F</span>
          </div>
          <Ligne ok>Ventes et produits illimités</Ligne>
          <Ligne ok>Stock, entrées, sorties</Ligne>
          <Ligne ok>Crédits clients</Ligne>
          <Ligne ok>Sauvegarde et export</Ligne>
          <Ligne>Bénéfices et statistiques</Ligne>
          <Ligne>Historique au-delà de {HISTORIQUE_GRATUIT_JOURS} jours</Ligne>
          <Ligne>Un seul utilisateur</Ligne>
          {onContinuerGratuit && (
            <button onClick={onContinuerGratuit}
              style={{ width: "100%", marginTop: 14, padding: 11, background: "transparent", color: C.text, border: `1px solid ${C.border}`, borderRadius: 10, fontWeight: "bold", fontSize: 13, cursor: "pointer" }}>
              {consultation ? "Retour à l'application" : "Continuer gratuitement"}
            </button>
          )}
        </div>

        {!prixEtabli ? (
          /* Pays sans tarif décidé. On ne devine pas un montant : afficher
             « 5 000 » suivi du symbole local donnerait moins d'un euro en
             Guinée et des centaines au Ghana. Et nous n'avons de toute façon
             pas encore de moyen d'y encaisser. */
          <div style={{ ...styleCarte(), padding: 20, marginBottom: 18, textAlign: "center" }}>
            <div style={{ fontSize: 15, fontWeight: "bold", color: C.text, marginBottom: 6 }}>
              Gollam arrive dans ton pays
            </div>
            <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.7, marginBottom: 16 }}>
              Le tarif chez toi n'est pas encore fixé, et nous voulons te donner
              un prix juste dans ta monnaie — pas un chiffre au hasard.
              Écris-nous : on te répond avec le prix et la façon de payer.
            </div>
            <button onClick={() => demander("mois")}
              style={{ width: "100%", padding: 13, background: C.green, color: "#fff", border: "none", borderRadius: 10, fontWeight: "bold", fontSize: 14, cursor: "pointer" }}>
              Nous écrire sur WhatsApp
            </button>
          </div>
        ) : (<>
        {/* ————— PRO — l'offre mise en avant ————— */}
        <div style={{ background: C.surface, borderRadius: 14, border: `1px solid ${C.green}66`, padding: 20, marginBottom: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
            <span style={{ fontSize: 14, fontWeight: "bold", color: C.text }}>Pro</span>
            {!auPlafond && (
              <span style={{ fontSize: 11, fontWeight: "bold", color: C.green, background: C.green + "1A", padding: "3px 8px", borderRadius: 999 }}>
                RECOMMANDÉ
              </span>
            )}
          </div>

          <div style={{ marginBottom: 2 }}>
            <span style={{ fontSize: 34, fontWeight: "bold", color: C.text }}>{fmt(mensuel)}</span>
            <span style={{ color: C.muted, fontSize: 13 }}> / mois</span>
          </div>
          {/* Il y avait ici « soit 167 F par jour ». Retiré à la demande du
             patron le 9 déc. 2026, et il a raison : juste sous un grand
             « 5 000 F », un second montant oblige à faire le calcul pour
             réconcilier les deux, et découper un prix déjà petit revient à
             s'en excuser. Pire, ça laisse croire qu'on peut payer au jour —
             ce qui n'existe pas. La comparaison plus bas fait le travail
             bien mieux : elle compare à une PERTE réelle, pas à une
             fraction de soi-même. */}
          <div style={{ fontSize: 12, color: C.muted, marginBottom: 14 }}>
            {/* NE JAMAIS ANNONCER UN NOMBRE DE BOUTIQUES QUE CE PLAN NE
                SERT PAS. Avec 12 boutiques, cette ligne disait « 12
                boutiques » sous le prix du Pro : le commerçant lisait que
                ses 12 boutiques tenaient dans ce tarif, alors que le Pro
                s'arrête à 4. Il faut dire la limite, pas son chiffre. */}
            par mois{auPlafond
              ? ` · ${LIMITES.pro.boutiques} boutiques au maximum`
              : nbBoutiques > 1 ? ` · ${nbBoutiques} boutiques` : ""}
          </div>

          <Ligne ok><b>Tes bénéfices et tes marges</b></Ligne>
          <Ligne ok>Statistiques et historique complet</Ligne>
          <Ligne ok>Qui te doit, et depuis quand</Ligne>
          <Ligne ok>Clôture de caisse</Ligne>
          <Ligne ok>Documents, fournisseurs, inventaire</Ligne>
          <Ligne ok>Jusqu'à 5 utilisateurs</Ligne>

          <div onClick={() => demander("an")}
            style={{ cursor: "pointer", background: C.green + "14", borderRadius: 10, padding: "10px 12px", margin: "14px 0 12px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <div>
              <div style={{ fontSize: 13, fontWeight: "bold", color: C.text }}>12 mois = {fmt(annuel)}</div>
              {/* En francs, jamais en pourcentage : un montant se ressent. */}
              <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>
                2 mois offerts · tu économises {fmt(economieAnnuelle(nbBoutiques))}
              </div>
            </div>
            <span style={{ fontSize: 12, fontWeight: "bold", color: C.green, whiteSpace: "nowrap" }}>Choisir ›</span>
          </div>

          <button onClick={() => demander("mois")}
            style={{ width: "100%", padding: 13, background: C.green, color: "#fff", border: "none", borderRadius: 10, fontWeight: "bold", fontSize: 14, cursor: "pointer" }}>
            Prendre l'abonnement Pro
          </button>
        </div>

        {/* ————— ENTREPRISE ————— */}
        <div style={{ ...styleCarte(), padding: 18, marginBottom: 18 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 2 }}>
            <span style={{ display: "flex", alignItems: "center", gap: 7 }}>
              <span style={{ fontSize: 14, fontWeight: "bold", color: C.text }}>Entreprise</span>
              {/* Au-delà de 4 boutiques, c'est le seul plan qui convient :
                  le dire ici évite au commerçant de choisir le mauvais. */}
              {auPlafond && (
                <span style={{ fontSize: 11, fontWeight: "bold", color: C.green, background: C.green + "1A", padding: "3px 8px", borderRadius: 999 }}>
                  RECOMMANDÉ
                </span>
              )}
            </span>
            <span style={{ fontSize: 20, fontWeight: "bold", color: C.text }}>{fmt(plafond)}</span>
          </div>
          <div style={{ fontSize: 12, color: C.muted, marginBottom: 14 }}>
            par mois · boutiques illimitées
          </div>
          <Ligne ok>Tout le plan Pro</Ligne>
          <Ligne ok>Transferts entre boutiques</Ligne>
          <Ligne ok><b>Journal : qui a fait quoi</b></Ligne>
          <Ligne ok>Masquer les bénéfices aux vendeurs</Ligne>
          <Ligne ok>Import Excel du stock</Ligne>
          <Ligne ok>Utilisateurs illimités</Ligne>
          <button onClick={() => demander("mois", "entreprise")}
            style={{ width: "100%", marginTop: 14, padding: 11, background: "transparent", color: C.text, border: `1px solid ${C.border}`, borderRadius: 10, fontWeight: "bold", fontSize: 13, cursor: "pointer" }}>
            Parler à quelqu'un
          </button>
        </div>
        </>)}

        {/* Le prix se compare à ce que coûte le désordre, pas à une dépense. */}
        <div style={{ fontSize: 12, color: C.muted, textAlign: "center", lineHeight: 1.7, marginBottom: 18, padding: "0 6px" }}>
          {auPlafond
            ? `${fmt(prixParBoutique())} par boutique, et jamais plus de ${fmt(plafond)} par mois quel que soit leur nombre.`
            /* Comparaison dite en MOIS des deux côtés. En la formulant au
               jour (« 2 000 F contre 167 F »), on redécoupait le prix — ce
               que le patron a justement fait retirer plus haut. En mois,
               l'écart saute aux yeux : 60 000 contre 5 000, douze fois.
               Les montants de gauche sont en francs CFA ; la phrase ne
               s'affiche que si un tarif existe, et les seuls posés sont XOF
               et XAF, de parité identique. Toute nouvelle devise devra la
               reprendre. */
            : `Un vendeur qui te prend 2 000 F par jour te coûte 60 000 F par mois. Gollam te coûte ${fmt(mensuel)}.`}
        </div>

        <div style={{ ...styleCarte(), padding: 16, marginBottom: 14 }}>
          <div style={{ color: C.muted, fontWeight: "bold", fontSize: 11, letterSpacing: 0.6, marginBottom: 8 }}>
            PAYER PAR MOBILE MONEY
          </div>
          <div style={{ fontSize: 13, color: C.text, lineHeight: 1.8 }}>
            Wave : <b>{PAIEMENT_INFOS.wave}</b><br />
            Orange Money : <b>{PAIEMENT_INFOS.orange}</b>
          </div>
          <div style={{ fontSize: 11, color: C.muted, marginTop: 8 }}>
            Envoie le montant, puis clique sur l'offre choisie pour confirmer.
          </div>
        </div>

        {/* ————— LE CODE D'ACTIVATION —————
            Placé juste après les numéros de paiement, parce que c'est là
            qu'on arrive après avoir payé. */}
        <div style={{ ...styleCarte(), padding: 16, marginBottom: 14 }}>
          <div style={{ color: C.muted, fontWeight: "bold", fontSize: 11, letterSpacing: 0.6, marginBottom: 8 }}>
            J'AI UN CODE D'ACTIVATION
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <input
              value={code}
              onChange={e => { setCode(e.target.value); setCodeMsg(null); }}
              onKeyDown={e => { if (e.key === "Enter") activerParCode(); }}
              placeholder="GLM-XXXX-XXXX"
              aria-label="Code d'activation"
              autoCapitalize="characters" autoCorrect="off" spellCheck={false}
              style={{ flex: 1, minWidth: 0, padding: "11px 12px", background: C.bg,
                border: `1px solid ${C.border}`, borderRadius: 10, color: C.text,
                fontSize: 15, letterSpacing: 1, boxSizing: "border-box" }} />
            <button onClick={activerParCode} disabled={codeEnCours}
              style={{ flexShrink: 0, minHeight: 44, padding: "0 16px", background: C.green,
                color: "#fff", border: "none", borderRadius: 10, fontWeight: "bold",
                fontSize: 13, cursor: "pointer" }}>
              {codeEnCours ? "..." : "Activer"}
            </button>
          </div>
          {codeMsg && (
            <div role="status" style={{ marginTop: 8, fontSize: 12, lineHeight: 1.6,
              color: codeMsg.ok ? C.green : C.red }}>
              {codeMsg.texte}
            </div>
          )}
          <div style={{ fontSize: 11, color: C.muted, marginTop: 8 }}>
            Tu peux l'écrire en minuscules, avec ou sans les tirets.
          </div>
        </div>

        {boutiquesEmploye.length > 0 && onAllerBoutique && (
          <div style={{ marginBottom: 10, paddingTop: 10, borderTop: `1px solid ${C.border}` }}>
            <div style={{ color: C.muted, fontSize: 11, marginBottom: 6 }}>
              Tu peux continuer à travailler là où tu es employé :
            </div>
            {boutiquesEmploye.map(b => (
              <button key={b.id} onClick={() => onAllerBoutique(b)}
                style={{ width: "100%", padding: 11, marginBottom: 6, background: C.blue + "18", color: C.blue, border: `1px solid ${C.blue}44`, borderRadius: 10, fontWeight: "bold", fontSize: 13, cursor: "pointer" }}>
                Aller à {b.nom}
              </button>
            ))}
          </div>
        )}

        <button onClick={onDeconnexion}
          style={{ width: "100%", padding: 10, background: "transparent", color: C.muted, border: `1px solid ${C.border}`, borderRadius: 10, fontSize: 13, cursor: "pointer" }}>
          Se déconnecter
        </button>
      </div>
    </div>
  );
}
