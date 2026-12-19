import { useState, useMemo } from "react";
import { C, fmt, heure, todayISO, isoVersFr, R, styleCarte } from "../theme";
import { Icone } from "../icones";
import { supabase } from "../supabase";
import { useBloquerFond } from "../defilement";
import { msgErreur } from "../erreurs";
import ClientSelect from "./ClientSelect";
import { useCouche } from "../couches";

/* ===== FAIRE ENTRER LE CARNET DE CRÉDITS DANS GOLLAM =====

   Demandé le 14 décembre 2026 : les commerçants ont des dettes clients
   contractées AVANT d'installer l'application. Jusqu'ici, une dette ne
   pouvait naître qu'à un seul endroit de tout Gollam — à l'intérieur
   d'une vente (operations.js). Pour enregistrer une vieille dette, il
   fallait donc faire semblant de vendre aujourd'hui, ce qui :

     · retirait du stock une marchandise sortie de la boutique il y a
       trois mois, faussant le stock et donc le réassort ;
     · inscrivait un bénéfice du jour pour une vente de septembre,
       faussant la clôture ;
     · obligeait à retrouver la liste exacte des articles, dont le
       commerçant ne se souvient presque jamais.

   Autrement dit, il n'y avait pas de bonne façon de le faire, et le
   carnet papier restait à côté de l'application. Un commerçant qui tient
   deux carnets finit par n'en tenir qu'un, et c'est le papier.

   Cet écran écrit la FICHE DE CRÉDIT directement, sans vente. Tout ce
   qui vient après fonctionne déjà sans elle : versements, relances
   WhatsApp, solde, suivi client travaillent sur la fiche, pas sur la
   vente d'origine. */

const chiffres = (v) => String(v || "").replace(/[^\d]/g, "");
const nu = (t) => (t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export default function DetteAvant({ boutiqueId, credits = [], clientsConnus = [], monNom = "Patron", onFait, onStatut, onClose }) {
  /* Ce panneau est posé par-dessus l'écran : un geste de retour doit le
     refermer, pas changer d'écran derrière lui en emportant ce qui est en
     train d'être tapé. Voir couches.js. Il n'existe que lorsqu'il est
     ouvert, d'où le `true`. */
  useCouche("dette-avant", true, () => onClose && onClose());
  useBloquerFond(true);
  const [client, setClient] = useState("");
  const [tel, setTel] = useState("");
  const [motif, setMotif] = useState("Ancienne dette (carnet)");
  const [total, setTotal] = useState("");
  const [avance, setAvance] = useState("");
  const [dateOrigine, setDateOrigine] = useState(todayISO());
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState("");
  // Deuxième appui exigé quand ce client a déjà une dette ouverte.
  const [confirme, setConfirme] = useState(false);

  const montantTotal = parseInt(chiffres(total), 10) || 0;
  const montantAvance = parseInt(chiffres(avance), 10) || 0;
  const reste = montantTotal - montantAvance;

  // Ce client a-t-il déjà une dette en cours ? La saisie en double est
  // l'erreur la plus probable ici : on reprend un carnet, on s'interrompt,
  // on recommence, et la même créance est comptée deux fois.
  const dejaOuverte = useMemo(() => {
    const k = nu(client);
    if (!k) return null;
    return credits.find(c => nu(c.client) === k) || null;
  }, [credits, client]);

  const enregistrer = async () => {
    setErreur("");
    const nom = client.trim();
    if (!nom) { setErreur("Mets le nom du client."); return; }
    if (montantTotal <= 0) { setErreur("Mets le montant total de la dette."); return; }
    if (montantAvance > montantTotal) { setErreur("Le montant déjà versé dépasse le total de la dette."); return; }
    if (reste <= 0) { setErreur("Cette dette est déjà soldée : il n'y a rien à enregistrer."); return; }
    if (tel.trim() && chiffres(tel).length < 8) { setErreur("Numéro trop court. Mets-le en entier, par exemple 07 00 00 00 00."); return; }
    if (dateOrigine > todayISO()) { setErreur("La date de la dette ne peut pas être dans le futur."); return; }
    if (dejaOuverte && !confirme) { setConfirme(true); return; }

    setEnCours(true);
    // LA FICHE D'ABORD, LA TRACE ENSUITE.
    //
    // Ordre inverse de celui des versements, et pour une raison précise :
    // la ligne de journal utilise le type « dette_avant », autorisé par la
    // migration 59. Sur une base où elle n'a pas encore été appliquée,
    // cette ligne est refusée. Si on l'écrivait en premier, une base non
    // migrée empêcherait purement et simplement d'enregistrer la dette.
    // La créance est ce qu'il ne faut pas perdre ; la trace se rattrape.
    const { error } = await supabase.from("credits").insert({
      boutique_id: boutiqueId,
      client: nom,
      client_phone: tel.trim() || null,
      article: motif.trim() || "Ancienne dette (carnet)",
      total: montantTotal,
      avance: montantAvance,
      reste_a_payer: reste,
      date: isoVersFr(dateOrigine),
      mode_paiement: "especes",
    });
    if (error) {
      setEnCours(false);
      setErreur(msgErreur(error, "L'enregistrement de la dette"));
      return;
    }

    // Trace au journal : AUCUN montant, AUCUN bénéfice. Elle n'est pas là
    // pour les comptes, mais pour qu'une créance ne puisse pas apparaître
    // de nulle part. Sans elle, un employé inscrit 400 000 F de dette sans
    // laisser de trace datée et signée.
    const { error: errTrace } = await supabase.from("historique").insert({
      boutique_id: boutiqueId,
      heure: heure(),
      date_iso: todayISO(),   // le jour de la SAISIE, pas celui de la dette :
                              // l'historique ne charge que 180 jours, et une
                              // dette plus ancienne y serait invisible.
      texte: `📒 Dette d'avant Gollam : ${nom} · ${fmt(reste)}`,
      type: "dette_avant",
      montant: 0,
      benefice_etabli: 0,
      vendeur_nom: monNom,
      details_facture: {
        client: nom, article: motif.trim(), total: montantTotal,
        reste, type: "Dette d'avant Gollam", date_origine: isoVersFr(dateOrigine),
      },
    });

    setEnCours(false);
    onFait && onFait();
    if (errTrace) {
      onStatut(`⚠️ La dette de ${nom} est bien enregistrée (${fmt(reste)} à récupérer), `
        + `mais la trace au journal n'a pas pu être écrite. Applique la migration 59 dans Supabase.`);
    } else {
      onStatut(`✅ Dette de ${nom} enregistrée : ${fmt(reste)} à récupérer.`);
    }
    onClose();
  };

  const champ = { width: "100%", padding: "10px 12px", background: "var(--surface2)", border: "1px solid var(--border)", borderRadius: 10, color: "var(--text)", fontSize: 13, boxSizing: "border-box", outline: "none" };
  const label = { display: "block", fontSize: 11, color: C.muted, fontWeight: 600, marginBottom: 4 };

  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 200, display: "flex", alignItems: "flex-start", justifyContent: "center", overflowY: "auto", overscrollBehavior: "contain", padding: "calc(16px + var(--marge-haut)) 16px 16px" }}>
      <div onClick={e => e.stopPropagation()} style={{ ...styleCarte(), padding: 18, width: "100%", maxWidth: 460, margin: "auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
          <div style={{ fontSize: 16, fontWeight: "bold", color: C.text }}>Dette d'avant Gollam</div>
          <button onClick={onClose} aria-label="Fermer"
            style={{ width: 40, height: 40, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 10, color: C.text, cursor: "pointer" }}>
            <Icone nom="fermer" taille={16} />
          </button>
        </div>
        <div style={{ fontSize: 12, color: C.muted, marginBottom: 14, lineHeight: 1.5 }}>
          Pour une dette de ton carnet, contractée avant l'application.
          <b style={{ color: C.text }}> Ne touche pas au stock et ne compte ni vente ni bénéfice</b> : la marchandise est déjà sortie.
        </div>

        <div style={{ marginBottom: 10 }}>
          <label style={label}>CLIENT *</label>
          <ClientSelect value={client} onChange={v => { setClient(v); setConfirme(false); }}
            clients={clientsConnus} onPhone={p => !tel && setTel(p)} style={champ} />
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 10 }}>
          <div>
            <label style={label}>TÉLÉPHONE</label>
            <input type="tel" value={tel} onChange={e => setTel(e.target.value)} aria-label="Téléphone"
              placeholder="07 00 00 00 00" style={champ} />
          </div>
          <div>
            <label style={label}>DATE DE LA DETTE</label>
            <input type="date" value={dateOrigine} max={todayISO()} aria-label="Date de la dette"
              onChange={e => setDateOrigine(e.target.value)} style={champ} />
          </div>
        </div>

        <div style={{ marginBottom: 10 }}>
          <label style={label}>POUR QUOI</label>
          <input value={motif} onChange={e => setMotif(e.target.value)} aria-label="Pour quoi"
            placeholder="Ancienne dette (carnet)" style={champ} />
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 10 }}>
          <div>
            <label style={label}>MONTANT TOTAL (F) *</label>
            {/* `type="text"` et non `number` : un champ numérique se vide tout
                seul dès qu'on tape une virgule ou un espace, et le montant
                n'arrive jamais jusqu'à l'application. */}
            <input type="text" inputMode="numeric" value={total} aria-label="Montant total"
              onChange={e => setTotal(e.target.value)} placeholder="0" style={champ} />
          </div>
          <div>
            <label style={label}>DÉJÀ VERSÉ (F)</label>
            <input type="text" inputMode="numeric" value={avance} aria-label="Déjà versé"
              onChange={e => setAvance(e.target.value)} placeholder="0" style={champ} />
          </div>
        </div>

        {montantTotal > 0 && (
          <div style={{ background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 10, padding: 10, marginBottom: 10, display: "flex", justifyContent: "space-between", fontSize: 13 }}>
            <span style={{ color: C.muted }}>Reste à récupérer</span>
            <span style={{ color: reste > 0 ? C.red : C.muted, fontWeight: "bold" }}>{fmt(Math.max(0, reste))}</span>
          </div>
        )}

        {dejaOuverte && (
          <div style={{ background: C.yellow + "18", border: `1px solid ${C.yellow}55`, borderRadius: 10, padding: 10, marginBottom: 10, fontSize: 12, color: C.text, lineHeight: 1.45 }}>
            <b>{dejaOuverte.client}</b> a déjà une dette en cours de {fmt(dejaOuverte.reste_a_payer)} ({dejaOuverte.article}).
            {confirme
              ? <div style={{ marginTop: 6, color: C.yellow, fontWeight: 600 }}>Appuie encore sur « Enregistrer » pour en ajouter une deuxième.</div>
              : <div style={{ marginTop: 6, color: C.muted }}>S'il s'agit de la même créance, ferme cette fenêtre : elle est déjà dans Gollam.</div>}
          </div>
        )}

        {erreur && <div style={{ color: C.red, fontSize: 12, marginBottom: 10 }}>{erreur}</div>}

        <button onClick={enregistrer} disabled={enCours}
          style={{ width: "100%", padding: 12, background: enCours ? C.muted : C.green, color: C.bg, border: "none", borderRadius: R.bouton, fontWeight: "bold", fontSize: 14, cursor: enCours ? "not-allowed" : "pointer" }}>
          {enCours ? "⏳ Enregistrement..." : "Enregistrer la dette"}
        </button>
      </div>
    </div>
  );
}
