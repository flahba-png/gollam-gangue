import { useState, useMemo } from "react";
import { C, today, heure, todayISO , styleCarte} from "../theme";
import { Icone } from "../icones";
import { t } from "../i18n";
import { supabase } from "../supabase";
import { trouverArticleParNom } from "../articleParNom";
import { partagerDocumentImage, PAS_DE_PARTAGE } from "../imageDocument";
import { bonDeTransfert, messageTransfert } from "../bonTransfert";
import { envoyerWhatsApp } from "../theme";
import ProduitSelect from "./ProduitSelect";
import { lignesDuGroupe } from "../catalogue";
import ChoixLigne from "./ChoixLigne";
import { receptionsEnAttente } from "../transferts";
/* Les mêmes écritures protégées que la vente : elles relisent le stock
   et verrouillent la ligne pendant qu'elles écrivent. Voir le long
   commentaire de `envoyer` ci-dessous. */
import { retirerDuStock, rendreAuStock } from "../operations";

// Enregistre un mouvement de stock dans l'historique d'un lieu.
// `details` = { sens, produit_nom, qte } pour permettre une réintégration
// EXACTE du stock si le mouvement est supprimé plus tard (sens: "sortie"
// = stock retiré de ce lieu ; "entree" = stock ajouté à ce lieu).
const logMouvement = (boutiqueId, texte, details = null) =>
  supabase.from("historique").insert({
    boutique_id: boutiqueId, heure: heure(), date_iso: todayISO(),
    texte, type: "transfert", montant: 0, benefice_etabli: 0,
    details_facture: details ? { type: "transfert", ...details } : null,
  });

/* TOUTES LES BOUTIQUES D'UN COUP.

   Cet écran répondait « Choisis une boutique précise » en vue globale, alors
   que les transferts étaient DÉJÀ lus pour tout le propriétaire : la donnée
   était là, seul l'affichage refusait. Un patron ne pouvait pas voir, d'un
   coup d'œil, tout ce qui circulait entre ses lieux.

   EN GLOBAL ON LIT, ON N'ÉCRIT PAS : envoyer part d'une boutique précise, et
   réceptionner se fait dans celle qui reçoit. */
export default function Transferts({ produits = [], boutiques = [], active, proprietaireId, transferts = [], vueGlobale = false, onRefresh, onStatut }) {
  const [produitId, setProduitId] = useState("");
  /* Quand un nom couvre plusieurs lignes (même nom, marques différentes),
     on garde les candidates le temps que le patron tranche. */
  const [candidats, setCandidats] = useState([]);
  const [destId, setDestId] = useState("");
  const [quantite, setQuantite] = useState("1");
  const [enCours, setEnCours] = useState(false);

  /* ─── CHOISIR L'ARTICLE À TRANSFÉRER ───
     30 décembre 2026. « Quand on veut choisir les articles, c'est
     l'ancienne manière qui sort, la liste déroulante. Or on a passé de là. »

     C'était vrai : cet écran gardait un <select> avec tous les articles,
     impossible à parcourir au-delà de quelques dizaines de références, et
     dont deux lignes de même nom s'affichaient à l'identique. Il porte
     maintenant le même sélecteur que la vente et le stock — recherche,
     voix, photos.

     MAIS ce sélecteur regroupe par NOM, et un transfert retire du stock à
     une LIGNE. Prendre la première ferait partir l'huile Total quand le
     patron voulait l'Elf. Quand le nom couvre plusieurs lignes, on lui
     demande laquelle — on ne devine pas. */
  const transferables = useMemo(
    () => (produits || []).filter(p => (p.stock || 0) > 0), [produits]);

  const choisirGroupe = (g) => {
    setCandidats([]);
    if (!g) { setProduitId(""); return; }
    const lignes = lignesDuGroupe(g, transferables);
    if (lignes.length <= 1) { setProduitId(lignes[0]?.id || g.id || ""); return; }
    /* Plusieurs marques sous le même nom : rien n'est choisi tant qu'il
       n'a pas tranché. */
    setProduitId("");
    setCandidats(lignes);
  };

  const autresLieux = boutiques.filter(b => b.id !== active?.id);
  const produitSel = produits.find(p => String(p.id) === String(produitId));

  const nomLieu = (id) => boutiques.find(b => b.id === id)?.nom || "?";

  // Transferts concernant la boutique active
  /* En global : tout ce qui attend, et tout ce qui a circulé — quelle que
     soit la boutique. Sinon, le point de vue d'une boutique précise. */
  /* 30 déc. 2026 — ce filtre vivait ici, et la pastille de l'onglet
     comptait de son côté sans regarder la vue : en vue globale, l'écran
     listait les transferts de toutes les boutiques pendant que la cloche
     n'en comptait qu'une. De la marchandise dormait sans alerte. La
     règle est maintenant dans `src/transferts.js`, lue par les deux. */
  const recusEnAttente = receptionsEnAttente(transferts,
    { boutiqueId: active?.id, vueGlobale });
  const envoyes = vueGlobale
    ? transferts.slice(0, 20)
    : transferts.filter(t => t.source_id === active?.id).slice(0, 10);

  // Envoyer un transfert : déduit le stock de la source immédiatement
  const envoyer = async () => {
    if (!produitSel || !destId) { onStatut("⚠️ Choisis un produit et une destination."); return; }
    const qte = parseInt(quantite) || 0;
    if (qte <= 0) { onStatut("⚠️ Quantité invalide."); return; }
    if (qte > (produitSel.stock || 0)) { onStatut(`⚠️ Stock insuffisant (${produitSel.stock} u).`); return; }

    setEnCours(true);
    /* Le stock sort de la boutique source AVANT que le transfert existe. Si
       l'un des deux rate sans qu'on le dise, la marchandise disparaît : sortie
       d'ici, jamais arrivée là-bas, et aucune ligne pour l'expliquer.

       30 DÉCEMBRE 2026 — DEUX TÉLÉPHONES SUR LE MÊME ARTICLE.
       Cette ligne écrivait `produitSel.stock - qte`, à partir du stock lu au
       moment de l'affichage. Dans ses trois boutiques vivantes il y a deux à
       trois employés : si un vendeur vend le même article pendant que le
       patron le transfère, la seconde écriture écrase la première et le
       stock devient faux — sans un mot.

       `retirerDuStock` est le chemin que la vente utilise depuis toujours :
       il RELIT le stock, refuse s'il manque, et n'écrit que si la ligne n'a
       pas bougé entre-temps (`.eq("stock", actuel)`), avec cinq tentatives.
       Le contrôle de quantité au-dessus reste : il répond tout de suite, sur
       ce que le patron voit, au lieu d'attendre un aller-retour. */
    const sortie = await retirerDuStock(produitSel.id, qte);
    if (!sortie.ok) {
      setEnCours(false);
      onStatut(`❌ Le transfert n'a pas pu partir (${sortie.err}). Rien n'a changé, recommence.`);
      return;
    }
    const { error: errTransfert } = await supabase.from("transferts").insert({
      // Le propriétaire de la BOUTIQUE, pas celui qui tape. Un gérant qui
      // s'inscrivait lui-même ici rendait le transfert invisible au patron.
      proprietaire_id: active?.proprietaire_id || proprietaireId,
      source_id: active.id,
      dest_id: destId,
      produit_nom: produitSel.nom,
      prix_achat: produitSel.prix_achat || 0,
      prix_vente: produitSel.prix_vente || 0,
      quantite: qte,
      statut: "en_attente",
      date_envoi: today(),
    });
    if (errTransfert) {
      /* On remet le stock comme on l'a trouvé : sans ça, les articles
         seraient sortis du stock sans aucun transfert pour le justifier.

         On REND la quantité au lieu de réécrire la valeur d'avant : si une
         vente est passée entre les deux, réécrire `produitSel.stock`
         ressusciterait les unités vendues. On défait notre geste, pas celui
         des autres. */
      await rendreAuStock(produitSel.id, qte);
      setEnCours(false);
      onStatut(`❌ Le transfert n'a pas pu être créé (${errTransfert.message}). Le stock a été remis comme avant.`);
      onRefresh();
      return;
    }
    const { error: errJournal } = await logMouvement(active.id, `📤 Sortie ${qte}x ${produitSel.nom} → ${nomLieu(destId)}`, { sens: "sortie", produit_nom: produitSel.nom, qte });
    setEnCours(false);
    setProduitId(""); setDestId(""); setQuantite("1");
    // Sinon le panneau « plusieurs marques » du transfert précédent
    // resterait ouvert au-dessus d'un formulaire vide.
    setCandidats([]);
    onStatut(`✅ Transfert envoyé vers ${nomLieu(destId)} (en attente de réception).`
      + (errJournal ? " ⚠️ Il n'apparaîtra pas dans l'historique : la ligne du journal n'a pas pu être écrite." : ""));
    onRefresh();
  };

  // Valider la réception : ajoute le stock à la destination
  /* ─── LE BON DE TRANSFERT ───
     30 décembre 2026. Le transfert était le seul mouvement de marchandise
     sans papier. Celui qui transporte les cartons n'avait rien à montrer,
     et rien à faire pointer à l'arrivée.

     Le bon porte en rouge, en haut, l'état du transfert : tant que la
     réception n'est pas validée, il atteste ce qui est PARTI, pas ce qui
     est ARRIVÉ. Sans ça, le papier du départ se présenterait comme un
     reçu — et on chercherait une marchandise que personne n'a validée.

     Sans numéro WhatsApp : le bon peut aller au transporteur, au gérant
     qui reçoit, ou rester sur le téléphone pour être imprimé. */
  const sortirLeBon = async (tr) => {
    const bon = bonDeTransfert(tr, nomLieu);
    if (!bon) return;
    const msg = messageTransfert(tr, nomLieu);
    const partage = await partagerDocumentImage(bon, active, msg, onStatut);
    if (partage === PAS_DE_PARTAGE) envoyerWhatsApp("", msg);
  };

  const valider = async (t) => {
    /* ON NE CRÉE PAS UN ARTICLE PARCE QU'ON N'A PAS SU LE LIRE.
       Avant, une recherche ambiguë (deux articles du même nom à
       l'arrivée) renvoyait « rien trouvé », et le transfert INSÉRAIT une
       troisième ligne du même nom — aggravant le doublon qui avait causé
       la panne. Voir src/articleParNom.js. */
    const recherche = await trouverArticleParNom(t.dest_id, t.produit_nom);
    if (recherche.erreur) {
      onStatut(`❌ Le catalogue de ${nomLieu(t.dest_id)} n'a pas répondu (${recherche.erreur}). Le transfert reste en attente, réessaie.`);
      return;
    }
    if (recherche.plusieurs) {
      onStatut(`❌ Deux articles de ${nomLieu(t.dest_id)} portent le nom « ${t.produit_nom} » : impossible de savoir lequel doit recevoir les ${t.quantite}. `
        + `Corrige le catalogue (garde une seule ligne), puis valide ce transfert — il reste en attente.`);
      return;
    }
    const existant = recherche.produit;

    /* Une addition ne peut pas passer sous zéro, mais elle peut se PERDRE :
       écrite à partir du stock lu à l'affichage, elle efface la vente que
       le vendeur vient d'enregistrer. `rendreAuStock` relit et verrouille,
       donc les deux gestes s'additionnent au lieu de s'écraser. */
    let errEntreeMsg = null;
    if (existant) {
      const entree = await rendreAuStock(existant.id, t.quantite);
      if (!entree.ok) errEntreeMsg = entree.err;
    } else {
      const { error } = await supabase.from("produits").insert({
        boutique_id: t.dest_id, nom: t.produit_nom,
        prix_achat: t.prix_achat, prix_vente: t.prix_vente, stock: t.quantite,
      });
      if (error) errEntreeMsg = error.message;
    }
    if (errEntreeMsg) {
      onStatut(`❌ Le stock n'a pas pu être ajouté (${errEntreeMsg}). Le transfert reste en attente, réessaie.`);
      return;
    }
    // Si ce marquage rate, le transfert resterait « en attente » alors que le
    // stock est déjà entré : le valider une deuxième fois doublerait le stock.
    const { error: errStatut } = await supabase.from("transferts").update({ statut: "recu" }).eq("id", t.id);
    if (errStatut) {
      onStatut(`⚠️ Les ${t.quantite}x ${t.produit_nom} sont bien entrés en stock, MAIS le transfert est resté `
        + `« en attente » (${errStatut.message}). NE LE VALIDE PAS une deuxième fois, le stock serait compté en double.`);
      onRefresh();
      return;
    }
    const { error: errJournal } = await logMouvement(t.dest_id, `📥 Entrée ${t.quantite}x ${t.produit_nom} ← ${nomLieu(t.source_id)}`, { sens: "entree", produit_nom: t.produit_nom, qte: t.quantite });
    onStatut(`✅ ${t.quantite}x ${t.produit_nom} reçu et ajouté au stock.`
      + (errJournal ? " ⚠️ L'entrée n'apparaîtra pas dans l'historique : la ligne du journal n'a pas pu être écrite." : ""));
    onRefresh();
  };

  // Refuser : on rend le stock à la source
  const refuser = async (t) => {
    if (!confirm(`Refuser le transfert de ${t.quantite}x ${t.produit_nom} ? Le stock sera rendu à l'expéditeur.`)) return;
    const rechercheSource = await trouverArticleParNom(t.source_id, t.produit_nom);
    if (rechercheSource.erreur) {
      onStatut(`❌ Le catalogue de ${nomLieu(t.source_id)} n'a pas répondu (${rechercheSource.erreur}). Le transfert reste en attente, réessaie.`);
      return;
    }
    if (rechercheSource.plusieurs) {
      onStatut(`❌ Deux articles de ${nomLieu(t.source_id)} portent le nom « ${t.produit_nom} » : impossible de savoir auquel rendre les ${t.quantite}. `
        + `Corrige le catalogue, puis refuse ce transfert — il reste en attente.`);
      return;
    }
    const source = rechercheSource.produit;
    // Même protection qu'à la réception : on ajoute, on n'écrase pas.
    let errRetourMsg = null;
    if (source) {
      const retour = await rendreAuStock(source.id, t.quantite);
      if (!retour.ok) errRetourMsg = retour.err;
    } else {
      const { error } = await supabase.from("produits").insert({
        boutique_id: t.source_id, nom: t.produit_nom,
        prix_achat: t.prix_achat, prix_vente: t.prix_vente, stock: t.quantite,
      });
      if (error) errRetourMsg = error.message;
    }
    const errRetour = errRetourMsg ? { message: errRetourMsg } : null;
    if (errRetour) {
      onStatut(`❌ Le stock n'a pas pu être rendu à l'expéditeur (${errRetour.message}). Le transfert reste en attente, réessaie.`);
      return;
    }
    const { error: errAnnule } = await supabase.from("transferts").update({ statut: "annule" }).eq("id", t.id);
    if (errAnnule) {
      onStatut(`⚠️ Le stock est bien rendu à ${nomLieu(t.source_id)}, MAIS le transfert est resté `
        + `« en attente » (${errAnnule.message}). NE LE REFUSE PAS une deuxième fois, le stock serait rendu en double.`);
      onRefresh();
      return;
    }
    const { error: errJournal } = await logMouvement(t.source_id, `↩️ Retour ${t.quantite}x ${t.produit_nom} (refusé par ${nomLieu(t.dest_id)})`, { sens: "entree", produit_nom: t.produit_nom, qte: t.quantite });
    onStatut("↩️ Transfert refusé. Stock rendu à l'expéditeur."
      + (errJournal ? " ⚠️ Le retour n'apparaîtra pas dans l'historique : la ligne du journal n'a pas pu être écrite." : ""));
    onRefresh();
  };

  const badge = (statut) => {
    const map = {
      en_attente: { c: C.yellow, t: "En attente" },
      recu: { c: C.green, t: "Reçu" },
      annule: { c: C.red, t: "Refusé" },
    }[statut] || { c: C.muted, t: statut };
    return <span style={{ background: map.c + "22", color: map.c, border: `1px solid ${map.c}55`, borderRadius: 12, padding: "2px 8px", fontSize: 11, fontWeight: "bold" }}>{map.t}</span>;
  };

  return (
    <div style={{ padding: "0 12px 12px" }}>
      {vueGlobale && (
        <div style={{ background: C.surface, borderRadius: 8, border: `1px solid ${C.border}`, padding: 10, marginBottom: 10, fontSize: 12, color: C.muted }}>
          <Icone nom="boutique" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />
          Tout ce qui circule entre tes lieux. Pour envoyer ou réceptionner, choisis la boutique en haut.
        </div>
      )}

      {!vueGlobale && autresLieux.length === 0 ? (
        <div style={{ ...styleCarte(), padding: 20, textAlign: "center", color: C.muted, fontSize: 13 }}>
          Tu n'as qu'un seul lieu. Crée une 2ᵉ boutique ou un entrepôt (menu en haut) pour transférer du stock.
        </div>
      ) : (
        <>
          {/* RÉCEPTIONS EN ATTENTE */}
          {recusEnAttente.length > 0 && (
            <div style={{ background: C.surface, borderRadius: 8, border: `1px solid ${C.yellow}55`, padding: 14, marginBottom: 12 }}>
              <div style={{ color: C.yellow, fontWeight: "bold", fontSize: 12, marginBottom: 10 }}>
                <Icone nom="entrees" taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />
                {t("a_receptionner").toUpperCase()} ({recusEnAttente.length})
              </div>
              {recusEnAttente.map(t => (
                <div key={t.id} style={{ background: C.surface2, borderRadius: 8, padding: 12, marginBottom: 8, border: `1px solid ${C.border}` }}>
                  <div style={{ color: C.text, fontSize: 13, fontWeight: "bold" }}>{t.quantite}x {t.produit_nom}</div>
                  <div style={{ color: C.muted, fontSize: 11, marginBottom: 8 }}>
                    De : {nomLieu(t.source_id)}
                    {/* En global, « De : X » ne suffit pas : il faut savoir
                        QUI attend la marchandise pour aller la réceptionner. */}
                    {vueGlobale && <> → {nomLieu(t.dest_id)}</>}
                    {" · "}{t.date_envoi}
                  </div>
                  {!vueGlobale && <div style={{ display: "flex", gap: 8 }}>
                    {/* À l'arrivée, le bon sert à pointer ce qu'on reçoit
                        contre ce qui avait été annoncé au départ. */}
                    <button onClick={() => sortirLeBon(t)} title="Bon de transfert"
                      aria-label={`Sortir le bon de transfert de ${t.quantite} ${t.produit_nom} vers ${nomLieu(t.dest_id)}`}
                      style={{ padding: "7px 10px", background: C.surface, color: C.muted, border: `1px solid ${C.border}`, borderRadius: 6, cursor: "pointer", fontSize: 12 }}>
                      <Icone nom="imprimer" taille={14} style={{ verticalAlign: -2 }} />
                    </button>
                    <button onClick={() => valider(t)}
                      style={{ flex: 1, padding: "7px 0", background: C.green, color: C.bg, border: "none", borderRadius: 6, fontWeight: "bold", cursor: "pointer", fontSize: 12 }}>
                      <Icone nom="valide" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />
                      J'ai bien reçu
                    </button>
                    <button onClick={() => refuser(t)}
                      style={{ padding: "7px 12px", background: C.red + "22", color: C.red, border: `1px solid ${C.red}44`, borderRadius: 6, cursor: "pointer", fontSize: 12 }}>
                      Refuser
                    </button>
                  </div>}
                </div>
              ))}
            </div>
          )}

          {/* NOUVEAU TRANSFERT — jamais en global : un envoi part d'une
              boutique précise, et « laquelle » n'a pas de réponse ici. */}
          {!vueGlobale && <div style={{ ...styleCarte(), padding: 14, marginBottom: 12 }}>
            <div style={{ color: C.muted, fontWeight: "bold", fontSize: 11, marginBottom: 10 }}><Icone nom="transferts" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />{t("envoyer_transfert").toUpperCase()}</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <ProduitSelect produits={transferables} value={produitId}
                onSelect={choisirGroupe}
                placeholder="Rechercher l'article à transférer…" />
              <ChoixLigne lignes={candidats}
                question="PLUSIEURS ARTICLES PORTENT CE NOM — lequel pars-tu transférer ?"
                onChoisir={(p) => { setProduitId(p.id); setCandidats([]); }} />
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <input type="number" inputMode="numeric" min="1" value={quantite}
                  onChange={e => setQuantite(e.target.value)} placeholder="Quantité" style={selStyle} />
                <select value={destId} onChange={e => setDestId(e.target.value)} style={selStyle}>
                  <option value="">— Destination —</option>
                  {autresLieux.map(b => (
                    <option key={b.id} value={b.id}>{b.nom}{b.type === "entrepot" ? " (dépôt)" : ""}</option>
                  ))}
                </select>
              </div>
              <button onClick={envoyer} disabled={enCours}
                style={{ padding: 11, background: enCours ? C.muted : C.blue, color: C.bg, border: "none", borderRadius: 8, fontWeight: "bold", fontSize: 13, cursor: enCours ? "not-allowed" : "pointer" }}>
                {enCours
                ? <><Icone nom="attente" taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />Envoi…</>
                : <><Icone nom="sorties" taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />Envoyer le transfert</>}
              </button>
            </div>
          </div>}

          {/* HISTORIQUE DES ENVOIS */}
          <div style={{ ...styleCarte(), padding: 14 }}>
            <div style={{ color: C.muted, fontWeight: "bold", fontSize: 11, marginBottom: 10 }}><Icone nom="sorties" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />{vueGlobale ? `TOUS LES TRANSFERTS (${envoyes.length})` : t("mes_envois").toUpperCase()}</div>
            {envoyes.length === 0 && <div style={{ color: C.muted, fontSize: 12, fontStyle: "italic" }}>Aucun transfert envoyé.</div>}
            {envoyes.map(t => (
              <div key={t.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0", borderBottom: `1px solid ${C.border}`, fontSize: 12 }}>
                <div>
                  <div style={{ color: C.text }}>{t.quantite}x {t.produit_nom}</div>
                  <div style={{ color: C.muted, fontSize: 11 }}>
                    {vueGlobale && <>{nomLieu(t.source_id)} </>}→ {nomLieu(t.dest_id)} · {t.date_envoi}
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  {badge(t.statut)}
                  {/* LE GESTE PRINCIPAL : on sort le bon au DÉPART, pour que
                      le transporteur l'ait en main. */}
                  <button onClick={() => sortirLeBon(t)} title="Bon de transfert"
                      aria-label={`Sortir le bon de transfert de ${t.quantite} ${t.produit_nom} vers ${nomLieu(t.dest_id)}`}
                    style={{ padding: "5px 9px", background: C.surface2, color: C.muted, border: `1px solid ${C.border}`, borderRadius: 6, cursor: "pointer", fontSize: 12 }}>
                    <Icone nom="imprimer" taille={14} style={{ verticalAlign: -2 }} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

const selStyle = {
  width: "100%", padding: "9px 12px", background: C.surface2,
  border: `1px solid ${C.border}`, borderRadius: 8, color: C.text,
  fontSize: 13, boxSizing: "border-box", outline: "none",
};
