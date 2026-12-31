import { useState, useEffect, useCallback, useMemo } from "react";
import { C, fmt, today, todayISO, styleCarte, envoyerWhatsApp } from "../theme";
import { Icone } from "../icones";
import { supabase } from "../supabase";
import { rendreAuStock } from "../operations";
import { bonDeCommande, messageCommande } from "../bons";
import { partagerDocumentImage, PAS_DE_PARTAGE } from "../imageDocument";
import CatalogueArticles from "./CatalogueArticles";
import { msgErreur } from "../erreurs";
import { estIndisponible, estLocal, lireLocal, ajouterLocal, majLocal, fusionnerLocal } from "../fallback";
import { trouverArticleParNom, raisonIntrouvable } from "../articleParNom";

// Bons de commande d'achat : en-tête (fournisseur, prévu le) + lignes (article, qté, prix),
// avec réception (totale ou partielle) qui ajoute au stock.
const ilyaJours = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().split("T")[0]; };

/* TOUTES LES BOUTIQUES D'UN COUP — EN LECTURE SEULE.

   Cet écran répondait « Choisis une boutique précise » en vue globale.
   Signalé le 21 déc. 2026 en comparant Gollam à un logiciel concurrent où
   chaque liste porte un filtre « toutes les boutiques » qui marche.

   ON LIT, ON N'ÉCRIT PAS : enregistrer demande de savoir DANS QUELLE
   boutique on agit, et proposer le geste sans boutique choisie, c'est
   fabriquer l'erreur. */
export default function BonsCommande({ produits, vignettes = {}, avecVoix, chargerVoix, fournisseurs = [], boutiqueId, boutiqueIds = null, nomsBoutiques = {}, monNom, onRefresh, onStatut }) {
  const estGlobal = Array.isArray(boutiqueIds) && boutiqueIds.length > 0;
  const cleIds = estGlobal ? boutiqueIds.join(",") : (boutiqueId ? String(boutiqueId) : "");
  const [bons, setBons] = useState([]);
  const [dDebut, setDDebut] = useState(ilyaJours(30));
  const [dFin, setDFin] = useState(todayISO());
  const [fFiltre, setFFiltre] = useState("tous");
  const [creation, setCreation] = useState(false);
  const [receptionId, setReceptionId] = useState(null);
  const [recQtes, setRecQtes] = useState({});

  // Form création
  const [fournisseurId, setFournisseurId] = useState("");
  const [prevuLe, setPrevuLe] = useState(todayISO());
  const [lignes, setLignes] = useState([]);
  const [qte, setQte] = useState("1");
  const [prix, setPrix] = useState("");
  const [selProduit, setSelProduit] = useState(null);
  const [catalogueOuvert, setCatalogueOuvert] = useState(false);
  const [nouveauNom, setNouveauNom] = useState("");
  const [creerOuvert, setCreerOuvert] = useState(false);
  const [enCours, setEnCours] = useState(false);

  const charger = useCallback(async () => {
    const ids = cleIds ? cleIds.split(",") : [];
    if (ids.length === 0) { setBons([]); return; }
    const cle = `bons_commande_${ids[0]}`;
    const { data, error } = await supabase.from("bons_commande").select("*").in("boutique_id", ids)
      .gte("date", dDebut).lte("date", dFin).order("created_at", { ascending: false });
    /* Le repli hors-ligne ne vaut que pour UNE boutique : le cache local
       est rangé par boutique, et le mélanger donnerait une liste fausse. */
    if (error) { setBons(estIndisponible(error) && !estGlobal ? lireLocal(cle) : []); return; }
    setBons(estGlobal ? (data || []) : fusionnerLocal(cle, data));
  }, [cleIds, estGlobal, dDebut, dFin]);
  useEffect(() => { charger(); }, [charger]);

  const filtres = useMemo(() => bons.filter(b => fFiltre === "tous" || String(b.fournisseur_id) === fFiltre), [bons, fFiltre]);

  const totalForm = lignes.reduce((s, l) => s + l.qte * l.prix, 0);
  const ajouterLigne = () => {
    if (!selProduit) { onStatut && onStatut("⚠️ Choisis un article."); return; }
    const q = Math.max(1, parseInt(qte) || 1), p = Math.max(0, parseInt(prix) || selProduit.prix_achat || 0);
    setLignes(prev => {
      const i = prev.findIndex(l => l.nom.toLowerCase() === selProduit.nom.toLowerCase());
      if (i >= 0) { const c = [...prev]; c[i] = { ...c[i], qte: c[i].qte + q }; return c; }
      return [...prev, { nom: selProduit.nom, qte: q, prix: p, qte_recue: 0 }];
    });
    setSelProduit(null); setQte("1"); setPrix(""); setNouveauNom(""); setCreerOuvert(false);
  };
  const retirerLigne = (nom) => setLignes(prev => prev.filter(l => l.nom !== nom));

  const enregistrer = async () => {
    if (lignes.length === 0) { onStatut && onStatut("⚠️ Ajoute au moins un article."); return; }
    setEnCours(true);
    const f = fournisseurs.find(x => String(x.id) === fournisseurId);
    const row = {
      boutique_id: boutiqueId, fournisseur_id: fournisseurId || null, fournisseur_nom: f?.nom || "—",
      date: todayISO(), prevu_le: prevuLe, statut: "en_attente", montant: totalForm, lignes, cree_par: monNom,
    };
    const { error } = await supabase.from("bons_commande").insert(row);
    setEnCours(false);
    if (error && !estIndisponible(error)) { onStatut && onStatut(msgErreur(error)); return; }
    // Table absente ou hors-ligne : on garde le bon en local, il reste utilisable.
    if (error) ajouterLocal(`bons_commande_${boutiqueId}`, row);
    setCreation(false); setLignes([]); setFournisseurId(""); setPrevuLe(todayISO());
    onStatut && onStatut("✅ Bon de commande créé.");
    charger();
  };

  // Réception : ajoute au stock les quantités reçues, met à jour le statut
  const ouvrirReception = (b) => {
    setReceptionId(b.id);
    const init = {};
    (b.lignes || []).forEach((l, i) => { init[i] = Math.max(0, (l.qte || 0) - (l.qte_recue || 0)); });
    setRecQtes(init);
  };
  const validerReception = async (b) => {
    /* MÊME DÉFAUT QUE LA RÉCEPTION DE STOCK, PAR UNE AUTRE PORTE.

       Corrigé dans operations.js pour l'écran de réception ; ce chemin-ci
       l'avait aussi et je l'avais manqué. Le bon passait en « reçu », la
       quantité reçue était notée sur la ligne, et le stock n'avait pas
       bougé : la marchandise livrée est sur l'étagère, absente de
       l'application, et le bon dit qu'elle est arrivée. Plus moyen de
       retrouver l'origine de l'écart ensuite.

       On note chaque article dont le stock a résisté, et SA LIGNE N'EST PAS
       marquée reçue : le bon reste ouvert, donc la réception est
       recommençable sans compter le stock en double. */
    const nouvellesLignes = [];
    const rates = [];
    for (let i = 0; i < (b.lignes || []).length; i++) {
      const l = b.lignes[i];
      const recu = Math.min(parseInt(recQtes[i]) || 0, (l.qte || 0) - (l.qte_recue || 0));
      let entre = recu;
      if (recu > 0) {
        /* DEUX ARTICLES DU MÊME NOM NE DOIVENT PAS EN FAIRE UN TROISIÈME.
           La recherche échouait en silence, la branche « inconnu »
           insérait une ligne de plus, et la réception suivante
           recommençait. Voir src/articleParNom.js. */
        const r = await trouverArticleParNom(boutiqueId, l.nom, "id, stock");
        if (r.erreur || r.plusieurs) {
          rates.push(raisonIntrouvable(r, l.nom)); entre = 0;
        } else {
          const prod = r.produit;
          /* 30 déc. 2026 — l'addition se perdait si une vente passait entre la
             lecture et l'écriture. Le stock passe par le chemin verrouillé ; le
             prix d'achat, lui, n'est pas un compteur : on peut l'écrire à part. */
          const { error: eStock } = prod
            ? await rendreAuStock(prod.id, recu).then(async (r) => {
                if (r.ok && l.prix) await supabase.from("produits").update({ prix_achat: l.prix }).eq("id", prod.id);
                return { error: r.ok ? null : { message: r.err } };
              })
            : await supabase.from("produits").insert({ boutique_id: boutiqueId, nom: l.nom, prix_achat: l.prix || 0, prix_vente: 0, stock: recu });
          if (eStock) { rates.push(`« ${l.nom} » : ${eStock.message}`); entre = 0; }
        }
      }
      nouvellesLignes.push({ ...l, qte_recue: (l.qte_recue || 0) + entre });
    }
    const toutRecu = nouvellesLignes.every(l => (l.qte_recue || 0) >= (l.qte || 0));
    const partiel = nouvellesLignes.some(l => (l.qte_recue || 0) > 0);
    const maj = { lignes: nouvellesLignes, statut: toutRecu ? "recu" : partiel ? "recu_partiel" : "en_attente" };
    if (estLocal(b.id)) majLocal(`bons_commande_${boutiqueId}`, b.id, maj);
    else {
      const { error } = await supabase.from("bons_commande").update(maj).eq("id", b.id);
      if (error && estIndisponible(error)) majLocal(`bons_commande_${boutiqueId}`, b.id, maj);
    }
    setReceptionId(null); setRecQtes({});
    // On ne dit « stock mis à jour » que si c'est vrai. Les lignes ratées
    // sont restées non reçues : le bon reste ouvert, recommençable.
    onStatut && onStatut(rates.length
      ? `⚠️ Réception enregistrée, MAIS le stock n'a pas pu être mis à jour pour : ${[...new Set(rates)].join(", ")}. Ces lignes restent à recevoir — refais la réception pour elles.`
      : "✅ Réception enregistrée, stock mis à jour.");
    onRefresh && onRefresh();
    charger();
  };

  /* ─── SORTIR LE BON ───
     30 décembre 2026, revue de cohérence. Cet écran enregistrait la
     commande et ne savait pas la sortir : le fournisseur ne recevait
     donc rien, alors que l'écran Réassort, lui, envoyait les siennes.
     Deux chemins pour commander, un seul avec un papier.

     AVEC LES PRIX, contrairement aux bons de transfert et de sortie. Un
     bon de commande est un engagement : le fournisseur connaît déjà ses
     propres prix, et le patron a besoin de voir à quoi il s'engage. Ce
     sont des prix d'achat, donc aucune marge n'est exposée. */
  const sortirLeBon = async (b) => {
    const bon = bonDeCommande({
      lignes: b.lignes || [],
      fournisseurNom: b.fournisseur_nom || "",
      fournisseurTel: b.fournisseur_tel || "",
      date: b.date || today(),
      numero: b.id,
      statut: b.statut === "recu" ? "recue" : b.statut,
    });
    if (!bon) { onStatut && onStatut("⚠️ Cette commande n'a aucune ligne."); return; }
    const laBoutique = { nom: nomsBoutiques?.[String(b.boutique_id)] || "Ma boutique" };
    const msg = messageCommande({
      lignes: b.lignes || [], fournisseurNom: b.fournisseur_nom || "",
      boutiqueNom: laBoutique.nom, date: b.date || today(),
    });
    const partage = await partagerDocumentImage(bon, laBoutique, msg, onStatut);
    if (partage === PAS_DE_PARTAGE) envoyerWhatsApp(b.fournisseur_tel || "", msg);
  };

  const badge = (s) => {
    const m = { en_attente: { c: C.yellow, t: "En attente" }, recu_partiel: { c: C.blue, t: "Reçu partiel" }, recu: { c: C.green, t: "Reçu" } }[s] || { c: C.muted, t: s };
    return <span style={{ background: m.c + "22", color: m.c, border: `1px solid ${m.c}55`, borderRadius: 12, padding: "2px 8px", fontSize: 11, fontWeight: "bold" }}>{m.t}</span>;
  };
  const recuTexte = (b) => { const q = (b.lignes || []).reduce((s, l) => s + (l.qte || 0), 0); const r = (b.lignes || []).reduce((s, l) => s + (l.qte_recue || 0), 0); return `${r}/${q}`; };

  return (
    <div style={{ padding: "0 12px 12px" }}>
      {/* FILTRES */}
      <div style={{ ...styleCarte(), padding: 12, marginBottom: 12, display: "flex", gap: 8, flexWrap: "wrap" }}>
        <input type="date" value={dDebut} onChange={e => setDDebut(e.target.value)} style={inp} />
        <input type="date" value={dFin} onChange={e => setDFin(e.target.value)} style={inp} />
        <select value={fFiltre} onChange={e => setFFiltre(e.target.value)} style={{ ...inp, flex: 1 }}>
          <option value="tous">Tous les fournisseurs</option>
          {fournisseurs.map(f => <option key={f.id} value={f.id}>{f.nom}</option>)}
        </select>
      </div>

      {estGlobal && (
        <div style={{ background: C.surface, borderRadius: 8, border: `1px solid ${C.border}`, padding: 10, marginBottom: 10, fontSize: 12, color: C.muted }}>
          <Icone nom="boutique" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />
          Les commandes de toutes tes boutiques. Pour en créer ou en réceptionner une, choisis la boutique en haut.
        </div>
      )}

      {estGlobal ? null : !creation ? (
        <button onClick={() => setCreation(true)} style={{ width: "100%", padding: 11, marginBottom: 12, background: C.green, color: C.bg, border: "none", borderRadius: 8, fontWeight: "bold", fontSize: 13, cursor: "pointer" }}>
          + Créer un bon de commande d'achat
        </button>
      ) : (
        <div style={{ background: C.surface, borderRadius: 8, border: `1px solid ${C.green}55`, padding: 14, marginBottom: 12 }}>
          <div style={{ fontWeight: "bold", color: C.text, fontSize: 13, marginBottom: 10 }}><Icone nom="historique" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />Nouveau bon de commande</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 10 }}>
            <div><label style={lbl}>FOURNISSEUR</label>
              <select value={fournisseurId} onChange={e => setFournisseurId(e.target.value)} style={inp}>
                <option value="">— Choisir —</option>
                {fournisseurs.map(f => <option key={f.id} value={f.id}>{f.nom}</option>)}
              </select>
            </div>
            <div><label style={lbl}>PRÉVU LE</label><input type="date" value={prevuLe} onChange={e => setPrevuLe(e.target.value)} style={inp} /></div>
          </div>
          <label style={lbl}>AJOUTER UN ARTICLE</label>
          {/* LE MEME ECRAN DE CHOIX QUE PARTOUT AILLEURS.

              Cet écran gardait le petit menu déroulant alors que la vente,
              la réception de stock et le bon de vente montrent les photos en
              plein écran. Aligné le 21 déc. 2026, à la suite de « bon des
              ventes, c'est différent de l'écran saisie de vente ».

              UN SEUL ARTICLE A LA FOIS, donc le catalogue se referme dès
              qu'il est pris : ici la quantité et le prix d'achat se tapent
              APRES le choix, puis « Ajouter l'article » pose la ligne. */}
          <button type="button" onClick={() => setCatalogueOuvert(true)}
            style={{ width: "100%", display: "flex", alignItems: "center", gap: 9,
              background: C.surface, border: `1px solid ${selProduit ? C.green + "88" : C.border}`,
              borderRadius: 9, padding: "9px 11px", cursor: "pointer", textAlign: "left" }}>
            {selProduit && vignettes[selProduit.id]
              ? <img src={vignettes[selProduit.id]} alt="" style={{ width: 34, height: 34, borderRadius: 7, objectFit: "cover", flexShrink: 0 }} />
              : <span style={{ color: C.muted, display: "inline-flex", flexShrink: 0 }}><Icone nom="recherche" taille={16} /></span>}
            <span style={{ flex: 1, minWidth: 0, fontSize: 14, color: selProduit ? C.text : C.muted,
              overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {selProduit ? selProduit.nom : "Quel article veux-tu commander ?"}
            </span>
            {selProduit && <span style={{ color: C.muted, fontSize: 11, flexShrink: 0 }}>changer</span>}
          </button>

          {/* L'ARTICLE QU'ON N'A PAS ENCORE. Il a toute sa place ici : on
              commande chez le fournisseur précisément ce qu'on n'a pas en
              stock. Ce chemin existait via `autoriserNouveau` du menu
              déroulant — il reste entier, il ne gêne simplement plus le
              choix courant. */}
          {creerOuvert || nouveauNom ? (
            <div style={{ marginTop: 7 }}>
              <input value={nouveauNom} autoFocus
                onChange={e => {
                  setNouveauNom(e.target.value);
                  setSelProduit(e.target.value.trim()
                    ? { id: "new_" + e.target.value.trim(), nom: e.target.value.trim(), prix_achat: 0 }
                    : null);
                }}
                placeholder="Nom du nouvel article"
                aria-label="Nom du nouvel article"
                style={{ width: "100%", boxSizing: "border-box", background: C.surface,
                  border: `1px solid ${C.border}`, borderRadius: 9, padding: "9px 11px",
                  color: C.text, fontSize: 14 }} />
              {nouveauNom.trim() && (
                <div style={{ fontSize: 11, color: C.green, marginTop: 4 }}>
                  <Icone nom="ajouter" taille={12} style={{ verticalAlign: -2, marginRight: 4 }} />
                  Nouvel article : « {nouveauNom.trim()} »
                </div>
              )}
              <button type="button" onClick={() => { setNouveauNom(""); setCreerOuvert(false); setSelProduit(null); }}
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
          )}

          {catalogueOuvert && (
            <CatalogueArticles
              produits={produits} vignettes={vignettes}
              avecVoix={avecVoix} chargerVoix={chargerVoix}
              panier={[]}
              onAjouter={p => {
                setSelProduit(p); setNouveauNom(""); setCreerOuvert(false);
                setPrix(String(p.prix_achat || ""));
                setCatalogueOuvert(false);
              }}
              onFermer={() => setCatalogueOuvert(false)}
            />
          )}
          {/* Deux champs et un bouton sur une seule rangée : une colonne
              `1fr` ne descend pas sous la largeur de son contenu, donc le
              bouton « + » était poussé hors de l'écran. `minmax(0, 1fr)`
              autorise les champs à rétrécir, et le bouton passe en dessous,
              avec son nom écrit au lieu d'un « + » muet. */}
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 8, margin: "8px 0" }}>
            <div><label style={lbl}>QTÉ</label><input type="number" min="1" inputMode="numeric" value={qte} onChange={e => setQte(e.target.value)} style={inp} /></div>
            <div><label style={lbl}>PRIX ACHAT</label><input type="number" inputMode="numeric" value={prix} onChange={e => setPrix(e.target.value)} placeholder="0" style={inp} /></div>
          </div>
          <button onClick={ajouterLigne}
            style={{ width: "100%", minHeight: 44, marginBottom: 10, background: C.green + "22", color: C.green,
              border: `1px solid ${C.green}55`, borderRadius: 8, fontWeight: 700, cursor: "pointer", fontSize: 13 }}>
            + Ajouter l'article
          </button>
          {lignes.map(l => (
            <div key={l.nom} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "5px 0", borderBottom: `1px solid ${C.border}`, fontSize: 12 }}>
              <span style={{ color: C.text }}>{l.qte}× {l.nom} <span style={{ color: C.muted }}>@ {fmt(l.prix)}</span></span>
              <span style={{ display: "flex", gap: 8, alignItems: "center" }}><b style={{ color: C.green }}>{fmt(l.qte * l.prix)}</b>
                <button onClick={() => retirerLigne(l.nom)} aria-label="Retirer la ligne" style={{ background: C.red + "22", color: C.red, border: "none", borderRadius: 8, padding: "8px 11px", fontSize: 13, cursor: "pointer" }}><Icone nom="fermer" taille={16} /></button></span>
            </div>
          ))}
          <div style={{ display: "flex", justifyContent: "space-between", margin: "10px 0", fontWeight: "bold", color: C.text }}>
            <span>TOTAL</span><span style={{ color: C.green }}>{fmt(totalForm)}</span>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={() => { setCreation(false); setLignes([]); }} style={{ padding: "10px 14px", background: C.surface2, color: C.muted, border: `1px solid ${C.border}`, borderRadius: 8, cursor: "pointer", fontSize: 13 }}>Annuler</button>
            <button onClick={enregistrer} disabled={enCours} style={{ flex: 1, padding: 10, background: enCours ? C.muted : C.green, color: C.bg, border: "none", borderRadius: 8, fontWeight: "bold", fontSize: 14, cursor: "pointer" }}>{enCours ? "..." : "Enregistrer le bon"}</button>
          </div>
        </div>
      )}

      {/* LISTE */}
      <div style={{ ...styleCarte(), padding: 14 }}>
        <div style={{ color: C.muted, fontWeight: "bold", fontSize: 11, marginBottom: 10 }}><Icone nom="inventaire" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />BONS DE COMMANDE ({filtres.length})</div>
        {filtres.length === 0 && <div style={{ color: C.muted, fontSize: 12, fontStyle: "italic" }}>Aucun bon de commande sur la période.</div>}
        {filtres.map(b => (
          <div key={b.id} style={{ padding: "10px 0", borderBottom: `1px solid ${C.border}` }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <div>
                <div style={{ color: C.text, fontSize: 13, fontWeight: "bold" }}>{b.fournisseur_nom || "—"}</div>
                <div style={{ color: C.muted, fontSize: 11 }}>Créé {b.date} · Prévu {b.prevu_le || "—"} · Reçu {recuTexte(b)}</div>
                {/* SANS LE NOM DE LA BOUTIQUE, une liste mélangée est
                    illisible : on voit la ligne sans savoir où aller. */}
                {estGlobal && (
                  <div style={{ color: C.muted, fontSize: 11, marginTop: 2 }}>
                    <Icone nom="boutique" taille={11} style={{ verticalAlign: -2, marginRight: 4 }} />
                    {nomsBoutiques[String(b.boutique_id)] || "Boutique"}
                  </div>
                )}
              </div>
              <div style={{ textAlign: "right" }}>
                <div style={{ color: C.green, fontWeight: "bold", fontSize: 13 }}>{fmt(b.montant)}</div>
                <div style={{ marginTop: 3, display: "flex", alignItems: "center", gap: 6, justifyContent: "flex-end" }}>
                  {badge(b.statut)}
                  {/* Le papier, même pour une commande déjà reçue : le bon dit
                      alors qu'elle est entrée au stock, et il sert de trace. */}
                  <button onClick={() => sortirLeBon(b)}
                    aria-label={`Sortir le bon de commande de ${b.fournisseur_nom || "ce fournisseur"} du ${b.date}`}
                    style={{ padding: "4px 8px", background: C.surface2, color: C.muted, border: `1px solid ${C.border}`, borderRadius: 6, cursor: "pointer", fontSize: 12 }}>
                    <Icone nom="imprimer" taille={13} style={{ verticalAlign: -2 }} />
                  </button>
                </div>
              </div>
            </div>
            {b.statut !== "recu" && (
              <button onClick={() => receptionId === b.id ? setReceptionId(null) : ouvrirReception(b)}
                style={{ marginTop: 8, background: C.blue + "18", color: C.blue, border: `1px solid ${C.blue}44`, borderRadius: 6, padding: "5px 10px", fontSize: 11, fontWeight: "bold", cursor: "pointer" }}>
                <Icone nom="livraison" taille={13} /> Réceptionner
              </button>
            )}
            {receptionId === b.id && (
              <div style={{ background: C.surface2, borderRadius: 8, border: `1px solid ${C.blue}44`, padding: 10, marginTop: 8 }}>
                <div style={{ fontSize: 11, color: C.muted, fontWeight: "bold", marginBottom: 6 }}>QUANTITÉS REÇUES</div>
                {(b.lignes || []).map((l, i) => {
                  const restant = (l.qte || 0) - (l.qte_recue || 0);
                  return (
                    <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "4px 0" }}>
                      <span style={{ color: C.text, fontSize: 12 }}>{l.nom} <span style={{ color: C.muted, fontSize: 11 }}>(reste {restant})</span></span>
                      <input type="number" min="0" max={restant} value={recQtes[i] ?? restant}
                        onChange={e => setRecQtes(p => ({ ...p, [i]: e.target.value }))}
                        style={{ width: 56, padding: "4px 6px", background: C.surface, border: `1px solid ${C.border}`, borderRadius: 6, color: C.text, fontSize: 12, textAlign: "center" }} disabled={restant <= 0} />
                    </div>
                  );
                })}
                <button onClick={() => validerReception(b)} style={{ width: "100%", marginTop: 8, padding: "8px 0", background: C.green, color: C.bg, border: "none", borderRadius: 6, fontWeight: "bold", fontSize: 12, cursor: "pointer" }}>
                  J'ai bien reçu (ajoute au stock)
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// `width: 100%` est indispensable : sans elle un champ garde sa largeur
// naturelle (~167 px) dans une colonne plus étroite, et pousse tout ce qui
// suit hors de l'écran — c'est ce qui faisait sortir le bouton « + ».
const inp = { width: "100%", minHeight: 44, padding: "10px 12px", background: "var(--surface2)", border: "1px solid var(--border)", borderRadius: 12, color: "var(--text)", fontSize: 13, boxSizing: "border-box" };
const lbl = { display: "block", fontSize: 11, color: "var(--muted)", fontWeight: 500, marginBottom: 4 };
