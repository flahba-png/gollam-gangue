import { useState } from "react";
import { C, fmt , styleCarte} from "../theme";
import { estSortie } from "../caisse";
import { Icone } from "../icones";
import { supabase } from "../supabase";
import { EtatVide } from "./Etats";
import FicheOperation from "./FicheOperation";
import { heure, todayISO } from "../theme";
import { msgErreur } from "../erreurs";
import { executerAnnulation, produitDeLEntree } from "../annulerEntree";

const exporterCSV = (historique) => {
  const lignes = [
    ["Heure", "Type", "Description", "Montant (F)", "Bénéfice (F)", "Date", "Saisi par", "Argent remis à"].join(";"),
    ...historique.map(h => [
      h.heure, h.type, `"${h.texte}"`, h.montant || 0, h.benefice_etabli || 0, h.date_iso || "",
      `"${h.vendeur_nom || ""}"`, `"${h.details_facture?.beneficiaire || ""}"`
    ].join(";"))
  ];
  const blob = new Blob(["﻿" + lignes.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const today = new Date().toISOString().split("T")[0];
  a.href = url; a.download = `gangue_export_${today}.csv`; a.click();
  URL.revokeObjectURL(url);
};

export default function Historique({ historique, produits = [], boutiqueId, onRefresh, onImprimer, onWhatsApp, onRetour, voirBenefice = true, peutRetourner = true, peutModifier = false, onSupprimer, onModifier, joursCharges = 0, toutCharge = false, onToutCharger, onStatut, monNom = "" }) {
  /* LA FICHE D'UNE OPÉRATION — 29 décembre 2026, demandé par le patron :
     « quand on voit l'information, on clique dessus et puis ça ouvre
     l'écran où se trouvent les modifications, annulation, retour,
     imprimer, relance message. »

     Avant, chaque ligne portait jusqu'à cinq boutons-icônes de 11 px
     collés les uns aux autres. Intouchables sur un téléphone, et muets :
     personne ne savait lequel faisait quoi. Et une entrée de stock
     n'offrait QUE « supprimer », alors que son annulation existait. */
  const [fiche, setFiche] = useState(null);

  /* L'annulation passe par `executerAnnulation`, exactement comme dans
     l'écran « Entrées de stock ». Deux versions d'une opération qui
     touche au stock, au journal ET à l'argent dérivent toujours — et
     celle qu'on oublie est celle qui laisse un stock faux. */
  const annulerEntree = async (h) => {
    const prod = produitDeLEntree(h, produits);
    const qte = Number(h?.details_facture?.quantite) || 0;
    const quoi = prod?.nom || h?.details_facture?.article || "cet article";
    if (!window.confirm(`Annuler cette entrée ?${qte ? ` ${qte} ${quoi} seront retirés du stock.` : ""}`)) return;
    const r = await executerAnnulation({
      supabase, entree: h, produit: prod, boutiqueId, monNom,
      heure, todayISO, msgErreur,
    });
    onStatut && onStatut(r.message);
    if (r.ok) onRefresh && onRefresh();
  };
  const [filtreDate, setFiltreDate] = useState("");
  const [filtreType, setFiltreType] = useState("tous");
  const [showReset, setShowReset] = useState(false);
  const [retourId, setRetourId] = useState(null);   // vente en cours de retour
  const [retourQtes, setRetourQtes] = useState({});  // qte à retourner par ligne
  const [supprId, setSupprId] = useState(null);      // mouvement en confirmation de suppression
  // Combien de lignes on affiche. Avant, la liste entière vivait dans une
  // boîte de 340 px qui défilait toute seule : au doigt, on ne faisait bouger
  // que la boîte. On laisse maintenant la liste couler dans la page, mais par
  // paquets — sinon six mois d'historique rendraient l'écran lourd.
  const [limite, setLimite] = useState(50);

  /* ══════════════════════════════════════════════════════════════
     ON NE PROPOSE RIEN À RETOURNER — 27 décembre 2026.

     Ce panneau ouvrait avec CHAQUE ligne déjà remplie à la quantité
     vendue. Le vendeur qui veut rendre une seule pièce corrige la
     case de cet article — et laisse les autres, qui contiennent déjà
     le total. En validant, TOUTE la vente revient.

     C'est arrivé sur une vente à crédit : le client rapporte une
     pièce, la dette tombe pile à zéro, et la fiche disparaît du
     carnet. Personne n'avait rien payé.

     Un retour est une exception. Le bon réglage par défaut est donc
     ZÉRO : le vendeur tape ce qui revient réellement. Rendre toute
     la vente reste possible — avec le bouton « Tout retourner »,
     qui est alors un geste voulu et non un oubli. */
  const ouvrirRetour = (h) => {
    setRetourId(h.id);
    const lignes = h.details_facture?.lignes || [];
    const init = {};
    lignes.forEach((l, i) => { init[i] = 0; });
    setRetourQtes(init);
  };

  // Ce que le vendeur a réellement demandé de rendre, en pièces et en argent.
  const resumeRetour = (h) => {
    const lignes = h.details_facture?.lignes || [];
    let pieces = 0, montant = 0;
    lignes.forEach((l, i) => {
      const q = Math.min(parseInt(retourQtes[i]) || 0, l.qte);
      pieces += q; montant += (l.pu || 0) * q;
    });
    return { pieces, montant, tout: pieces > 0 && lignes.every((l, i) => (Math.min(parseInt(retourQtes[i]) || 0, l.qte)) === l.qte) };
  };

  const validerRetour = (h) => {
    /* ON GARDE `produitId`. La facture le porte depuis toujours, et cette
       ligne le jetait : le retour repartait alors chercher l'article par
       son NOM, donc se perdait dès que deux marques le partagent. */
    const lignes = (h.details_facture?.lignes || []).map((l, i) => ({
      produitId: l.produitId || null, nom: l.nom, marque: l.marque || null, pu: l.pu,
      qte: Math.min(parseInt(retourQtes[i]) || 0, l.qte),
    }));
    onRetour(h, lignes);
    setRetourId(null); setRetourQtes({});
  };

  const histoFiltre = historique.filter(h => {
    const okDate = !filtreDate || h.date_iso === filtreDate;
    const okType = filtreType === "tous" || h.type === filtreType;
    return okDate && okType;
  });

  const resetDonnees = async () => {
    // Effacement définitif de tout l'historique : le silence serait pire ici
    // qu'ailleurs, le patron croirait ses données parties alors qu'elles sont
    // encore là — ou l'inverse.
    const { error } = await supabase.from("historique").delete().eq("boutique_id", boutiqueId);
    if (error) { onStatut && onStatut(`❌ L'historique n'a PAS été effacé (${error.message}). Tes données sont toujours là.`); return; }
    setShowReset(false);
    onRefresh();
  };

  return (
    <div style={{ padding: "0 12px 12px" }}>
      <div style={{ ...styleCarte(), padding: 14, marginBottom: 12 }}>
        <div style={{ color: C.muted, fontWeight: "bold", fontSize: 11, marginBottom: 10 }}>FILTRES</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <input type="date" value={filtreDate} onChange={e => setFiltreDate(e.target.value)}
            style={{ flex: 1, padding: "6px 10px", background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 6, color: C.text, fontSize: 12 }} />
          <select value={filtreType} onChange={e => setFiltreType(e.target.value)}
            style={{ flex: 1, padding: "6px 10px", background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 6, color: C.text, fontSize: 12 }}>
            <option value="tous">Tout</option>
            <option value="vente">Ventes</option>
            <option value="depense">Dépenses</option>
            {/* Nouveau type (23 déc. 2026) : l'argent versé aux
                fournisseurs sort de la caisse sans être une charge. */}
            <option value="paiement_fournisseur">Paiements fournisseurs</option>
            <option value="ajout">Ajouts stock</option>
            <option value="transfert">Transferts</option>
            <option value="retour">Retours</option>
            <option value="sortie">Ajustement</option>
            <option value="inventaire">Inventaire</option>
          </select>
          {(filtreDate || filtreType !== "tous") && (
            <button onClick={() => { setFiltreDate(""); setFiltreType("tous"); }}
              style={{ padding: "6px 10px", background: C.red + "22", color: C.red, border: `1px solid ${C.red}44`, borderRadius: 6, fontSize: 12, cursor: "pointer" }}>
              <Icone nom="fermer" taille={13} style={{ verticalAlign: -2, marginRight: 4 }} />
              Reset
            </button>
          )}
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginBottom: 12 }}>
        {[
          { label: "VENTES", value: histoFiltre.filter(h => h.type === "vente").reduce((s, h) => s + (h.montant || 0), 0), color: C.green },
          { label: "DÉPENSES", value: histoFiltre.filter(h => h.type === "depense").reduce((s, h) => s + (h.montant || 0), 0), color: C.red },
          /* COMPTÉ À PART DES DÉPENSES, ET C'EST VOULU. Les additionner
             laisserait croire que le bénéfice en tient compte, alors
             qu'un paiement fournisseur n'est pas une charge : le coût de
             la marchandise est déjà déduit dans la marge. Voir
             caisse.js. */
          { label: "FOURNISSEURS", value: histoFiltre.filter(h => h.type === "paiement_fournisseur").reduce((s, h) => s + (h.montant || 0), 0), color: C.red },
          { label: "OPÉRATIONS", value: histoFiltre.length, color: C.text, isCnt: true },
        ].map(({ label, value, color, isCnt }) => (
          <div key={label} style={{ background: C.surface, padding: 10, borderRadius: 8, border: `1px solid ${C.border}`, textAlign: "center" }}>
            <div style={{ fontSize: 11, color: C.muted }}>{label}</div>
            <div style={{ fontSize: 14, fontWeight: "bold", color }}>{isCnt ? value : `${fmt(value)}`}</div>
          </div>
        ))}
      </div>

      <div style={{ ...styleCarte(), padding: 14, marginBottom: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <div style={{ color: C.muted, fontWeight: "bold", fontSize: 11 }}>FLUX ({histoFiltre.length})</div>
          <button onClick={() => exporterCSV(histoFiltre)}
            style={{ background: C.blue + "22", color: C.blue, border: `1px solid ${C.blue}44`, padding: "4px 10px", borderRadius: 6, fontSize: 11, cursor: "pointer" }}>
            <Icone nom="sauvegarde" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />
            Export CSV
          </button>
        </div>
        <div>
          {histoFiltre.slice(0, limite).map(h => {
            const peutRetour = h.type === "vente" && Array.isArray(h.details_facture?.lignes) && h.details_facture.lignes.length > 0;
            return (
            <div key={h.id} style={{ borderBottom: `1px solid ${C.border}` }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "9px 0", fontSize: 12 }}>
                <div>
                  <div style={{ color: h.type === "retour" ? C.red : C.text }}>{h.texte}</div>
                  <div style={{ color: C.muted, fontSize: 11, marginTop: 2 }}>
                    {h.heure} · {h.date_iso}
                    {(h.details_facture?.beneficiaire || h.vendeur_nom) && (
                      <span style={{ color: estSortie(h) ? C.red : C.muted, fontWeight: estSortie(h) ? "bold" : "normal" }}>
                        {" · "}<Icone nom="personne" taille={12} style={{ verticalAlign: -2, marginRight: 3 }} />{h.details_facture?.beneficiaire || h.vendeur_nom}
                        {h.details_facture?.beneficiaire && h.vendeur_nom && <span style={{ color: C.muted, fontWeight: "normal" }}> (saisi par {h.vendeur_nom})</span>}
                      </span>
                    )}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6, alignItems: "center", flexShrink: 0 }}>
                  {h.type === "transfert" ? (
                    <span style={{ background: C.blue + "22", color: C.blue, border: `1px solid ${C.blue}44`, borderRadius: 12, padding: "2px 8px", fontSize: 11, fontWeight: "bold" }}>
                      Mouvement
                    </span>
                  ) : h.type === "inventaire" ? (
                    <span style={{ background: C.purple + "22", color: C.purple, border: `1px solid ${C.purple}44`, borderRadius: 12, padding: "2px 8px", fontSize: 11, fontWeight: "bold" }}>
                      Inventaire
                    </span>
                  ) : (
                    <span style={{ color: h.type === "vente" ? C.green : (h.type === "depense" || h.type === "retour") ? C.red : C.text, fontWeight: "bold", fontSize: 13 }}>
                      {(h.type === "depense" || h.type === "retour") ? "-" : "+"}{fmt(h.montant)}
                    </span>
                  )}
                  {voirBenefice && h.type === "vente" && h.benefice_etabli > 0 && (
                    <span style={{ color: C.yellow, fontSize: 11 }} title="marge">+{fmt(h.benefice_etabli)}</span>
                  )}
                  {/* UN SEUL REPÈRE, ET LA LIGNE ENTIÈRE S'OUVRE.
                      Les cinq icônes de 11 px sont parties dans la fiche,
                      où elles ont enfin un nom et 44 px de haut. */}
                  <button type="button" aria-label={`Ouvrir la fiche de cette opération du ${h.date_iso}`}
                    onClick={() => setFiche(h)}
                    style={{ background: "transparent", border: "none", color: C.muted,
                      padding: "2px 4px", cursor: "pointer", display: "flex", flexShrink: 0 }}>
                    <Icone nom="fleche" taille={16} />
                  </button>
                </div>
              </div>

              {/* CONFIRMATION DE SUPPRESSION */}
              {supprId === h.id && peutModifier && onSupprimer && (
                <div style={{ background: C.surface2, borderRadius: 8, border: `1px solid ${C.red}44`, padding: 10, marginBottom: 8 }}>
                  <div style={{ fontSize: 11, color: C.red, marginBottom: 8, lineHeight: 1.45 }}>
                    <Icone nom="alerte" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />
                    {h.type === "retour" ? (
                      /* ON DIT LES DEUX MOUVEMENTS, PAS UN SEUL.
                         Annuler un retour ressort la marchandise du stock ET
                         remet la dette au carnet. Le commerçant doit savoir
                         que le crédit de son client va remonter. */
                      <>Annuler ce retour ? Les articles ressortiront du stock
                        {(h.details_facture?.dette_reduite || 0) > 0
                          && <>, et la dette de {fmt(h.details_facture.dette_reduite)} sera <strong>remise au carnet</strong> de {h.details_facture?.client || "ce client"}</>}.
                        L'action est tracée (audit).</>
                    ) : (
                      <>Supprimer ce mouvement ? Le stock sera réajusté. L'action est tracée (audit).</>
                    )}
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button onClick={() => { onSupprimer(h); setSupprId(null); }}
                      style={{ flex: 1, padding: "7px 0", background: C.red, color: "#fff", border: "none", borderRadius: 6, fontWeight: "bold", fontSize: 12, cursor: "pointer" }}>
                      {h.type === "retour" ? "Annuler ce retour" : "Confirmer la suppression"}</button>
                    <button onClick={() => setSupprId(null)}
                      style={{ padding: "7px 14px", background: C.surface, color: C.muted, border: `1px solid ${C.border}`, borderRadius: 6, fontSize: 12, cursor: "pointer" }}>Annuler</button>
                  </div>
                </div>
              )}

              {/* PANNEAU DE RETOUR */}
              {retourId === h.id && peutRetour && peutRetourner && (
                <div style={{ background: C.surface2, borderRadius: 8, border: `1px solid ${C.red}44`, padding: 10, marginBottom: 8 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 2 }}>
                    <div style={{ fontSize: 11, color: C.muted, fontWeight: "bold" }}>↩️ QUANTITÉS À RETOURNER</div>
                    <button onClick={() => setRetourQtes(Object.fromEntries((h.details_facture.lignes || []).map((l, i) => [i, l.qte])))}
                      style={{ background: "transparent", border: `1px solid ${C.border}`, borderRadius: 6, color: C.text,
                        fontSize: 11, padding: "3px 8px", cursor: "pointer" }}>
                      Tout retourner
                    </button>
                  </div>
                  <div style={{ fontSize: 11, color: C.muted, marginBottom: 6, lineHeight: 1.4 }}>
                    Tape seulement ce que le client rapporte. Les cases sont à zéro :
                    rien ne revient tant que tu n'écris rien.
                  </div>
                  {h.details_facture.lignes.map((l, i) => (
                    <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "4px 0" }}>
                      <span style={{ color: C.text, fontSize: 12 }}>{l.nom} <span style={{ color: C.muted, fontSize: 11 }}>(vendu {l.qte})</span></span>
                      <input type="number" min="0" max={l.qte} value={retourQtes[i] ?? 0}
                        onChange={e => setRetourQtes(prev => ({ ...prev, [i]: e.target.value }))}
                        style={{ width: 50, padding: "4px 6px", background: C.surface, border: `1px solid ${C.border}`, borderRadius: 6, color: C.text, fontSize: 12, textAlign: "center" }} />
                    </div>
                  ))}
                  {(() => {
                    const r = resumeRetour(h);
                    return (
                      <>
                        {/* Ce qui va se passer, écrit avant d'appuyer. Un retour total
                            sur une vente à crédit efface la dette : il se dit. */}
                        <div style={{ fontSize: 11, color: r.pieces > 0 ? C.text : C.muted, margin: "8px 0 6px", lineHeight: 1.4 }}>
                          {r.pieces === 0
                            ? "Rien de sélectionné pour l'instant."
                            : <>Tu rends <strong>{r.pieces} pièce{r.pieces > 1 ? "s" : ""}</strong> pour <strong>{fmt(r.montant)}</strong>
                                {r.tout && <span style={{ color: C.red }}> — c'est la vente entière.</span>}</>}
                        </div>
                        <button onClick={() => validerRetour(h)} disabled={r.pieces === 0}
                          style={{ width: "100%", padding: "8px 0", background: r.pieces === 0 ? C.surface : C.red,
                            color: r.pieces === 0 ? C.muted : "#fff", border: r.pieces === 0 ? `1px solid ${C.border}` : "none",
                            borderRadius: 6, fontWeight: "bold", fontSize: 12, cursor: r.pieces === 0 ? "not-allowed" : "pointer" }}>
                          Valider le retour (rembourse + réintègre le stock)
                        </button>
                      </>
                    );
                  })()}
                </div>
              )}
            </div>
          );})}
          {histoFiltre.length > limite && (
            <button onClick={() => setLimite(l => l + 50)}
              style={{ width: "100%", padding: "11px 0", marginTop: 10, background: "transparent",
                color: C.muted, border: `1px solid ${C.border}`, borderRadius: 8,
                fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
              Afficher 50 de plus ({histoFiltre.length - limite} restantes)
            </button>
          )}
          {/* L'app ne charge pas tout l'historique à l'ouverture : au bout de
              quelques mois ce serait plusieurs mégaoctets à chaque fois, sur
              un téléphone en 3G. On le DIT, au lieu de laisser croire que les
              anciennes opérations ont disparu. */}
          {!toutCharge && joursCharges > 0 && histoFiltre.length > 0 && (
            <div style={{ marginTop: 12, padding: "10px 12px", background: C.surface2,
              borderRadius: 8, border: `1px solid ${C.border}` }}>
              <div style={{ color: C.muted, fontSize: 11, marginBottom: 8, lineHeight: 1.5 }}>
                Seules les opérations des {joursCharges} derniers jours sont chargées,
                pour que l'app reste rapide. Les plus anciennes sont toujours en sécurité.
              </div>
              <button onClick={onToutCharger}
                style={{ width: "100%", padding: "10px 0", background: "transparent",
                  color: C.text, border: `1px solid ${C.border}`, borderRadius: 8,
                  fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                Charger tout l'historique
              </button>
            </div>
          )}
          {histoFiltre.length === 0 && (
            historique.length === 0
              ? <EtatVide compact icone="historique" titre="Aucune opération enregistrée"
                  detail="L'historique se remplit tout seul dès la première vente, dépense ou entrée de stock." />
              : <EtatVide compact icone="recherche" titre="Rien pour ce filtre"
                  detail="Aucune opération ne correspond à la date ou au type choisi."
                  action={() => { setFiltreDate(""); setFiltreType("tous"); }}
                  libelleAction="Voir toutes les opérations" />
          )}
        </div>
      </div>

      <div style={{ textAlign: "center" }}>
        {!showReset ? (
          <button onClick={() => setShowReset(true)}
            style={{ background: "transparent", color: C.muted, border: `1px solid ${C.border}`, padding: "6px 14px", borderRadius: 6, fontSize: 11, cursor: "pointer" }}>
            <Icone nom="supprimer" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />
            Effacer tout l'historique
          </button>
        ) : (
          /* 30 DÉCEMBRE 2026 — REVUE DE COHÉRENCE.

             C'était l'action la plus destructrice de l'application et la
             moins protégée : un clic, « Confirmer la suppression de tout
             l'historique ? », un bouton rouge. Pour comparaison, retirer
             UN SEUL employé affichait quatre lignes d'explications.

             Ce qui manquait n'était pas un clic de plus — c'était de dire
             ce qui se passe. Trois faits, et chacun a sa raison d'être ici :

             COMBIEN. « Tout l'historique » ne veut rien dire ; « 1 840
             opérations » arrête la main.

             LE STOCK NE BOUGE PAS. C'est le piège vicieux : après coup, le
             stock montre 12 sacs qu'aucune opération n'explique. Les
             livres ne retombent plus jamais juste, et personne ne
             comprendra pourquoi six mois plus tard.

             AUCUNE SAUVEGARDE. Supabase en gratuit n'en fait pas. Il le
             sait, mais pas à cet instant précis — et c'est le seul
             instant où ça compte. */
          <div style={{ background: C.surface, padding: 12, borderRadius: 8, border: `2px solid ${C.red}`, textAlign: "left" }}>
            <div style={{ color: C.red, fontSize: 13, fontWeight: "bold", marginBottom: 8 }}>
              <Icone nom="alerte" taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />
              Effacer {histoFiltre.length === historique.length ? "" : "TOUT "}l&apos;historique de cette boutique ?
            </div>
            <div style={{ color: C.text, fontSize: 12, lineHeight: 1.5, marginBottom: 10 }}>
              <b>{historique.length} opération(s)</b> vont être supprimées définitivement.
              {filtreDate || filtreType !== "tous"
                ? <> Le filtre affiché ne protège rien : <b>tout</b> part, pas seulement ce que tu vois.</>
                : null}
              <div style={{ marginTop: 8, color: C.yellow }}>
                <b>Le stock ne sera pas corrigé.</b> Après coup, tes articles garderont
                les quantités d&apos;aujourd&apos;hui sans aucune opération pour les expliquer :
                tes livres ne retomberont plus jamais juste.
              </div>
              <div style={{ marginTop: 8, color: C.muted }}>
                C&apos;est définitif et il n&apos;y a aucune sauvegarde automatique.
                Si tu veux garder une trace, ferme ceci et exporte d&apos;abord.
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, justifyContent: "center" }}>
              {/* Le bouton porte le nombre : on ne clique pas « Confirmer »,
                  on clique « effacer 1 840 opérations ». */}
              <button onClick={resetDonnees}
                aria-label={`Effacer définitivement les ${historique.length} opérations de cette boutique`}
                style={{ background: C.red, color: "#fff", border: "none", padding: "8px 14px", borderRadius: 6, fontSize: 12, fontWeight: "bold", cursor: "pointer" }}>
                Effacer les {historique.length} opérations
              </button>
              <button onClick={() => setShowReset(false)}
                style={{ background: C.surface2, color: C.text, border: `1px solid ${C.border}`, padding: "8px 16px", borderRadius: 6, fontSize: 12, fontWeight: "bold", cursor: "pointer" }}>
                Garder
              </button>
            </div>
          </div>
        )}
      </div>

      {fiche && (
        <FicheOperation
          operation={fiche}
          produits={produits}
          peutModifier={peutModifier}
          peutRetourner={peutRetourner}
          voirBenefice={voirBenefice}
          onFermer={() => setFiche(null)}
          onImprimer={onImprimer}
          onWhatsApp={onWhatsApp}
          /* Le retour rouvre le panneau de retour déjà en place dans la
             liste : la fiche se ferme, l'ancien chemin reprend la main. */
          onRetour={(h) => ouvrirRetour(h)}
          onModifier={onModifier}
          onSupprimer={(h) => setSupprId(h.id)}
          onAnnulerEntree={annulerEntree}
        />
      )}
    </div>
  );
}
