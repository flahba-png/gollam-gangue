import { useState, useEffect, useCallback } from "react";
import { C, fmt, styleCarte } from "../theme";
import { Icone } from "../icones";
import { supabase } from "../supabase";
import { calculerDocument, estIndisponible, TAXE_DANS_LE_PRIX } from "../taxes";

/* LES TAXES — écran de réglage.

   Le patron crée ici des taux nommés, qu'il choisit ensuite sur chaque
   document. Pas de réglage article par article : il a tranché qu'un seul
   taux s'applique par vente.

   COMME POUR LES TRANCHES DE PRIX, L'EXEMPLE EST EN FRANCS. « 18 % » ne
   se visualise pas ; « sur 10 000, la taxe est de 1 800 et le client paie
   11 800 » si. Et c'est ce chiffre-là qu'on retrouvera sur le papier du
   client.

   L'exemple affichait 1 525 et 8 475 jusqu'au 23 déc. 2026, quand les
   prix étaient TTC. Le patron a tranché le 24 : le prix ne contient pas
   la taxe. L'aperçu passe par `calculerDocument`, donc il a suivi tout
   seul — c'est exactement pour ça qu'il ne recalcule rien lui-même. */

const EXEMPLE = 10000;

export default function Taxes({ boutiqueId, boutique, onStatut, onRefresh }) {
  const [liste, setListe] = useState([]);
  const [creation, setCreation] = useState(false);
  const [code, setCode] = useState("");
  const [libelle, setLibelle] = useState("");
  const [type, setType] = useState("tva");
  const [taux, setTaux] = useState("18");
  const [parDefaut, setParDefaut] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [indispo, setIndispo] = useState(false);

  const charger = useCallback(async () => {
    if (!boutiqueId) return;
    const { data, error } = await supabase.from("taxes").select("*")
      .eq("boutique_id", boutiqueId).order("created_at", { ascending: true });
    if (error) {
      if (estIndisponible(error)) { setIndispo(true); return; }
      onStatut?.("Taxes illisibles (réseau ?).");
      return;
    }
    setIndispo(false);
    setListe(data || []);
  }, [boutiqueId]);

  useEffect(() => { charger(); }, [charger]);

  const tauxN = parseFloat(taux) || 0;
  const apercu = calculerDocument({
    lignes: [{ qte: 1, pu: EXEMPLE }],
    taxe: { libelle: libelle || "Taxe", type, taux: tauxN },
  });

  const enregistrer = async () => {
    if (enCours) return;
    const c = code.trim().toUpperCase();
    if (!c) { onStatut?.("Donne un code court (ex : TVA18)."); return; }
    if (!(tauxN >= 0 && tauxN <= 100)) { onStatut?.("Le taux va de 0 à 100."); return; }

    setEnCours(true);
    /* Une seule taxe par défaut et par type : on éteint l'ancienne AVANT
       d'insérer. La base le garantit aussi (index unique de la migration
       65) ; l'écran évite simplement l'erreur. */
    if (parDefaut) {
      await supabase.from("taxes").update({ par_defaut: false })
        .eq("boutique_id", boutiqueId).eq("type", type).eq("par_defaut", true);
    }
    const { error } = await supabase.from("taxes").insert({
      boutique_id: boutiqueId, code: c, libelle: libelle.trim() || c,
      type, taux: tauxN, par_defaut: parDefaut, actif: true,
    });
    setEnCours(false);

    if (error) {
      if (estIndisponible(error)) { setIndispo(true); onStatut?.("Mise à jour de la base requise (migration 65)."); return; }
      const m = `${error.code || ""} ${error.message || ""}`.toLowerCase();
      if (m.includes("23505") || m.includes("duplicate")) { onStatut?.(`Le code ${c} existe déjà.`); return; }
      onStatut?.("Enregistrement impossible. Réessaie.");
      return;
    }
    setCode(""); setLibelle(""); setParDefaut(false); setCreation(false);
    onStatut?.("Taxe enregistrée.");
    charger();
    onRefresh?.();
  };

  const basculer = async (t) => {
    const { error } = await supabase.from("taxes").update({ actif: !t.actif }).eq("id", t.id);
    if (error) { onStatut?.("Changement impossible."); return; }
    charger();
    onRefresh?.();
  };

  const supprimer = async (t) => {
    /* ON DIT CE QUI SE PASSE AVANT DE DEMANDER. Les documents déjà émis
       gardent le taux qu'ils portaient : un bon imprimé ne doit jamais
       changer de total parce qu'un réglage a bougé après coup. */
    const ok = window.confirm(
      `Supprimer « ${t.libelle} » ?\n\n`
      + "Les documents déjà émis gardent leur taux : aucun total ne change.\n"
      + "Cette taxe ne sera simplement plus proposée sur les nouveaux documents."
    );
    if (!ok) return;
    const { error } = await supabase.from("taxes").delete().eq("id", t.id);
    if (error) { onStatut?.("Suppression impossible."); return; }
    onStatut?.("Taxe supprimée.");
    charger();
    onRefresh?.();
  };

  const ancien = parseFloat(boutique?.taux_tva) || 0;

  return (
    <div style={{ padding: "0 12px 12px" }}>
      {indispo && (
        <div style={{ ...styleCarte(), padding: 12, marginBottom: 10 }}>
          <div style={{ fontSize: 12, color: C.muted, lineHeight: 1.5 }}>
            Mise à jour de la base requise (migration 65) pour créer des taxes.
            En attendant, la boutique continue avec son taux unique
            {ancien > 0 ? ` de ${ancien} %` : " (aucun)"}.
          </div>
        </div>
      )}

      {/* CE QUI S'APPLIQUE AUJOURD'HUI, dit avant tout le reste : sinon le
          patron règle à l'aveugle sans savoir d'où il part. */}
      <div style={{ ...styleCarte(), padding: 12, marginBottom: 10 }}>
        <div style={{ fontSize: 11, color: C.muted, fontWeight: "bold", marginBottom: 6 }}>
          <Icone nom="argent" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />
          CE QUI S&apos;APPLIQUE AUJOURD&apos;HUI
        </div>
        <div style={{ fontSize: 12, color: C.text }}>
          {liste.filter(t => t.actif && t.type === "tva").length > 0
            ? (liste.find(t => t.actif && t.par_defaut && t.type === "tva")
              ? `${liste.find(t => t.actif && t.par_defaut && t.type === "tva").libelle} par défaut`
              : `${liste.filter(t => t.actif && t.type === "tva")[0].libelle} (aucune n'est cochée par défaut)`)
            : ancien > 0 ? `Le taux unique de la boutique : ${ancien} %`
              : "Aucune taxe. Les documents sortent sans ligne de taxe."}
        </div>
        <div style={{ fontSize: 11, color: C.muted, marginTop: 6, lineHeight: 1.45 }}>
          {TAXE_DANS_LE_PRIX
            ? "Tes prix sont TTC : la taxe est retirée du prix pour être déclarée, elle n'est pas ajoutée par-dessus."
            : "Tes prix sont hors taxe : la taxe s'ajoute par-dessus. Avec une TVA à 18 %, un article à 10 000 est facturé 11 800 au client."}
        </div>
      </div>

      {/* LA LISTE */}
      {liste.map(t => (
        <div key={t.id} style={{ ...styleCarte(), padding: 12, marginBottom: 8,
          opacity: t.actif ? 1 : 0.55 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: "bold" }}>
                {t.libelle}
                {t.par_defaut && <span style={{ fontSize: 11, color: C.green, marginLeft: 7 }}>par défaut</span>}
                {!t.actif && <span style={{ fontSize: 11, color: C.muted, marginLeft: 7 }}>éteinte</span>}
              </div>
              <div style={{ fontSize: 11, color: C.muted, marginTop: 3 }}>
                {t.code} · {t.type === "remise" ? "Remise" : "TVA"} {t.taux} %
                {t.type === "tva" && t.taux > 0 && ` · sur ${fmt(EXEMPLE)} → ${fmt(
                  calculerDocument({ lignes: [{ qte: 1, pu: EXEMPLE }], taxe: t }).taxe)}`}
              </div>
            </div>
            <div style={{ display: "flex", gap: 5, flexShrink: 0 }}>
              <button onClick={() => basculer(t)} aria-label={`${t.actif ? "Éteindre" : "Rallumer"} ${t.libelle}`}
                style={{ padding: "6px 10px", fontSize: 11, borderRadius: 7, cursor: "pointer",
                  border: `1px solid ${C.border}`, background: "transparent", color: C.muted }}>
                {t.actif ? "Éteindre" : "Rallumer"}
              </button>
              <button onClick={() => supprimer(t)} aria-label={`Supprimer ${t.libelle}`}
                style={{ padding: "6px 10px", fontSize: 11, borderRadius: 7, cursor: "pointer",
                  border: `1px solid ${C.red}44`, background: C.red + "18", color: C.red }}>
                <Icone nom="supprimer" taille={12} />
              </button>
            </div>
          </div>
        </div>
      ))}

      {/* LA CRÉATION */}
      {!creation ? (
        <button onClick={() => setCreation(true)}
          style={{ width: "100%", padding: 11, borderRadius: 9, fontSize: 12, fontWeight: "bold",
            background: C.green + "22", color: C.green, border: `1px solid ${C.green}55`, cursor: "pointer" }}>
          Créer une taxe
        </button>
      ) : (
        <div style={{ ...styleCarte(), padding: 12 }}>
          <div style={{ fontSize: 11, color: C.muted, fontWeight: "bold", marginBottom: 10 }}>NOUVELLE TAXE</div>

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <input value={code} onChange={e => setCode(e.target.value)}
              aria-label="Code de la taxe" placeholder="Code court (ex : TVA18)"
              style={champ} />
            <input value={libelle} onChange={e => setLibelle(e.target.value)}
              aria-label="Nom de la taxe" placeholder="Nom lisible (ex : TVA 18 %)"
              style={champ} />
            <select value={type} onChange={e => setType(e.target.value)}
              aria-label="Type" style={champ}>
              <option value="tva">TVA — s&apos;ajoute à l&apos;État</option>
              <option value="remise">Remise — se retire du montant</option>
            </select>
            <input type="number" value={taux} onChange={e => setTaux(e.target.value)}
              aria-label="Taux en pourcentage" placeholder="Taux %" style={champ} />
            {type === "tva" && (
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: C.muted }}>
                <input type="checkbox" checked={parDefaut} onChange={e => setParDefaut(e.target.checked)}
                  aria-label="L'appliquer par défaut sur les nouveaux documents" />
                L&apos;appliquer par défaut sur les nouveaux documents
              </label>
            )}
          </div>

          {/* L'EXEMPLE EN FRANCS. */}
          {tauxN > 0 && (
            <div style={{ marginTop: 10, padding: 10, background: C.green + "14",
              border: `1px solid ${C.green}33`, borderRadius: 8 }}>
              <div style={{ fontSize: 11, color: C.muted, fontWeight: "bold", marginBottom: 5 }}>
                SUR UN ARTICLE À {fmt(EXEMPLE)}
              </div>
              {type === "tva" ? (
                <div style={{ fontSize: 12 }}>
                  Total HT <strong>{fmt(apercu.ht)}</strong> · taxe <strong style={{ color: C.green }}>{fmt(apercu.taxe)}</strong> · le client paie <strong>{fmt(apercu.ttc)}</strong>
                </div>
              ) : (
                <div style={{ fontSize: 12 }}>
                  Remise <strong style={{ color: C.green }}>{fmt(apercu.rabais)}</strong> · le client paie <strong>{fmt(apercu.ttc)}</strong>
                </div>
              )}
            </div>
          )}

          <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
            <button onClick={enregistrer} disabled={enCours}
              style={{ flex: 1, padding: 10, borderRadius: 8, fontSize: 12, fontWeight: "bold",
                background: C.green, color: "#FFFFFF", border: "none",
                cursor: enCours ? "default" : "pointer", opacity: enCours ? 0.6 : 1 }}>
              {enCours ? "..." : "Enregistrer la taxe"}
            </button>
            <button onClick={() => setCreation(false)}
              style={{ padding: "10px 14px", borderRadius: 8, fontSize: 12,
                background: C.surface2, color: C.muted, border: `1px solid ${C.border}`, cursor: "pointer" }}>
              Annuler
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const champ = {
  padding: "9px 10px", background: C.surface2, border: `1px solid ${C.border}`,
  borderRadius: 7, color: C.text, fontSize: 13, width: "100%", boxSizing: "border-box",
};
