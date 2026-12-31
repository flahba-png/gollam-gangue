import { useState, useMemo } from "react";
import { C, fmt, heure, todayISO, today, envoyerWhatsApp, styleCarte, MODES_PAIEMENT } from "../theme";
import { Icone } from "../icones";
import { supabase } from "../supabase";
import { msgErreur } from "../erreurs";
import { ecrireOperation, retirerDuStock } from "../operations";
import { bonDeSortie, messageSortie } from "../bons";
import { partagerDocumentImage, PAS_DE_PARTAGE } from "../imageDocument";
import CatalogueArticles from "./CatalogueArticles";

// Écrans dédiés Entrée / Sortie de stock.
// Principe repris des logiciels de gestion : saisie guidée (motif obligatoire),
// rappel du stock disponible en direct, et les 30 derniers mouvements affichés
// juste en dessous du formulaire.

import {
  NATURES, NATURE_DEFAUT, valider as validerNature, detailsEntree,
  lignePaiement, ligneDette, badgeNature,
} from "../entreeStock";
import {
  peutAnnuler, dejaAnnulee, executerAnnulation, produitDeLEntree,
} from "../annulerEntree";

export const MOTIFS_SORTIE = [
  { id: "casse", label: "Casse" },
  { id: "perte", label: "Perte" },
  { id: "vol", label: "Vol" },
  { id: "don", label: "Don / cadeau" },
  { id: "usage", label: "Usage personnel" },
  { id: "retour_fourn", label: "Retour fournisseur" },
  { id: "autre", label: "Autre" },
];

/* TOUTES LES BOUTIQUES D'UN COUP — LA LISTE, PAS LE FORMULAIRE.

   Cet écran répondait « Choisis une boutique précise » en vue globale. Le
   formulaire, en effet, n'a pas de sens sans boutique : une entrée de stock
   entre QUELQUE PART. Mais la liste des derniers mouvements, elle, a tout
   son sens à l'échelle de toutes les boutiques — c'est même ce qu'un patron
   regarde en premier le matin.

   On montre donc la liste et on cache le formulaire, au lieu de tout
   refuser. Signalé le 21 déc. 2026. */
export default function MouvementsStock({ mode = "sortie", produits, vignettes = {}, avecVoix, chargerVoix, historique = [], boutiqueId, vueGlobale = false, nomsBoutiques = {}, fournisseurs = [], monNom, onRefresh, onStatut }) {
  const estSortie = mode === "sortie";
  const [produitSel, setProduitSel] = useState(null);
  /* La dernière sortie enregistrée, gardée pour en sortir le papier.
     On ne l'imprime pas d'office : beaucoup de sorties sont de la casse
     constatée seul, et une feuille à chaque fois serait du bruit. Le
     bouton n'apparaît qu'après coup, quand il y a quelque chose à
     justifier. */
  const [derniereSortie, setDerniereSortie] = useState(null);
  const [nouveauNom, setNouveauNom] = useState("");

  /* ON CHOISIT SON ARTICLE AVEC LES PHOTOS, ICI AUSSI.

     Demandé par le patron le 19 déc. 2026 : « n'oublie pas l'enregistrement
     des stocks aussi, ça doit s'afficher comme ce qu'on vient de faire du
     côté saisie de vente ». C'était criant : cet écran passait le petit
     menu SANS AUCUNE vignette — le commerçant qui ne lit pas n'avait donc
     rien pour reconnaître son article au moment de recevoir sa marchandise.
     Et c'est justement le moment où il manipule des cartons, pas un clavier.

     Même écran que la vente, même recherche, mêmes familles. Une seule
     différence : ici on choisit UN article, donc le catalogue se referme dès
     qu'il est pris. */
  const [catalogueOuvert, setCatalogueOuvert] = useState(false);
  /* Le catalogue s'inscrit depuis son propre fichier. */

  /* Entrée de stock : on reçoit parfois un article qui n'existe pas encore.
     Ce chemin doit rester, mais il ne doit plus encombrer le choix courant —
     il se déplie à la demande. */
  const [creerOuvert, setCreerOuvert] = useState(false);
  const [quantite, setQuantite] = useState("1");
  const [motif, setMotif] = useState("casse");
  const [note, setNote] = useState("");
  const [prixAchat, setPrixAchat] = useState("");
  const [prixVente, setPrixVente] = useState("");
  const [fournisseurId, setFournisseurId] = useState("");
  const [unite, setUnite] = useState("piece");
  /* LA NATURE DE L'ENTRÉE — 28 décembre 2026.
     Une entrée n'écrivait aucune trace d'argent : le commerçant qui
     venait de sortir 450 000 F de son tiroir n'avait nulle part où le
     dire, et sa clôture du soir lui annonçait un manque. */
  const [nature, setNature] = useState(NATURE_DEFAUT);
  const [montantAchat, setMontantAchat] = useState("");
  const [modeReglement, setModeReglement] = useState("especes");
  const [reference, setReference] = useState("");
  const [enCours, setEnCours] = useState(false);

  const qte = parseInt(quantite) || 0;
  const facteur = (unite === "carton" && produitSel?.unites_par_carton > 1) ? produitSel.unites_par_carton : 1;
  const qteReelle = qte * facteur;
  const stockActuel = produitSel?.stock || 0;
  const stockApres = estSortie ? stockActuel - qteReelle : stockActuel + qteReelle;
  const trop = estSortie && qteReelle > stockActuel;

  // Les 30 derniers mouvements du type affiché
  const derniers = useMemo(() => {
    const types = estSortie ? ["sortie"] : ["ajout"];
    return historique
      .filter(h => types.includes(h.type))
      .slice(0, 30);
  }, [historique, estSortie]);

  const reset = () => {
    setProduitSel(null); setNouveauNom(""); setQuantite("1"); setNote("");
    setPrixAchat(""); setPrixVente(""); setFournisseurId(""); setUnite("piece");
    setNature(NATURE_DEFAUT); setMontantAchat(""); setModeReglement("especes"); setReference("");
  };

  // ---- SORTIE : on trace d'abord, on décrémente ensuite ----
  const validerSortie = async () => {
    if (!produitSel) { onStatut("⚠️ Choisis un produit."); return; }
    if (qteReelle <= 0) { onStatut("⚠️ Quantité invalide."); return; }
    if (trop) { onStatut(`⚠️ Stock insuffisant : ${stockActuel} disponible(s).`); return; }
    setEnCours(true);

    const motifLabel = MOTIFS_SORTIE.find(m => m.id === motif)?.label || motif;
    const valeur = qteReelle * ((produitSel.prix_achat || 0) + (produitSel.frais_unitaire || 0));
    const ligne = {
      boutique_id: boutiqueId, heure: heure(), date_iso: todayISO(),
      texte: `📤 Sortie ${qteReelle}x ${produitSel.nom} (${motifLabel})${note.trim() ? ` — ${note.trim()}` : ""}`,
      montant: 0, benefice_etabli: 0, vendeur_nom: monNom,
      details_facture: { article: produitSel.nom, quantite: qteReelle, motif: motifLabel, note: note.trim() || null, valeur, type: "Ajustement" },
    };

    // Type « sortie » si la base le connaît, sinon repli sur « inventaire »
    let { error } = await supabase.from("historique").insert({ ...ligne, type: "sortie" });
    if (error) ({ error } = await supabase.from("historique").insert({ ...ligne, type: "inventaire" }));
    if (error) { setEnCours(false); onStatut(msgErreur(error, "La sortie")); return; }

    /* 30 déc. 2026 — écrivait `stockActuel - qteReelle` à partir du stock
       lu à l'affichage : une vente passée entre-temps était écrasée. Même
       chemin protégé que la vente — relecture, refus si le stock manque,
       écriture seulement si la ligne n'a pas bougé. */
    const retrait = await retirerDuStock(produitSel.id, qteReelle);
    const err2 = retrait.ok ? null : { message: retrait.err };
    setEnCours(false);
    if (err2) { onStatut(msgErreur(err2, "La mise à jour du stock")); return; }

    setDerniereSortie({
      article: produitSel.nom, marque: produitSel.marque || "",
      quantite: qteReelle, motif: motifLabel, note: note.trim(),
      date: today(), vendeur: monNom || "",
    });
    onStatut(`✅ Sortie enregistrée : ${qteReelle}x ${produitSel.nom} (${motifLabel}) · valeur ${fmt(valeur)}`);
    reset();
    onRefresh();
  };

  /* ─── LE BON DE SORTIE ───
     30 décembre 2026, revue de cohérence. La vente a son bon, le
     transfert aussi depuis ce soir ; une sortie de stock n'avait rien.
     C'est pourtant le mouvement qu'il faut le plus pouvoir justifier :
     de la marchandise part sans qu'un franc entre. Un patron qui
     découvre l'écart six mois plus tard n'a rien à opposer, et un
     employé honnête n'a rien pour se couvrir.

     L'écran ne reçoit pas l'objet boutique, seulement son identifiant et
     la table des noms : on reconstitue le minimum dont le document a
     besoin plutôt que d'ajouter une prop à toute la chaîne. */
  const sortirLeBon = async () => {
    if (!derniereSortie) return;
    const bon = bonDeSortie(derniereSortie);
    if (!bon) return;
    const laBoutique = { nom: nomsBoutiques?.[boutiqueId] || "Ma boutique" };
    const msg = messageSortie({ ...derniereSortie, boutiqueNom: laBoutique.nom });
    const partage = await partagerDocumentImage(bon, laBoutique, msg, onStatut);
    if (partage === PAS_DE_PARTAGE) envoyerWhatsApp("", msg);
  };

  // ---- ENTRÉE : on réutilise la logique de réception existante ----
  const validerEntree = async () => {
    const nom = produitSel ? produitSel.nom : nouveauNom.trim();
    if (!nom) { onStatut("⚠️ Choisis ou nomme un produit."); return; }
    if (qteReelle <= 0) { onStatut("⚠️ Quantité invalide."); return; }

    /* ON REFUSE AVANT D'ÉCRIRE, JAMAIS APRÈS. Une entrée à crédit sans
       fournisseur laisserait une dette que personne ne peut réclamer ;
       un achat à 0 F ferait croire à une marchandise gratuite. */
    const montant = parseInt(montantAchat) || 0;
    const ctrl = validerNature({ nature, fournisseurId: fournisseurId || null, montant });
    if (!ctrl.ok) { onStatut(`⚠️ ${ctrl.err}`); return; }

    const fourn = fournisseurs.find((f) => f.id === fournisseurId);
    const details = detailsEntree({
      nature, article: nom, quantite: qteReelle, montant,
      mode: modeReglement, reference,
      fournisseurNom: fourn?.nom || "", fournisseurId: fournisseurId || null,
    });

    setEnCours(true);
    const { ok, err } = await ecrireOperation({
      action: "ajout", nom, quantite: qteReelle,
      prixAchat: parseInt(prixAchat) || 0, prixVente: parseInt(prixVente) || 0,
      montantDepense: 0, isCredit: false, client: "", avance: 0,
      modePaiement: "especes", clientPhone: "", fournisseurId: fournisseurId || null,
      natureEntree: details,
    }, boutiqueId, monNom);
    if (!ok) { setEnCours(false); onStatut(`❌ ${err}`); return; }

    /* LA MARCHANDISE EST ENTRÉE. L'ARGENT SE TRACE ENSUITE, et son
       échec ne doit pas faire croire que l'entrée a raté : le stock a
       déjà bougé. On le dit distinctement, pour que le commerçant sache
       exactement ce qui manque et puisse le rattraper à la main. */
    let avertissement = "";

    const paiement = lignePaiement({
      nature, montant, mode: modeReglement, article: nom, quantite: qteReelle,
      fournisseurNom: fourn?.nom || "", reference,
    });
    if (paiement) {
      const { error } = await supabase.from("historique").insert({
        ...paiement, boutique_id: boutiqueId, heure: heure(),
        date_iso: todayISO(), vendeur_nom: monNom,
      });
      if (error) avertissement = " ⚠️ MAIS la sortie d'argent n'a pas été enregistrée : saisis-la en dépense fournisseur.";
    }

    const dette = ligneDette({
      nature, montant, fournisseurId: fournisseurId || null,
      fournisseurNom: fourn?.nom || "", article: nom, quantite: qteReelle,
      reference, boutiqueId, monNom,
    });
    if (dette) {
      const { error } = await supabase.from("dettes_fournisseurs").insert({ ...dette, date: todayISO() });
      if (error) avertissement = " ⚠️ MAIS la dette fournisseur n'a pas été enregistrée : saisis-la dans l'écran Fournisseurs.";
    }

    setEnCours(false);
    const quoi = nature === "paye" ? ` · payé ${fmt(montant)}`
      : nature === "credit" ? ` · à crédit ${fmt(montant)}` : "";
    onStatut(`✅ Entrée enregistrée : +${qteReelle}x ${nom}${quoi}${avertissement}`);
    reset();
    onRefresh();
  };

  /* ─── ANNULER UNE ENTRÉE ───
     On vérifie AVANT d'écrire, et on écrit dans l'ordre qui laisse le
     moins de dégâts si quelque chose rate en route : le stock d'abord
     (c'est lui qui compte pour vendre), la trace ensuite, l'argent en
     dernier. Un échec sur l'argent se dit, il ne s'avale pas. */
  /* L'EXÉCUTION EST PARTAGÉE (annulerEntree.js) — 29 déc. 2026.
     La fiche d'une ligne du journal ouvre la même annulation. La
     recopier aurait créé deux versions d'une opération qui touche au
     stock, au journal ET à l'argent ; deux versions dérivent toujours,
     et celle qu'on oublie est celle qui laisse un stock faux. */
  const annulerUneEntree = async (h) => {
    const prod = produitDeLEntree(h, produits);
    const ctrl = peutAnnuler({ entree: h, produit: prod, dette: null });
    if (!ctrl.ok) { onStatut(`⚠️ ${ctrl.err}`); return; }

    const article = prod?.nom || h.details_facture?.article || "";
    if (!window.confirm(`Annuler cette entrée ? ${ctrl.qte} ${article} seront retirés du stock.`)) return;

    setEnCours(true);
    const r = await executerAnnulation({
      supabase, entree: h, produit: prod, boutiqueId, monNom,
      heure, todayISO, msgErreur,
    });
    setEnCours(false);
    onStatut(r.message);
    if (r.ok) onRefresh();
  };

  const couleur = estSortie ? C.red : C.green;

  return (
    <div style={{ padding: "0 12px 12px" }}>
      {/* FORMULAIRE — jamais en global : une entrée de stock entre QUELQUE
          PART, et « où » n'a pas de réponse ici. */}
      {!vueGlobale && <div style={{ background: C.surface, borderRadius: 10, border: `1px solid ${couleur}55`, padding: 14, marginBottom: 12 }}>
        <div style={{ fontWeight: "bold", color: C.text, fontSize: 14, marginBottom: 10 }}>
          <>{estSortie
              ? <><Icone nom="sorties" taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />Nouvel ajustement de stock</>
              : <><Icone nom="entrees" taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />Nouvelle entrée de stock</>}</>
        </div>

        <label style={lbl}>PRODUIT</label>
        {/* Le bouton dit ce qui est choisi, ou invite à choisir. Celui qui
            ne lit pas reconnaît sa photo ; celui qui lit voit le nom. */}
        <button type="button" onClick={() => setCatalogueOuvert(true)}
          style={{ width: "100%", display: "flex", alignItems: "center", gap: 9,
            background: C.surface, border: `1px solid ${produitSel ? C.green + "88" : C.border}`,
            borderRadius: 9, padding: "9px 11px", cursor: "pointer", textAlign: "left" }}>
          {produitSel && vignettes[produitSel.id]
            ? <img src={vignettes[produitSel.id]} alt="" style={{ width: 34, height: 34, borderRadius: 7, objectFit: "cover", flexShrink: 0 }} />
            : <span style={{ color: C.muted, display: "inline-flex", flexShrink: 0 }}><Icone nom="recherche" taille={16} /></span>}
          <span style={{ flex: 1, minWidth: 0, fontSize: 14, color: produitSel ? C.text : C.muted,
            overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {produitSel ? produitSel.nom : (estSortie ? "Quel article sort du stock ?" : "Quel article as-tu reçu ?")}
          </span>
          {produitSel && <span style={{ color: C.muted, fontSize: 11, flexShrink: 0 }}>changer</span>}
        </button>

        {/* L'ARTICLE QUI N'EXISTE PAS ENCORE. Seulement à l'entrée : on ne
            peut pas sortir du stock un article qu'on n'a jamais eu. Le
            chemin reste entier, il ne gêne simplement plus le choix
            courant. */}
        {!estSortie && (
          creerOuvert || nouveauNom ? (
            <div style={{ marginTop: 7 }}>
              <input value={nouveauNom} autoFocus
                onChange={e => { setNouveauNom(e.target.value); if (e.target.value) setProduitSel(null); }}
                placeholder="Nom du nouvel article"
                aria-label="Nom du nouvel article"
                style={{ width: "100%", boxSizing: "border-box", background: C.surface,
                  border: `1px solid ${C.border}`, borderRadius: 9, padding: "9px 11px",
                  color: C.text, fontSize: 14 }} />
              {nouveauNom && !produitSel && (
                <div style={{ fontSize: 11, color: C.green, marginTop: 4 }}>
                  <Icone nom="ajouter" taille={12} style={{ verticalAlign: -2, marginRight: 4 }} />
                  Nouvel article : « {nouveauNom} »
                </div>
              )}
              <button type="button" onClick={() => { setNouveauNom(""); setCreerOuvert(false); }}
                style={{ background: "none", border: "none", color: C.muted, fontSize: 11,
                  padding: "5px 0 0", cursor: "pointer", textDecoration: "underline" }}>
                Finalement, choisir un article existant
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => setCreerOuvert(true)}
              style={{ background: "none", border: "none", color: C.muted, fontSize: 12,
                padding: "6px 0 0", cursor: "pointer", textDecoration: "underline" }}>
              L'article n'existe pas encore
            </button>
          )
        )}

        {catalogueOuvert && (
          <CatalogueArticles
            produits={produits} vignettes={vignettes}
            avecVoix={avecVoix} chargerVoix={chargerVoix}
            panier={[]}
            /* UN SEUL ARTICLE ICI : on referme dès qu'il est pris. Les prix
               repris de la fiche ne valent qu'à l'entrée — à la sortie, on
               ne change aucun prix. */
            onAjouter={p => {
              setProduitSel(p); setNouveauNom(""); setCreerOuvert(false);
              if (!estSortie) { setPrixAchat(String(p.prix_achat || "")); setPrixVente(String(p.prix_vente || "")); }
              setCatalogueOuvert(false);
            }}
            onFermer={() => setCatalogueOuvert(false)}
          />
        )}

        {/* Rappel du stock en direct */}
        {produitSel && (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: C.surface2, borderRadius: 8, padding: "8px 10px", marginTop: 8, fontSize: 12 }}>
            <span style={{ color: C.muted }}>Stock actuel</span>
            <span style={{ color: C.text, fontWeight: "bold" }}>
              {stockActuel} u
              {qteReelle > 0 && (
                <span style={{ color: trop ? C.red : couleur }}> → {stockApres} u</span>
              )}
            </span>
          </div>
        )}
        {trop && <div style={{ color: C.red, fontSize: 11, marginTop: 6, fontWeight: "bold" }}><Icone nom="alerte" taille={12} style={{ verticalAlign: -2, marginRight: 4 }} />Tu ne peux pas sortir plus que le stock disponible.</div>}

        {/* Quantité (+ carton si applicable) */}
        <div style={{ display: "grid", gridTemplateColumns: produitSel?.unites_par_carton > 1 ? "1fr 1fr" : "1fr", gap: 8, marginTop: 10 }}>
          <div>
            <label style={lbl}>QUANTITÉ</label>
            <input type="number" inputMode="numeric" min="1" value={quantite} onChange={e => setQuantite(e.target.value)} style={inp} />
          </div>
          {produitSel?.unites_par_carton > 1 && (
            <div>
              <label style={lbl}>UNITÉ</label>
              <select value={unite} onChange={e => setUnite(e.target.value)} style={inp}>
                <option value="piece">Pièce</option>
                <option value="carton">Carton (×{produitSel.unites_par_carton})</option>
              </select>
            </div>
          )}
        </div>

        {estSortie ? (
          <>
            <label style={{ ...lbl, marginTop: 10 }}>MOTIF *</label>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {MOTIFS_SORTIE.map(m => (
                <button key={m.id} type="button" onClick={() => setMotif(m.id)}
                  style={{ padding: "7px 12px", borderRadius: 14, fontSize: 12, fontWeight: "bold", cursor: "pointer",
                    border: `1px solid ${motif === m.id ? C.red : C.border}`,
                    background: motif === m.id ? C.red + "22" : "transparent",
                    color: motif === m.id ? C.red : C.muted }}>
                  {m.label}
                </button>
              ))}
            </div>
            <label style={{ ...lbl, marginTop: 10 }}>NOTE (facultatif)</label>
            <input value={note} onChange={e => setNote(e.target.value)} placeholder="Ex: tombé pendant le déchargement" style={{ ...inp, width: "100%" }} />
          </>
        ) : (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 10 }}>
              <div><label style={lbl}>PRIX D'ACHAT</label><input type="number" inputMode="numeric" value={prixAchat} onChange={e => setPrixAchat(e.target.value)} placeholder="0" style={inp} /></div>
              <div><label style={lbl}>PRIX DE VENTE</label><input type="number" inputMode="numeric" value={prixVente} onChange={e => setPrixVente(e.target.value)} placeholder="0" style={inp} /></div>
            </div>
            <label style={{ ...lbl, marginTop: 10 }}><Icone nom="fournisseurs" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />FOURNISSEUR{nature === "credit" ? " *" : ""}</label>
            <select value={fournisseurId} onChange={e => setFournisseurId(e.target.value)} style={{ ...inp, width: "100%" }}>
              <option value="">— Aucun / inconnu —</option>
              {fournisseurs.map(f => <option key={f.id} value={f.id}>{f.nom}</option>)}
            </select>

            {/* ─── CETTE MARCHANDISE, TU L'AS PAYÉE OU TU L'AS PRISE ? ───

                Demandé le 28 décembre 2026. La question se pose ICI,
                au moment de la saisie, parce qu'elle ne se rattrape
                pas : plus tard, rien ne permet de deviner si une
                entrée était un achat ou une correction de comptage.

                L'ajustement reste le choix de départ — on ne
                transforme pas en sortie d'argent une saisie faite
                sans y penser. */}
            <label style={{ ...lbl, marginTop: 12 }}>CETTE MARCHANDISE</label>
            <div style={{ display: "flex", gap: 6 }}>
              {NATURES.map((n) => (
                <button key={n.id} type="button" onClick={() => setNature(n.id)}
                  style={{
                    flex: 1, padding: "10px 4px", borderRadius: 8, fontSize: 13, fontWeight: "bold",
                    cursor: "pointer",
                    border: `1.5px solid ${nature === n.id ? C.green : C.border}`,
                    background: nature === n.id ? C.green : C.surface,
                    color: nature === n.id ? C.bg : C.text,
                  }}>{n.label}</button>
              ))}
            </div>
            <div style={{ fontSize: 11, color: C.muted, marginTop: 5 }}>
              {NATURES.find((n) => n.id === nature)?.aide}
            </div>

            {nature !== "ajustement" && (
              <>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 10 }}>
                  <div>
                    <label style={lbl}>{nature === "paye" ? "MONTANT PAYÉ" : "MONTANT DÛ"}</label>
                    <input type="number" inputMode="numeric" value={montantAchat}
                      onChange={e => setMontantAchat(e.target.value)}
                      placeholder={String((parseInt(prixAchat) || 0) * qteReelle || 0)} style={inp} />
                  </div>
                  <div>
                    {/* Le numéro du bon remis par le fournisseur. C'est
                        lui qui transforme une somme en justificatif :
                        sans référence, on a un chiffre sans preuve. */}
                    <label style={lbl}>N° DU BON</label>
                    <input value={reference} onChange={e => setReference(e.target.value)}
                      placeholder="facultatif" style={inp} />
                  </div>
                </div>
                {nature === "paye" && (
                  <>
                    <label style={{ ...lbl, marginTop: 10 }}>PAYÉ PAR</label>
                    <select value={modeReglement} onChange={e => setModeReglement(e.target.value)} style={{ ...inp, width: "100%" }}>
                      {/* Une somme réglée par Wave ne sort pas du tiroir :
                          les confondre ramènerait le faux écart de caisse. */}
                      {MODES_PAIEMENT.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
                    </select>
                  </>
                )}
                {nature === "credit" && !fournisseurId && (
                  <div style={{ fontSize: 12, color: C.yellow, marginTop: 8, fontWeight: "bold" }}>
                    Choisis le fournisseur : une dette sans créancier ne se réclame pas.
                  </div>
                )}
              </>
            )}
          </>
        )}

        <button onClick={estSortie ? validerSortie : validerEntree} disabled={enCours || trop}
          style={{ width: "100%", padding: 13, marginTop: 14, background: (enCours || trop) ? C.muted : couleur, color: estSortie ? "#fff" : C.bg, border: "none", borderRadius: 8, fontWeight: "bold", fontSize: 15, cursor: (enCours || trop) ? "not-allowed" : "pointer" }}>
          {enCours ? "..." : estSortie ? "Valider la sortie" : "Valider l'entrée"}
        </button>

        {/* APRÈS COUP, ET SEULEMENT APRÈS. Beaucoup de sorties sont de la
            casse constatée seul : proposer une feuille avant même d'avoir
            validé serait du bruit. Une fois la sortie enregistrée, le bouton
            apparaît pour celle-là. */}
        {estSortie && derniereSortie && (
          <div style={{ marginTop: 10, paddingTop: 10, borderTop: `1px solid ${C.border}` }}>
            <button onClick={sortirLeBon}
              aria-label={`Sortir le bon de sortie de ${derniereSortie.quantite} ${derniereSortie.article} pour motif ${derniereSortie.motif}`}
              style={{ width: "100%", padding: 10, background: C.surface2, color: C.text, border: `1px solid ${C.border}`, borderRadius: 8, fontWeight: "bold", fontSize: 13, cursor: "pointer" }}>
              <Icone nom="imprimer" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />
              Bon de sortie — {derniereSortie.quantite}x {derniereSortie.article}
            </button>
            <div style={{ fontSize: 11, color: C.muted, marginTop: 6, lineHeight: 1.4 }}>
              Justificatif de la dernière sortie : ce qui est parti, pourquoi, et
              par qui. Sans prix — la valeur de la perte reste au journal.
            </div>
          </div>
        )}
      </div>}

      {vueGlobale && (
        <div style={{ background: C.surface, borderRadius: 8, border: `1px solid ${C.border}`, padding: 10, marginBottom: 10, fontSize: 12, color: C.muted }}>
          <Icone nom="boutique" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />
          Les mouvements de toutes tes boutiques. Pour en enregistrer un, choisis la boutique en haut.
        </div>
      )}

      {/* LES 30 DERNIERS MOUVEMENTS, JUSTE EN DESSOUS */}
      <div style={{ ...styleCarte(), padding: 14 }}>
        <div style={{ color: C.muted, fontWeight: "bold", fontSize: 11, marginBottom: 10 }}>
          {estSortie
            ? <><Icone nom="sorties" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />30 DERNIÈRES SORTIES</>
            : <><Icone nom="entrees" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />30 DERNIÈRES ENTRÉES</>} ({derniers.length})
        </div>
        {derniers.length === 0 && <div style={{ color: C.muted, fontSize: 12, fontStyle: "italic" }}>Aucun mouvement pour l'instant.</div>}
        {derniers.map(h => (
          <div key={h.id} style={{ padding: "8px 0", borderBottom: `1px solid ${C.border}` }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ color: C.text, fontSize: 12 }}>{h.texte}</div>
                <div style={{ color: C.muted, fontSize: 11, marginTop: 2 }}>
                  {h.date_iso} · {h.heure}
                  {vueGlobale && <> · <Icone nom="boutique" taille={12} style={{ verticalAlign: -2, marginRight: 3 }} />{nomsBoutiques[String(h.boutique_id)] || "Boutique"}</>}
                  {h.vendeur_nom && <span style={{ color: couleur, fontWeight: "bold" }}> · <Icone nom="personne" taille={12} style={{ verticalAlign: -2, marginRight: 3 }} />{h.vendeur_nom}</span>}
                </div>
              </div>
              {h.details_facture?.valeur > 0 && (
                <span style={{ color: C.red, fontSize: 12, fontWeight: "bold", flexShrink: 0 }}>−{fmt(h.details_facture.valeur)}</span>
              )}
            </div>

            {/* ─── CE QU'ON LIT SANS OUVRIR ───
                Payé, à crédit, ou simple ajustement. Un badge qu'il
                faut déplier ne sert à personne derrière un comptoir. */}
            {!estSortie && (
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 5, flexWrap: "wrap" }}>
                {(() => {
                  const b = badgeNature(h.details_facture, fmt);
                  const teinte = b.ton === "sortie" ? C.red : b.ton === "dette" ? C.yellow : C.muted;
                  return (
                    <span style={{
                      fontSize: 11, fontWeight: "bold", color: teinte,
                      border: `1px solid ${teinte}`, borderRadius: 6, padding: "2px 7px",
                      opacity: dejaAnnulee(h) ? 0.45 : 1,
                      textDecoration: dejaAnnulee(h) ? "line-through" : "none",
                    }}>{b.texte}</span>
                  );
                })()}
                {h.details_facture?.reference && (
                  <span style={{ fontSize: 11, color: C.muted }}>bon {h.details_facture.reference}</span>
                )}
                {dejaAnnulee(h) ? (
                  <span style={{ fontSize: 11, color: C.muted, fontStyle: "italic" }}>annulée</span>
                ) : (
                  /* ANNULER — demandé le 28 déc. 2026. Sans ce bouton, une
                     faute de frappe se corrigeait par une fausse « sortie »,
                     et l'inventaire cherchait ensuite des pièces qui
                     n'étaient jamais sorties. */
                  <button type="button" disabled={enCours} onClick={() => annulerUneEntree(h)}
                    style={{
                      marginLeft: "auto", fontSize: 11, fontWeight: "bold",
                      padding: "4px 9px", borderRadius: 6, cursor: enCours ? "not-allowed" : "pointer",
                      background: "transparent", color: C.red, border: `1px solid ${C.border}`,
                    }}>Annuler</button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

const inp = { padding: "10px 12px", background: "var(--surface2)", border: "1px solid var(--border)", borderRadius: 12, color: "var(--text)", fontSize: 13, boxSizing: "border-box", width: "100%" };
const lbl = { display: "block", fontSize: 11, color: "var(--muted)", fontWeight: 500, marginBottom: 4 };
