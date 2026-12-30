import { useState, useEffect, useCallback, useMemo } from "react";
import { C, today, envoyerWhatsApp, appeler, styleCarte, R, TAILLES } from "../theme";
import { partagerDocumentImage, PAS_DE_PARTAGE } from "../imageDocument";
import { Icone } from "../icones";
import { t } from "../i18n";
import { aReassortir, seuilDe, listeACommander, messageACommander } from "../reassort";
import { supabase } from "../supabase";
import { rendreAuStock } from "../operations";
import { trouverArticleParNom, raisonIntrouvable } from "../articleParNom";

export default function Fournisseurs({ produits, boutiqueActive, boutiqueIds = null, nomsBoutiques = {}, onRefresh, onStatut, boutique }) {
  const [fournisseurs, setFournisseurs] = useState([]);
  const [commandes, setCommandes] = useState([]);
  const [nom, setNom] = useState("");
  const [tel, setTel] = useState("");
  const [qtes, setQtes] = useState({}); // quantités de réassort éditables par produit

  /* TOUTES LES BOUTIQUES D'UN COUP, EN LECTURE SEULE. Le même fournisseur
     sert souvent plusieurs boutiques : les voir ensemble est utile. Mais un
     fournisseur s'enregistre DANS une boutique. */
  const estGlobal = Array.isArray(boutiqueIds) && boutiqueIds.length > 0;
  const cleIds = estGlobal ? boutiqueIds.join(",") : (boutiqueActive ? String(boutiqueActive.id) : "");

  const charger = useCallback(async () => {
    const ids = cleIds ? cleIds.split(",") : [];
    if (ids.length === 0) return;
    const [{ data: f }, { data: c }] = await Promise.all([
      supabase.from("fournisseurs").select("*").in("boutique_id", ids).order("nom"),
      supabase.from("commandes").select("*").in("boutique_id", ids).eq("statut", "en_cours").order("created_at", { ascending: false }),
    ]);
    setFournisseurs(f || []);
    setCommandes(c || []);
  }, [cleIds]);

  useEffect(() => { charger(); }, [charger]);

  const nomF = (id) => fournisseurs.find(f => f.id === id)?.nom || "Sans fournisseur";
  const telF = (id) => fournisseurs.find(f => f.id === id)?.telephone || "";

  const ajouterFournisseur = async () => {
    if (!nom.trim()) { onStatut("⚠️ Nom du fournisseur requis."); return; }
    const { error } = await supabase.from("fournisseurs").insert({ boutique_id: boutiqueActive.id, nom: nom.trim(), telephone: tel.trim() });
    if (error) { onStatut(`❌ ${nom.trim()} n'a pas été ajouté (${error.message}). Recommence.`); return; }
    setNom(""); setTel("");
    onStatut("✅ Fournisseur ajouté.");
    charger();
  };

  const supprimerFournisseur = async (id) => {
    if (!confirm("Supprimer ce fournisseur ?")) return;
    const { error } = await supabase.from("fournisseurs").delete().eq("id", id);
    if (error) { onStatut(`❌ Le fournisseur n'a pas été supprimé (${error.message}). Il est toujours là.`); return; }
    charger();
  };

  // Produits sous le seuil d'alerte, groupés par fournisseur
  const reassort = useMemo(() => {
    // Même règle que la pastille : ce qui se vend et qu'il faut racheter.
    const bas = produits.filter(aReassortir);
    const groupes = {};
    bas.forEach(p => {
      const key = p.fournisseur_id || "sans";
      if (!groupes[key]) groupes[key] = [];
      groupes[key].push(p);
    });
    return groupes;
  }, [produits]);

  const qteDe = (p) => qtes[p.id] ?? Math.max(seuilDe(p) * 2, 1);

  /* ─── LA LISTE COMPLÈTE, FOURNISSEUR OU PAS ───
     30 décembre 2026. Le bouton par fournisseur ne s'affiche que pour
     les articles qui en ont un ; les autres n'avaient aucun moyen de
     sortir de l'écran. Celui-ci les prend tous.

     On n'enregistre RIEN dans `commandes` : sans fournisseur, il n'y a
     personne à qui réclamer la livraison, et une commande fantôme
     viendrait demander qu'on la marque reçue — donc entrer du stock
     que personne n'a livré. C'est une liste de courses, pas une
     commande. */
  const envoyerLaListe = async () => {
    const lignes = listeACommander(produits, qtes);
    if (!lignes.length) { onStatut("Aucun article sous le seuil. Rien à commander."); return; }

    const msg = messageACommander(lignes, boutique?.nom, today());
    const bon = {
      titre: "LISTE À COMMANDER",
      labelDestinataire: "POUR",
      date: today(),
      client: "—",
      client_phone: "",
      lignes: lignes.map(l => ({
        nom: l.marque ? `${l.nom} (${l.marque})` : l.nom,
        qte: l.quantite,
        pu: l.prix_achat,
      })),
      total_ht: 0, total_ttc: 0,
      /* Pas de prix sur une liste de courses : ce sont les prix d'achat
         de la dernière fois, et les afficher ferait croire à un devis
         que personne n'a confirmé. */
      avecPrix: false,
    };
    /* Sans numéro, WhatsApp ouvre le choix du destinataire : c'est
       voulu, la liste peut partir à n'importe qui — un fournisseur non
       enregistré, un transporteur, ou soi-même pour l'avoir au marché. */
    const partage = await partagerDocumentImage(bon, boutiqueActive, msg, onStatut);
    if (partage === PAS_DE_PARTAGE) envoyerWhatsApp("", msg);
  };

  const commander = async (fId, liste) => {
    const lignes = liste.map(p => ({ nom: p.nom, quantite: parseInt(qteDe(p)) || 1, prix_achat: p.prix_achat || 0 }));
    const total = lignes.reduce((s, l) => s + l.quantite * l.prix_achat, 0);

    /* Si la commande ne s'enregistre pas, le message WhatsApp partait quand
       même : le fournisseur livrait une commande que l'app ne connaissait
       pas. On s'arrête avant d'envoyer quoi que ce soit. */
    const { error: errCmd } = await supabase.from("commandes").insert({
      boutique_id: boutiqueActive.id,
      fournisseur_id: fId === "sans" ? null : fId,
      fournisseur_nom: fId === "sans" ? "Sans fournisseur" : nomF(fId),
      lignes, total, statut: "en_cours", date: today(),
    });
    if (errCmd) {
      onStatut(`❌ La commande n'a pas été enregistrée (${errCmd.message}). Rien n'a été envoyé au fournisseur.`);
      return;
    }

    // Message de commande au fournisseur
    const corps = lignes.map(l => `• ${l.quantite}x ${l.nom}`).join("\n");
    const msg =
      `Bonjour ${fId === "sans" ? "" : nomF(fId)} 👋\n\n` +
      `Commande de *${boutique?.nom || "notre boutique"}* :\n${corps}\n\n` +
      `Merci de me confirmer la disponibilité. 🙏`;
    /* L'IMAGE D'ABORD, LE MESSAGE AVEC. Demandé par le patron : un lien
       wa.me ne transporte que du texte, c'est WhatsApp qui en décide. Le
       partage du téléphone, lui, envoie un vrai fichier — et accepte le
       message à côté, que WhatsApp pose sous l'image.
       Là où ce partage n'existe pas (ordinateur, vieux navigateur), on
       retombe sur le texte seul : le fournisseur reçoit sa commande dans
       tous les cas. */
    const bon = {
      titre: "BON DE COMMANDE",
      labelDestinataire: "FOURNISSEUR",
      date: today(),
      client: fId === "sans" ? "—" : nomF(fId),
      client_phone: telF(fId),
      lignes: lignes.map(l => ({ nom: l.nom, qte: l.quantite, pu: l.prix_achat })),
      total_ht: total, total_ttc: total,
      avecPrix: total > 0,
    };
    const partage = await partagerDocumentImage(bon, boutiqueActive, msg, onStatut);
    if (partage === PAS_DE_PARTAGE) envoyerWhatsApp(telF(fId), msg);

    onStatut("✅ Commande enregistrée et envoyée.");
    charger();
  };

  const recevoir = async (cmd) => {
    /* Rien n'était vérifié ici. Deux dégâts possibles :
       - une ligne n'entre pas en stock, mais l'app annonce « stock mis à
         jour » : la marchandise est dans le magasin, pas dans l'app ;
       - le statut de la commande ne s'écrit pas alors que le stock est
         entré : la commande reste « en attente », le patron reclique
         « reçu », et TOUT LE STOCK EST COMPTÉ DEUX FOIS. */
    const rates = [];
    for (const l of cmd.lignes) {
      /* Même défaut qu'aux bons de commande : la recherche ratée créait
         une ligne de plus au lieu de prévenir. Voir articleParNom.js. */
      const r = await trouverArticleParNom(boutiqueActive.id, l.nom);
      if (r.erreur || r.plusieurs) { rates.push(raisonIntrouvable(r, l.nom)); continue; }
      const existant = r.produit;
      const { error } = existant
        ? await (async () => {
          /* Une addition ne passe pas sous zéro, mais elle se PERD : écrite
             depuis le stock lu à l'affichage, elle efface la vente que le
             vendeur vient d'enregistrer. On relit et on verrouille. */
          const r = await rendreAuStock(existant.id, l.quantite);
          return { error: r.ok ? null : { message: r.err } };
        })()
        : await supabase.from("produits").insert({ boutique_id: boutiqueActive.id, nom: l.nom, prix_achat: l.prix_achat || 0, prix_vente: 0, stock: l.quantite });
      if (error) rates.push(`« ${l.nom} » : ${error.message}`);
    }

    const { error: errStatut } = await supabase.from("commandes").update({ statut: "recue" }).eq("id", cmd.id);
    if (errStatut) {
      onStatut(`⚠️ Le stock est bien entré, MAIS la commande est restée « en attente » (${errStatut.message}). `
        + `NE CLIQUE PAS une deuxième fois sur « reçu », le stock serait compté en double.`);
      charger(); onRefresh();
      return;
    }

    onStatut(rates.length === 0
      ? "✅ Commande reçue, stock mis à jour."
      : `⚠️ Commande marquée reçue, mais ces articles ne sont PAS entrés en stock : ${rates.join(", ")}. Ajoute-les à la main.`);
    charger(); onRefresh();
  };

  const annuler = async (cmd) => {
    if (!confirm("Annuler cette commande ?")) return;
    const { error } = await supabase.from("commandes").update({ statut: "annulee" }).eq("id", cmd.id);
    if (error) { onStatut(`❌ La commande n'a pas pu être annulée (${error.message}).`); return; }
    charger();
  };

  const cles = Object.keys(reassort);
  const nbACommander = useMemo(() => listeACommander(produits, qtes).length, [produits, qtes]);

  return (
    <div style={{ padding: "0 12px 12px" }}>
      {/* COMMANDES EN COURS */}
      {commandes.length > 0 && (
        <div style={{ background: C.surface, borderRadius: 8, border: `1px solid ${C.yellow}55`, padding: 14, marginBottom: 12 }}>
          <div style={{ color: C.yellow, fontWeight: "bold", fontSize: 12, marginBottom: 10 }}><Icone nom="stock" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />{t("commandes_cours").toUpperCase()} ({commandes.length})</div>
          {commandes.map(cmd => (
            <div key={cmd.id} style={{ background: C.surface2, borderRadius: 8, padding: 12, marginBottom: 8, border: `1px solid ${C.border}` }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                <span style={{ color: C.text, fontWeight: "bold", fontSize: 13 }}>{cmd.fournisseur_nom}</span>
                <span style={{ color: C.muted, fontSize: 11 }}>{cmd.date}</span>
              </div>
              <div style={{ color: C.muted, fontSize: 11, marginBottom: 8 }}>
                {cmd.lignes.map(l => `${l.quantite}x ${l.nom}`).join(" · ")}
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button onClick={() => recevoir(cmd)}
                  style={{ flex: 1, padding: "7px 0", background: C.green, color: C.bg, border: "none", borderRadius: 6, fontWeight: "bold", cursor: "pointer", fontSize: 12 }}>
                  <Icone nom="valide" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />
                  Marquer reçue
                </button>
                <button onClick={() => annuler(cmd)}
                  style={{ padding: "7px 12px", background: C.red + "22", color: C.red, border: `1px solid ${C.red}44`, borderRadius: 6, cursor: "pointer", fontSize: 12 }}>
                  Annuler
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* RÉASSORT SUGGÉRÉ */}
      <div style={{ ...styleCarte(), padding: 14, marginBottom: 12 }}>
        <div style={{ color: C.muted, fontWeight: "bold", fontSize: 11, marginBottom: 10 }}><Icone nom="cloche" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />{t("reassort_suggere").toUpperCase()}</div>
        {cles.length === 0 ? (
          <div style={{ color: C.green, fontSize: 12, fontStyle: "italic" }}><Icone nom="valide" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />Aucun produit sous le seuil. Stock OK.</div>
        ) : (
          <>
          {/* EN HAUT, et non en bas : c'est le geste le plus courant, et il
              doit être visible sans faire défiler trente articles. */}
          <button onClick={envoyerLaListe}
            style={{ width: "100%", marginBottom: 12, padding: "10px 0", background: C.green, color: C.bg, border: "none", borderRadius: 8, fontWeight: "bold", fontSize: 13, cursor: "pointer" }}>
            <Icone nom="whatsapp" taille={15} style={{ verticalAlign: -2, marginRight: 6 }} />
            Envoyer la liste complète ({nbACommander})
          </button>
          <div style={{ fontSize: 11, color: C.muted, marginBottom: 12, lineHeight: 1.4 }}>
            Tous les articles à racheter, avec leurs quantités — même ceux qui
            n&apos;ont pas de fournisseur. Les ruptures sont marquées. Ce n&apos;est pas
            une commande : rien n&apos;est enregistré, tu peux l&apos;envoyer à qui tu veux
            ou la garder pour le marché.
          </div>
          </>
        )}
        {cles.length > 0 && (
          cles.map(fId => (
            <div key={fId} style={{ marginBottom: 14 }}>
              <div style={{ color: fId === "sans" ? C.muted : C.blue, fontSize: 12, fontWeight: "bold", marginBottom: 6 }}>
                {fId === "sans"
                      ? <><Icone nom="alerte" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />Sans fournisseur assigné</>
                      : <><Icone nom="livraison" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />{nomF(fId)}</>}
              </div>
              {reassort[fId].map(p => (
                <div key={p.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "6px 0", borderBottom: `1px solid ${C.border}` }}>
                  <div>
                    <div style={{ color: C.text, fontSize: 13 }}>{p.nom}</div>
                    <div style={{ color: C.red, fontSize: 11 }}>Stock : {p.stock || 0} (seuil {p.seuil_alerte ?? 2})</div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span style={{ color: C.muted, fontSize: 11 }}>commander</span>
                    <input type="number" inputMode="numeric" min="1" value={qteDe(p)}
                      onChange={e => setQtes(prev => ({ ...prev, [p.id]: e.target.value }))}
                      style={{ width: 52, padding: "5px 6px", background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 6, color: C.text, fontSize: 12, textAlign: "center" }} />
                  </div>
                </div>
              ))}
              {fId !== "sans" && (
                <button onClick={() => commander(fId, reassort[fId])}
                  style={{ width: "100%", marginTop: 8, padding: "8px 0", background: "#25D366", color: "#fff", border: "none", borderRadius: 8, fontWeight: "bold", fontSize: 12, cursor: "pointer" }}>
                  <Icone nom="whatsapp" taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />
                  Commander via WhatsApp
                </button>
              )}
              {fId === "sans" && (
                <div style={{ fontSize: 11, color: C.muted, marginTop: 4 }}>
                  Assigne un fournisseur à ces produits (onglet Stock → <Icone nom="modifier" taille={12} style={{ verticalAlign: -2 }} />) pour pouvoir commander.
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* GESTION FOURNISSEURS */}
      <div style={{ ...styleCarte(), padding: 14 }}>
        <div style={{ color: C.muted, fontWeight: "bold", fontSize: 11, marginBottom: 10 }}><Icone nom="fournisseurs" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />MES FOURNISSEURS ({fournisseurs.length})</div>
        {/* Deux champs et un bouton sur une seule rangée débordaient de
            l'écran d'un téléphone : un champ en `flex: 1` ne descend pas
            sous la largeur de son contenu sans `minWidth: 0`. On empile. */}
        {!estGlobal && <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 12 }}>
          <input value={nom} onChange={e => setNom(e.target.value)} placeholder="Nom du fournisseur"
            style={{ width: "100%", minHeight: 44, padding: "10px 12px", background: C.surface2, border: `1px solid ${C.border}`, borderRadius: R.champ, color: C.text, fontSize: TAILLES.texte, boxSizing: "border-box" }} />
          <div style={{ display: "flex", gap: 8 }}>
            <input value={tel} onChange={e => setTel(e.target.value)} placeholder="Téléphone" type="tel" inputMode="tel"
              style={{ flex: 1, minWidth: 0, minHeight: 44, padding: "10px 12px", background: C.surface2, border: `1px solid ${C.border}`, borderRadius: R.champ, color: C.text, fontSize: TAILLES.texte, boxSizing: "border-box" }} />
            <button onClick={ajouterFournisseur}
              style={{ flexShrink: 0, minHeight: 44, padding: "0 18px", background: C.green, color: C.bg, border: "none", borderRadius: R.bouton, fontWeight: 700, cursor: "pointer", fontSize: TAILLES.texte }}>
              Ajouter
            </button>
          </div>
        </div>}
        {estGlobal && (
          <div style={{ fontSize: 11, color: C.muted, marginBottom: 10 }}>
            <Icone nom="boutique" taille={12} style={{ verticalAlign: -2, marginRight: 4 }} />
            Les fournisseurs de toutes tes boutiques. Pour en ajouter un, choisis la boutique en haut.
          </div>
        )}
        {fournisseurs.map(f => (
          <div key={f.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0", borderBottom: `1px solid ${C.border}`, fontSize: 12 }}>
            <div>
              <div style={{ color: C.text }}>{f.nom}</div>
              {/* SANS LE NOM DE LA BOUTIQUE, une liste mélangée est
                  illisible : on voit la ligne sans savoir où aller. */}
              {estGlobal && (
                <div style={{ color: C.muted, fontSize: 11, marginTop: 2 }}>
                  <Icone nom="boutique" taille={11} style={{ verticalAlign: -2, marginRight: 4 }} />
                  {nomsBoutiques[String(f.boutique_id)] || "Boutique"}
                </div>
              )}
              <Icone nom="mobile" taille={12} style={{ verticalAlign: -2, marginRight: 4 }} />
              {f.telephone && <div style={{ color: C.muted, fontSize: 11 }}> {f.telephone}</div>}
            </div>
            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
              {f.telephone && (
                <>
                  <button onClick={() => appeler(f.telephone)} title="Appeler" style={{ background: C.green + "22", color: C.green, border: `1px solid ${C.green}44`, padding: "4px 8px", borderRadius: 6, fontSize: 12, cursor: "pointer" }}><Icone nom="appeler" taille={16} /></button>
                  <button onClick={() => envoyerWhatsApp(f.telephone, `Bonjour ${f.nom}`)} title="WhatsApp" style={{ background: "#25D36622", color: "#25D366", border: "1px solid #25D36644", padding: "4px 8px", borderRadius: 6, fontSize: 12, cursor: "pointer" }}><Icone nom="whatsapp" taille={16} /></button>
                </>
              )}
              <button aria-label="Supprimer ce fournisseur" title="Supprimer ce fournisseur" onClick={() => supprimerFournisseur(f.id)} style={{ background: C.red + "22", color: C.red, border: `1px solid ${C.red}44`, padding: "2px 8px", borderRadius: 4, fontSize: 11, cursor: "pointer" }}><Icone nom="supprimer" taille={16} /></button>
            </div>
          </div>
        ))}
        {fournisseurs.length === 0 && <div style={{ color: C.muted, fontSize: 12, fontStyle: "italic" }}>Aucun fournisseur. Ajoute-en un pour activer le réassort.</div>}
      </div>
    </div>
  );
}
