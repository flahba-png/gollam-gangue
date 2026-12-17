import { useState, useEffect, useCallback, useMemo } from "react";
import ClientSelect from "./ClientSelect";
import { C, fmt, today , styleCarte} from "../theme";
import { Icone } from "../icones";
import { supabase } from "../supabase";
import { fusionnerParTel, normNom } from "../clients";
import { lireTout } from "../pagination";
import { partagerDocumentImage, PAS_DE_PARTAGE } from "../imageDocument";
import { imprimerDocument, envoyerDocumentWhatsApp, envoyerDocumentSMS, LIBELLE_DOC, texteDocument } from "../documents";
import { t } from "../i18n";

const PREFIX = { devis: "DEV", facture: "FAC", bon_livraison: "BL" };

export default function Documents({ produits, boutiqueActive, boutique, credits = [], historique = [], clientsExtra = [], onStatut, prefill, onPrefillDone }) {
  const TYPES = [
    { id: "devis", label: `📝 ${t("devis")}` },
    { id: "facture", label: `🧾 ${t("facture")}` }, // identifiant "facture" conservé en base
    { id: "bon_livraison", label: `🚚 ${t("bon_livr")}` },
  ];
  const [type, setType] = useState("facture");
  const [creation, setCreation] = useState(false);
  const [docs, setDocs] = useState([]);

  // Form
  const [client, setClient] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [lignes, setLignes] = useState([]);
  const [produitId, setProduitId] = useState("");
  const [libreNom, setLibreNom] = useState("");
  const [qte, setQte] = useState("1");
  const [pu, setPu] = useState("");
  const [remise, setRemise] = useState("");
  const [validite, setValidite] = useState("");
  const [notes, setNotes] = useState("");
  const [enCours, setEnCours] = useState(false);

  const tauxTva = parseFloat(boutiqueActive?.taux_tva) || 0;

  // Clients connus (crédits + ventes nominatives + documents existants)
  const clientsConnus = useMemo(() => {
    const map = new Map();
    const add = (nom, phone) => {
      if (!nom || nom === "Client Comptoir" || nom === "Client") return;
      const k = nom.trim().toLowerCase();
      if (!map.has(k)) map.set(k, { nom: nom.trim(), phone: phone || "" });
      else if (phone && !map.get(k).phone) map.get(k).phone = phone;
    };
    credits.forEach(c => add(c.client, c.client_phone));
    historique.forEach(h => add(h.details_facture?.client, h.details_facture?.clientPhone));
    docs.forEach(d => add(d.client, d.client_phone));
    clientsExtra.forEach(c => add(c.nom, c.phone));
    /* Même règle que partout ailleurs : le numéro fait foi. Sans ça, la
       personne notée sous deux orthographes apparaît deux fois dans le
       champ client, et choisir celle qui n'a pas le numéro produit un devis
       ou une facture sans numéro — un document qu'on ne peut ni envoyer ni
       rattacher à qui que ce soit. */
    return fusionnerParTel([...map.values()]).sort((a, b) => a.nom.localeCompare(b.nom));
  }, [credits, historique, docs, clientsExtra]);

  const charger = useCallback(async () => {
    if (!boutiqueActive) return;
    const { data, error } = await supabase.from("documents").select("*").eq("boutique_id", boutiqueActive.id).order("created_at", { ascending: false });
    // Une liste vide par panne réseau se lisait comme « aucun document ».
    if (error) { onStatut("⚠️ Documents illisibles (réseau ?). La liste peut être incomplète."); return; }
    setDocs(data || []);
  }, [boutiqueActive]);

  useEffect(() => { charger(); }, [charger]);

  // Préremplissage depuis un autre écran (ex: bouton Devis du Suivi Client)
  useEffect(() => {
    if (!prefill) return;
    if (prefill.type) setType(prefill.type);
    if (prefill.client) setClient(prefill.client);
    if (prefill.phone) setClientPhone(prefill.phone);
    setCreation(true);
    onPrefillDone && onPrefillDone();
  }, [prefill]); // eslint-disable-line react-hooks/exhaustive-deps

  const reset = () => { setClient(""); setClientPhone(""); setLignes([]); setProduitId(""); setLibreNom(""); setQte("1"); setPu(""); setRemise(""); setValidite(""); setNotes(""); };

  const ajouterLigne = () => {
    const prod = produits.find(p => String(p.id) === String(produitId));
    const nom = prod ? prod.nom : libreNom.trim();
    if (!nom) { onStatut("⚠️ Choisis un produit ou tape un nom."); return; }
    const q = parseInt(qte) || 1;
    const prix = parseInt(pu) || (prod?.prix_vente || 0);
    setLignes(prev => [...prev, { nom, qte: q, pu: prix }]);
    setProduitId(""); setLibreNom(""); setQte("1"); setPu("");
  };

  const sousTotal = lignes.reduce((s, l) => s + l.qte * l.pu, 0);
  const remiseF = Math.min(parseInt(remise) || 0, sousTotal);
  const ht = sousTotal - remiseF;
  const tvaF = Math.round(ht * tauxTva / 100);
  const ttc = ht + tvaF;

  // Numérotation conforme : séquence continue par type, jamais réutilisée
  // (même après suppression), avec l'année. Ex : FA-2026-0012.
  /* TROIS TROUS DANS CETTE FONCTION, ET ELLE FABRIQUE UN JUSTIFICATIF
     DE VENTE. Elle lisait TOUS les numéros du type, puis en cherchait le
     plus grand côté téléphone :

       1. L'erreur était ignorée. Réseau faible — le quotidien ici — et
          `data` arrivait vide : le maximum tombait à 0 et le numéro
          REPARTAIT À 0001, sur un document déjà émis.
       2. Aucune borne. PostgREST coupe à 1 000 lignes : au-delà de
          1 000 documents, le maximum était cherché dans 1 000 lignes
          arbitraires, donc plus bas que le vrai.
       3. Rien en base. `numero text`, sans contrainte d'unicité : la
          base acceptait deux fois le même numéro sans broncher.

     Deux « BON DE VENTE » au même numéro, c'est une comptabilité fausse
     et un justificatif qui ne prouve plus rien.

     Le tri et la limite se font maintenant EN BASE : une seule ligne
     revient, le plafond des 1 000 ne s'applique plus, et c'est moins de
     données sur le réseau. Le tri est alphabétique sur un numéro à
     chiffres cadrés sur quatre positions (0001 … 9999), donc l'ordre du
     texte suit l'ordre des nombres. Au-delà de 9999 il cesserait de le
     suivre : on retombe alors sur la lecture complète, bornée.

     Et SURTOUT : en cas d'erreur, on ne devine pas. On refuse. */
  const prochainNumero = async (t) => {
    const prefixe = `${PREFIX[t]}-${new Date().getFullYear()}`;
    const numeroDe = (v) => parseInt(String(v || "").match(/(\d+)\s*$/)?.[1] || "0", 10);

    const { data, error } = await supabase.from("documents").select("numero")
      .eq("boutique_id", boutiqueActive.id).eq("type", t)
      .order("numero", { ascending: false }).limit(1);

    // Pas de numéro inventé sur une lecture ratée : l'appelant renonce.
    if (error) return null;

    const dernier = numeroDe(data?.[0]?.numero);
    if (dernier < 9999) {
      return `${prefixe}-${String(dernier + 1).padStart(4, "0")}`;
    }

    /* Passé 9999, le tri texte ne suit plus les nombres (« 10000 » se
       classe avant « 9999 »). On relit tout, par tranches. */
    const r = await lireTout(() => supabase.from("documents").select("numero")
      .eq("boutique_id", boutiqueActive.id).eq("type", t).order("numero"));
    if (r.error) return null;
    const max = (r.data || []).reduce((m, d) => Math.max(m, numeroDe(d.numero)), 0);
    return `${prefixe}-${String(max + 1).padStart(4, "0")}`;
  };

  const enregistrer = async () => {
    if (lignes.length === 0) { onStatut("⚠️ Ajoute au moins une ligne."); return; }
    setEnCours(true);
    const numero = await prochainNumero(type);
    /* Mieux vaut un document non créé qu'un document au numéro d'un
       autre : le commerçant réessaie, il ne découvre pas un doublon
       dans sa comptabilité six mois plus tard. */
    if (!numero) {
      setEnCours(false);
      onStatut("❌ Numéro introuvable (réseau ?). Rien n'a été enregistré — réessaie.");
      return;
    }
    /* L'ERREUR DE L'INSERTION ÉTAIT IGNORÉE, et l'écran annonçait
       « ✅ créé » quoi qu'il arrive. Réseau coupé : le commerçant
       rangeait son téléphone, convaincu d'avoir son justificatif, et le
       document n'existait nulle part.

       LE CODE 23505 EST LE REFUS DE LA CONTRAINTE D'UNICITÉ (migration
       57). Il signifie que quelqu'un d'autre a pris ce numéro entre
       notre lecture et notre écriture — deux caisses au même instant.
       Ce n'est pas une panne : il suffit de redemander un numéro. On
       réessaie une fois, puis on renonce en le disant, pour ne pas
       boucler si le refus vient d'autre chose. */
    const ecrire = (num) => supabase.from("documents").insert({
      boutique_id: boutiqueActive.id, type, numero: num,
      client: client.trim() || "Client", client_phone: clientPhone.trim(),
      lignes, remise: remiseF, taux_tva: tauxTva,
      total_ht: ht, total_ttc: ttc,
      statut: type === "devis" ? "en_attente" : type === "facture" ? "impayee" : "a_livrer",
      date: today(), validite: validite || null, notes: notes.trim() || null,
    }).select().single();

    let num = numero;
    let { data, error } = await ecrire(num);

    if (error?.code === "23505") {
      const autre = await prochainNumero(type);
      if (autre) { num = autre; ({ data, error } = await ecrire(num)); }
    }

    setEnCours(false);
    if (error) {
      onStatut(`❌ ${LIBELLE_DOC[type]} NON enregistré (${error.message}). Rien n'a été écrit — réessaie.`);
      return;
    }
    reset(); setCreation(false);
    onStatut(`✅ ${LIBELLE_DOC[type]} ${num} créé.`);
    charger();
    if (data) ouvrir(data);
  };

  /* L'image part AVEC le message : navigator.share accepte les deux, et
     WhatsApp pose le texte sous l'image. Le patron : « on peut garder le
     message en même temps ». */
  const partagerImage = (d) => () =>
    partagerDocumentImage(d, boutique, texteDocument(d, boutique), onStatut);

  const ouvrir = (d) => imprimerDocument(d, boutique, { partager: partagerImage(d) });

  const changerStatut = async (doc, statut) => {
    // Marquer une facture payée sans vérifier, c'est croire qu'un client a
    // réglé alors que rien n'a bougé en base.
    const { error } = await supabase.from("documents").update({ statut }).eq("id", doc.id);
    if (error) { onStatut(`❌ Le statut de ${doc.numero} n'a pas changé (${error.message}).`); return; }
    charger();
  };

  // Transforme un document en un autre type (devis→facture/bon, bon→facture, facture→bon…)
  const convertir = async (doc, nouveauType) => {
    const numero = await prochainNumero(nouveauType);
    const statutInit = nouveauType === "facture" ? "impayee" : nouveauType === "bon_livraison" ? "a_livrer" : "en_attente";
    const { error: errNouveau } = await supabase.from("documents").insert({
      boutique_id: boutiqueActive.id, type: nouveauType, numero,
      client: doc.client, client_phone: doc.client_phone,
      lignes: doc.lignes, remise: doc.remise, taux_tva: doc.taux_tva,
      total_ht: doc.total_ht, total_ttc: doc.total_ttc,
      statut: statutInit, date: today(), notes: doc.notes,
    });
    if (errNouveau) {
      onStatut(`❌ La conversion a échoué (${errNouveau.message}). ${doc.numero} est resté tel quel.`);
      return;
    }
    // On marque la source comme traitée. Si ce marquage échoue, le devis
    // reste « en attente » et peut être converti une seconde fois : deux
    // factures pour une seule vente, avec deux numéros différents.
    if (doc.type === "devis") {
      const { error: errSource } = await supabase.from("documents").update({ statut: "accepte" }).eq("id", doc.id);
      if (errSource) {
        onStatut(`⚠️ ${LIBELLE_DOC[nouveauType]} ${numero} bien créé, MAIS ${doc.numero} est resté « en attente » (${errSource.message}). Ne le reconvertis pas, tu aurais deux documents pour une seule vente.`);
        setType(nouveauType); charger();
        return;
      }
    }
    onStatut(`✅ ${LIBELLE_DOC[doc.type]} → ${LIBELLE_DOC[nouveauType].toLowerCase()} ${numero}.`);
    setType(nouveauType);
    charger();
  };

  const supprimer = async (doc) => {
    // Conformité fiscale : une facture émise ne se supprime pas (numérotation
    // ininterrompue) — elle s'annule par un avoir ou se marque annulée.
    if (doc.type === "facture") {
      onStatut("⚠️ Un bon de vente ne peut pas être supprimé (numérotation continue). Marque-le annulé ou fais un avoir.");
      return;
    }
    if (!confirm(`Supprimer ${doc.numero} ?`)) return;
    const { error } = await supabase.from("documents").delete().eq("id", doc.id);
    if (error) { onStatut(`❌ ${doc.numero} n'a pas été supprimé (${error.message}). Il est toujours là.`); return; }
    charger();
  };

  const badgeStatut = (s) => {
    const map = {
      en_attente: { c: C.yellow, t: "En attente" }, accepte: { c: C.green, t: "Accepté" }, refuse: { c: C.red, t: "Refusé" },
      impayee: { c: C.red, t: "Impayée" }, payee: { c: C.green, t: "Payée" },
      a_livrer: { c: C.yellow, t: "À livrer" }, livre: { c: C.green, t: "Livré" },
    }[s] || { c: C.muted, t: s };
    return <span style={{ background: map.c + "22", color: map.c, border: `1px solid ${map.c}55`, borderRadius: 12, padding: "2px 8px", fontSize: 11, fontWeight: "bold" }}>{map.t}</span>;
  };

  const docsFiltres = docs.filter(d => d.type === type);

  return (
    <div style={{ padding: "0 12px 12px" }}>
      {/* SÉLECTEUR TYPE */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6, marginBottom: 12 }}>
        {TYPES.map(ty => (
          <button key={ty.id} onClick={() => { setType(ty.id); setCreation(false); }}
            style={{ padding: "9px 4px", borderRadius: 8, fontSize: 12, fontWeight: "bold", cursor: "pointer",
              border: `1px solid ${type === ty.id ? C.green : C.border}`, background: type === ty.id ? C.green + "22" : "transparent", color: type === ty.id ? C.green : C.muted }}>
            {ty.label}
          </button>
        ))}
      </div>

      {!creation ? (
        <button onClick={() => setCreation(true)}
          style={{ width: "100%", padding: 12, background: C.green, color: C.bg, border: "none", borderRadius: 10, fontWeight: "bold", fontSize: 14, cursor: "pointer", marginBottom: 12 }}>
          ➕ Nouveau {LIBELLE_DOC[type].toLowerCase()}
        </button>
      ) : (
        <div style={{ ...styleCarte(), padding: 14, marginBottom: 12 }}>
          <div style={{ color: C.muted, fontWeight: "bold", fontSize: 11, marginBottom: 10 }}>NOUVEAU {LIBELLE_DOC[type]}</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 10 }}>
            <ClientSelect value={client} clients={clientsConnus} style={inp}
              placeholder="Client (choisir ou taper)"
              onChange={v => { setClient(v); const k = clientsConnus.find(c => (c.noms || [c.nom]).some(n => normNom(n) === normNom(v))); if (k && k.phone) setClientPhone(k.phone); }}
              onPhone={p => setClientPhone(p)} />
            <input value={clientPhone} onChange={e => setClientPhone(e.target.value)} placeholder="Téléphone" type="tel" style={inp} />
          </div>

          {/* Constructeur de ligne */}
          <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
            <select value={produitId} onChange={e => { const v = e.target.value; setProduitId(v); const p = produits.find(x => String(x.id) === v); if (p) setPu(String(p.prix_vente || "")); }} style={{ ...inp, flex: 1 }}>
              <option value="">— Produit / libre —</option>
              {produits.map(p => <option key={p.id} value={p.id}>{p.nom}</option>)}
            </select>
          </div>
          {!produitId && <input value={libreNom} onChange={e => setLibreNom(e.target.value)} placeholder="Désignation libre" style={{ ...inp, marginBottom: 6 }} />}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr auto", gap: 6, marginBottom: 10 }}>
            <input type="number" value={qte} onChange={e => setQte(e.target.value)} placeholder="Qté" style={inp} />
            <input type="number" value={pu} onChange={e => setPu(e.target.value)} placeholder="Prix unit." style={inp} />
            <button onClick={ajouterLigne} style={{ padding: "0 14px", background: C.green + "22", color: C.green, border: `1px solid ${C.green}55`, borderRadius: 8, fontWeight: "bold", cursor: "pointer" }}>+</button>
          </div>

          {/* Lignes */}
          {lignes.map((l, i) => (
            <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "5px 0", borderBottom: `1px solid ${C.border}`, fontSize: 12 }}>
              <span style={{ color: C.text }}>{l.qte}x {l.nom}</span>
              <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <span style={{ color: C.muted }}>{fmt(l.qte * l.pu)}</span>
                <button onClick={() => setLignes(prev => prev.filter((_, j) => j !== i))} aria-label="Retirer la ligne" style={{ background: C.red + "22", color: C.red, border: "none", borderRadius: 8, padding: "8px 11px", cursor: "pointer", fontSize: 13 }}><Icone nom="fermer" taille={16} /></button>
              </span>
            </div>
          ))}

          {/* Remise + totaux */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 10 }}>
            <span style={{ color: C.muted, fontSize: 12 }}>Remise (F)</span>
            <input type="number" value={remise} onChange={e => setRemise(e.target.value)} placeholder="0" style={{ ...inp, width: 90, textAlign: "right" }} />
          </div>
          <div style={{ textAlign: "right", fontSize: 12, color: C.muted, marginTop: 6 }}>
            HT : {fmt(ht)}{tauxTva > 0 ? ` · TVA ${tauxTva}% : ${fmt(tvaF)}` : ""}
          </div>
          <div style={{ textAlign: "right", fontSize: 16, fontWeight: "bold", color: C.green, marginTop: 2 }}>TOTAL : {fmt(ttc)}</div>

          {type === "devis" && (
            <input type="date" value={validite} onChange={e => setValidite(e.target.value)} title="Valable jusqu'au" style={{ ...inp, marginTop: 10 }} />
          )}
          <textarea value={notes} onChange={e => setNotes(e.target.value)} placeholder="Notes (optionnel)" rows={2} style={{ ...inp, marginTop: 8, resize: "vertical" }} />

          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <button onClick={enregistrer} disabled={enCours} style={{ flex: 1, padding: 11, background: enCours ? C.muted : C.green, color: C.bg, border: "none", borderRadius: 8, fontWeight: "bold", cursor: "pointer" }}>
              {enCours ? "..." : "💾 Créer + imprimer"}
            </button>
            <button onClick={() => { reset(); setCreation(false); }} style={{ padding: "11px 16px", background: C.surface2, color: C.muted, border: `1px solid ${C.border}`, borderRadius: 8, cursor: "pointer" }}>Annuler</button>
          </div>
        </div>
      )}

      {/* LISTE */}
      <div style={{ ...styleCarte(), padding: 14 }}>
        <div style={{ color: C.muted, fontWeight: "bold", fontSize: 11, marginBottom: 10 }}>{LIBELLE_DOC[type]}S ({docsFiltres.length})</div>
        {docsFiltres.length === 0 && <div style={{ color: C.muted, fontSize: 12, fontStyle: "italic" }}>Aucun document. Crée le premier ci-dessus.</div>}
        {docsFiltres.map(d => (
          <div key={d.id} style={{ padding: "10px 0", borderBottom: `1px solid ${C.border}` }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <div>
                <div style={{ color: C.text, fontSize: 13, fontWeight: "bold" }}>{d.numero} · {d.client}</div>
                <div style={{ color: C.muted, fontSize: 11 }}>{d.date} · {fmt(d.total_ttc)}</div>
              </div>
              {badgeStatut(d.statut)}
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button onClick={() => ouvrir(d)} style={act(C.blue)}>📄 PDF</button>
              <button onClick={async () => {
                /* L'image d'abord. Là où le téléphone ne sait pas partager
                   un fichier — ordinateur, vieux navigateur — on retombe
                   sur le message texte : le commerçant n'est jamais bloqué. */
                const r = await partagerDocumentImage(d, boutique, texteDocument(d, boutique), onStatut);
                if (r === PAS_DE_PARTAGE) envoyerDocumentWhatsApp(d, boutique);
              }} style={act("#25D366")}>💬 WhatsApp</button>
              <button onClick={() => envoyerDocumentSMS(d, boutique)} style={act(C.yellow)}>📩 SMS</button>
              {/* TRANSFORMATIONS */}
              {d.type === "devis" && (
                <>
                  <button onClick={() => convertir(d, "facture")} style={act(C.green)}>→ {t("facture")}</button>
                  <button onClick={() => convertir(d, "bon_livraison")} style={act(C.purple)}>→ {t("bon_livr")}</button>
                  {d.statut === "en_attente" && <button onClick={() => changerStatut(d, "refuse")} style={act(C.red)}>Refuser</button>}
                </>
              )}
              {d.type === "bon_livraison" && (
                <>
                  <button onClick={() => convertir(d, "facture")} style={act(C.green)}>→ {t("facture")}</button>
                  {d.statut === "a_livrer" && <button onClick={() => changerStatut(d, "livre")} style={act(C.green)}>✓ {t("livre_statut")}</button>}
                </>
              )}
              {d.type === "facture" && (
                <>
                  <button onClick={() => convertir(d, "bon_livraison")} style={act(C.purple)}>→ {t("bon_livr")}</button>
                  {d.statut === "impayee" && <button onClick={() => changerStatut(d, "payee")} style={act(C.green)}>✓ {t("payee")}</button>}
                </>
              )}
              <button aria-label="Supprimer ce document" title="Supprimer ce document" onClick={() => supprimer(d)} style={act(C.red)}><Icone nom="supprimer" taille={16} /></button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const inp = { width: "100%", padding: "9px 12px", background: "var(--surface2)", border: "1px solid var(--border)", borderRadius: 12, color: "var(--text)", fontSize: 13, boxSizing: "border-box", outline: "none" };
const act = (c) => ({ background: c + "22", color: c, border: `1px solid ${c}44`, padding: "5px 10px", borderRadius: 6, fontSize: 11, fontWeight: "bold", cursor: "pointer" });
