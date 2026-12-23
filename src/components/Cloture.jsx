import { useState, useEffect, useCallback, useMemo } from "react";
import { C, fmt, todayISO, MODES_PAIEMENT, repartitionPaiement , styleCarte} from "../theme";
import { sortiesEspeces, ecartCaisse } from "../caisse";
import { Icone } from "../icones";
import { t } from "../i18n";
import { supabase } from "../supabase";
import { lireOuverture, ouvrirCaisse, estIndisponible } from "../caisse";

// Clôture de caisse (rapport Z) : fond + attendu vs compté = écart
export default function Cloture({ historique, boutiqueActive, boutiqueIds = null, nomsBoutiques = {}, monNom, estPatron, onStatut }) {
  const [dateF, setDateF] = useState(todayISO());
  const [vendeurFiltre, setVendeurFiltre] = useState(estPatron ? "tous" : monNom);
  const [fond, setFond] = useState("");
  const [compte, setCompte] = useState("");
  const [passees, setPassees] = useState([]);
  const [enCours, setEnCours] = useState(false);

  /* L'OUVERTURE DU JOUR. `null` = pas encore ouverte, un objet = ouverte.
     `fondAuto` retient si le fond affiché vient de l'ouverture du matin ou
     d'une frappe du soir : ce n'est pas un détail d'affichage, c'est ce qui
     dit si l'écart est fiable. */
  const [ouverture, setOuverture] = useState(null);
  const [fondAuto, setFondAuto] = useState(false);
  const [fondOuverture, setFondOuverture] = useState("");
  const [ouvertureEnCours, setOuvertureEnCours] = useState(false);
  const [migrationManquante, setMigrationManquante] = useState(false);

  /* TOUTES LES BOUTIQUES D'UN COUP, EN LECTURE SEULE. On compte sa caisse
     DANS une boutique : une clôture globale n'a pas de sens. Mais relire les
     clôtures passées de tous ses lieux, si. */
  const estGlobal = Array.isArray(boutiqueIds) && boutiqueIds.length > 0;
  const cleIds = estGlobal ? boutiqueIds.join(",") : (boutiqueActive ? String(boutiqueActive.id) : "");

  const charger = useCallback(async () => {
    const ids = cleIds ? cleIds.split(",") : [];
    if (ids.length === 0) return;
    const { data, error } = await supabase.from("clotures").select("*").in("boutique_id", ids).order("created_at", { ascending: false }).limit(estGlobal ? 30 : 10);
    // Une panne réseau ne doit pas se lire comme une liste vide.
    if (error) { onStatut?.("⚠️ Clôtures illisibles (réseau ?). La liste peut être incomplète."); return; }
    setPassees(data || []);
  }, [cleIds, estGlobal]);

  useEffect(() => { charger(); }, [charger]);

  /* ON RELIT L'OUVERTURE À CHAQUE CHANGEMENT DE DATE : le patron peut
     regarder la caisse d'hier, et le fond d'hier n'est pas celui du jour.

     EN VUE GLOBALE, AUCUNE OUVERTURE. On ouvre la caisse D'UNE boutique :
     un fond commun à cinq boutiques n'a pas de sens. */
  useEffect(() => {
    if (estGlobal || !boutiqueActive?.id) { setOuverture(null); return; }
    let vivant = true;
    (async () => {
      const { ouverture: o, error } = await lireOuverture(boutiqueActive.id, dateF);
      if (!vivant) return;
      if (error) {
        /* Base pas encore migrée : la caisse doit continuer à marcher
           exactement comme avant. On note juste qu'il manque la migration
           et on laisse le champ du soir faire son travail. */
        if (estIndisponible(error)) setMigrationManquante(true);
        setOuverture(null);
        return;
      }
      setMigrationManquante(false);
      setOuverture(o);
      /* Le fond du matin remplit le champ du soir. On ne l'écrase que si
         le commerçant n'a rien tapé lui-même : sa frappe est un choix, et
         un écran qui efface ce qu'on vient de taper est insupportable. */
      if (o && fond === "") { setFond(String(o.fond)); setFondAuto(true); }
      if (!o) setFondAuto(false);
    })();
    return () => { vivant = false; };
    // `fond` est volontairement hors des dépendances : le relire
    // relancerait cet effet à chaque frappe du commerçant.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boutiqueActive?.id, dateF, estGlobal]);

  const faireOuverture = async () => {
    if (!boutiqueActive?.id || ouvertureEnCours) return;
    const montant = parseInt(fondOuverture);
    if (!(montant >= 0)) { onStatut?.("Compte le tiroir et tape le montant."); return; }
    setOuvertureEnCours(true);
    const { error } = await ouvrirCaisse({
      boutiqueId: boutiqueActive.id, dateISO: dateF, fond: fondOuverture, parQui: monNom,
    });
    setOuvertureEnCours(false);
    if (error) {
      if (estIndisponible(error)) { setMigrationManquante(true); onStatut?.("Mise à jour de la base requise (migration 65)."); return; }
      /* Une seule ouverture par jour : la base le refuse. Ce n'est pas une
         panne, c'est le garde-fou qui fait son travail — on l'explique. */
      const m = `${error.code || ""} ${error.message || ""}`.toLowerCase();
      if (m.includes("23505") || m.includes("duplicate")) {
        onStatut?.("La caisse est déjà ouverte pour ce jour.");
        const { ouverture: o } = await lireOuverture(boutiqueActive.id, dateF);
        setOuverture(o);
        return;
      }
      onStatut?.("Ouverture impossible (réseau ?). Réessaie.");
      return;
    }
    const { ouverture: o } = await lireOuverture(boutiqueActive.id, dateF);
    setOuverture(o);
    if (o) { setFond(String(o.fond)); setFondAuto(true); }
    setFondOuverture("");
    onStatut?.("Caisse ouverte.");
  };

  // Liste des vendeurs présents dans l'historique
  const vendeurs = useMemo(() => {
    const set = new Set();
    historique.forEach(h => { if (h.type === "vente") set.add(h.vendeur_nom || "Patron"); });
    return [...set];
  }, [historique]);

  // Totaux par mode pour la date + vendeur sélectionnés
  const totaux = useMemo(() => {
    const tot = {};
    MODES_PAIEMENT.forEach(m => { tot[m.id] = 0; });
    historique.forEach(h => {
      if (h.date_iso !== dateF) return;
      if (h.type !== "vente" && h.type !== "retour") return;
      if (vendeurFiltre !== "tous" && (h.vendeur_nom || "Patron") !== vendeurFiltre) return;
      const signe = h.type === "retour" ? -1 : 1;
      Object.entries(repartitionPaiement(h)).forEach(([mode, montant]) => { tot[mode] = (tot[mode] || 0) + signe * (montant || 0); });
    });
    return tot;
  }, [historique, dateF, vendeurFiltre]);

  // Détail : ventes pures vs règlements de créanciers (remboursements du jour)
  const detail = useMemo(() => {
    let ventesPures = 0, reglements = 0;
    const estReglement = (h) => {
      const ty = h.details_facture?.type || "";
      return ty === "Remboursement Partiel" || ty === "Solde de Compte" || (h.texte || "").includes("Versement");
    };
    historique.forEach(h => {
      if (h.date_iso !== dateF || h.type !== "vente") return;
      if (vendeurFiltre !== "tous" && (h.vendeur_nom || "Patron") !== vendeurFiltre) return;
      if (estReglement(h)) reglements += h.montant || 0;
      else ventesPures += h.montant || 0;
    });
    return { ventesPures, reglements };
  }, [historique, dateF, vendeurFiltre]);

  const ventesEspeces = totaux.especes || 0;

  /* CE QUI EST SORTI DU TIROIR — ajouté le 23 déc. 2026.

     L'attendu était `fond + ventesEspeces` et ne retenait que les
     ventes et les retours : les dépenses en espèces sortaient du tiroir
     sans jamais réduire ce qu'on attendait dedans. Sur les données
     réelles du patron, ses 4 dépenses étaient TOUTES en espèces
     (111 000 F) — dont une de 100 000 F, qui lui a annoncé ce soir-là
     un manque de 100 000 F dans sa caisse.

     Un écart faux est pire qu'une absence d'écart : il accuse
     quelqu'un. */
  const sortiesEsp = useMemo(
    () => sortiesEspeces(historique, { date: dateF, vendeur: vendeurFiltre }),
    [historique, dateF, vendeurFiltre]);

  /* ON APPELLE ecartCaisse AU LIEU DE LA RECOPIER — 23 déc. 2026.

     Cet écran recalculait l'attendu dans son coin
     (`fondF + ventesEspeces`) pendant que caisse.js exportait
     `ecartCaisse`, couverte par douze tests et appelée NULLE PART.
     Deux définitions du même chiffre, dont la testée n'était pas celle
     qui s'affichait : en ajoutant les sorties ici, j'allais en
     fabriquer une troisième.

     Le projet a déjà payé ce prix avec la règle du réassort. La caisse
     se calcule à un seul endroit. */
  const fondF = Math.max(0, parseInt(fond) || 0);
  const calc = ecartCaisse({ fond: fondF, ventesEspeces, sorties: sortiesEsp, compte });
  const attendu = calc.attendu;
  const compteF = calc.compte ?? 0;
  /* `ecart` reste un nombre pour l'affichage : ecartCaisse rend null
     tant que rien n'est tapé, et `cloturer()` refuse déjà ce cas plus
     haut. Zéro ici ne s'affiche donc jamais comme un vrai écart. */
  const ecart = calc.ecart ?? 0;
  const totalGlobal = MODES_PAIEMENT.reduce((s, m) => s + (totaux[m.id] || 0), 0);

  const cloturer = async () => {
    if (compte === "") { onStatut("⚠️ Saisis le montant compté en caisse."); return; }
    setEnCours(true);

    const ligne = {
      boutique_id: boutiqueActive.id,
      vendeur_nom: vendeurFiltre === "tous" ? "Tous" : vendeurFiltre,
      date: dateF,
      fond_caisse: fondF,
      ventes_especes: ventesEspeces,
      sorties_especes: sortiesEsp,
      attendu_especes: attendu,
      compte_especes: compteF,
      ecart,
      totaux_modes: totaux,
    };

    let { error: errCloture } = await supabase.from("clotures").insert(ligne);

    /* LA COLONNE `sorties_especes` EST NOUVELLE (migration 67). Tant
       qu'elle n'est pas appliquée, la base refuse TOUTE la ligne — et le
       commerçant ne pourrait plus clôturer du tout. On réessaie donc
       sans elle.

       L'ATTENDU, LUI, RESTE JUSTE : il est calculé avant d'écrire, et
       `attendu_especes` le porte. Seul le DÉTAIL de la sortie n'est pas
       conservé, ce qui n'empêche ni la clôture ni l'écart d'être bons.
       Bloquer la caisse du soir pour une colonne de confort serait un
       mauvais échange. */
    if (errCloture && estIndisponible(errCloture)) {
      const { sorties_especes, ...sansSorties } = ligne;
      ({ error: errCloture } = await supabase.from("clotures").insert(sansSorties));
    }
    setEnCours(false);
    if (errCloture) {
      // Sans ce contrôle, la caisse semblait clôturée alors que rien n'était
      // enregistré : l'écart du jour disparaissait sans trace.
      onStatut(`❌ La clôture n'a pas été enregistrée (${errCloture.message}). Rien n'a changé, recommence.`);
      return;
    }
    setFond(""); setCompte("");
    onStatut(!estPatron ? "✅ Caisse clôturée. Merci !" : ecart === 0 ? "✅ Caisse clôturée, aucun écart." : `⚠️ Caisse clôturée. Écart : ${fmt(ecart)}`);
    charger();
  };

  return (
    <div style={{ padding: "0 12px 12px" }}>
      {estGlobal && (
        <div style={{ background: C.surface, borderRadius: 8, border: `1px solid ${C.border}`, padding: 10, marginBottom: 10, fontSize: 12, color: C.muted }}>
          <Icone nom="boutique" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />
          Les clôtures de toutes tes boutiques. On compte sa caisse dans une boutique : choisis-la en haut.
        </div>
      )}
      {/* FILTRES */}
      <div style={{ ...styleCarte(), padding: 14, marginBottom: 12 }}>
        <div style={{ display: "flex", gap: 8 }}>
          <input type="date" value={dateF} onChange={e => setDateF(e.target.value)}
            style={{ flex: 1, padding: "8px 10px", background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 6, color: C.text, fontSize: 12 }} />
          {estPatron && (
            <select value={vendeurFiltre} onChange={e => setVendeurFiltre(e.target.value)}
              style={{ flex: 1, padding: "8px 10px", background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 6, color: C.text, fontSize: 12 }}>
              <option value="tous">{t("tous_vendeurs")}</option>
              {vendeurs.map(v => <option key={v} value={v}>{v}</option>)}
            </select>
          )}
        </div>
      </div>

      {/* L'OUVERTURE DU JOUR — EN HAUT, parce que c'est le geste du matin.

          Pas d'écran séparé : c'est la même caisse, le matin et le soir.
          Un onglet de plus aurait voulu dire un chemin de plus à trouver,
          pour une seule question — « combien y a-t-il dans le tiroir ? ». */}
      {!estGlobal && (
        <div style={{ ...styleCarte(), padding: 14, marginBottom: 12 }}>
          <div style={{ color: C.muted, fontWeight: "bold", fontSize: 11, marginBottom: 10 }}>
            <Icone nom="heure" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />
            OUVERTURE DE LA CAISSE
          </div>

          {ouverture ? (
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                <span style={{ color: C.muted }}>Fond compté à l&apos;ouverture</span>
                <strong style={{ color: C.green }}>{fmt(ouverture.fond)}</strong>
              </div>
              <div style={{ fontSize: 11, color: C.muted, marginTop: 4 }}>
                {ouverture.heure ? `À ${ouverture.heure}` : "Ouverte"}
                {ouverture.ouvert_par ? ` par ${ouverture.ouvert_par}` : ""}
                {" · repris automatiquement dans le comptage ci-dessous."}
              </div>
            </div>
          ) : migrationManquante ? (
            <div style={{ fontSize: 12, color: C.muted, lineHeight: 1.5 }}>
              Mise à jour de la base requise (migration 65) pour enregistrer
              l&apos;ouverture. En attendant, la caisse fonctionne comme avant :
              tape le fond dans le comptage ci-dessous.
            </div>
          ) : (
            <div>
              <div style={{ fontSize: 12, color: C.muted, marginBottom: 9, lineHeight: 1.5 }}>
                Compte le tiroir <strong>maintenant</strong>, avant la première vente.
                Ce soir, l&apos;écart sera juste au lieu d&apos;être deviné.
              </div>
              <div style={{ display: "flex", gap: 6 }}>
                <input type="number" inputMode="numeric" value={fondOuverture}
                  onChange={e => setFondOuverture(e.target.value)}
                  aria-label="Fond de caisse à l&apos;ouverture" placeholder="Montant dans le tiroir"
                  style={{ flex: 1, padding: "9px 10px", background: C.surface2,
                    border: `1px solid ${C.border}`, borderRadius: 6, color: C.text, fontSize: 13 }} />
                <button onClick={faireOuverture} disabled={ouvertureEnCours}
                  style={{ padding: "9px 14px", background: C.green, color: "#FFFFFF", border: "none",
                    borderRadius: 6, fontWeight: "bold", fontSize: 12,
                    cursor: ouvertureEnCours ? "default" : "pointer", opacity: ouvertureEnCours ? 0.6 : 1 }}>
                  {ouvertureEnCours ? "..." : "Ouvrir"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TOTAUX PAR MODE */}
      <div style={{ ...styleCarte(), padding: 14, marginBottom: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
          <div style={{ color: C.muted, fontWeight: "bold", fontSize: 11 }}><Icone nom="argent" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />{t("encaissements_jour").toUpperCase()}</div>
          <div style={{ color: C.text, fontWeight: "bold", fontSize: 12 }}>{fmt(totalGlobal)}</div>
        </div>
        {MODES_PAIEMENT.filter(m => totaux[m.id] > 0).map(m => (
          <div key={m.id} style={{ display: "flex", justifyContent: "space-between", padding: "5px 0", fontSize: 13 }}>
            <span style={{ color: C.text }}>{m.emoji} {m.label}</span>
            <span style={{ color: m.color, fontWeight: "bold" }}>{fmt(totaux[m.id])}</span>
          </div>
        ))}
        {/* Détail de la provenance */}
        <div style={{ borderTop: `1px solid ${C.border}`, marginTop: 6, paddingTop: 6 }}>
          <div style={{ display: "flex", justifyContent: "space-between", padding: "3px 0", fontSize: 12 }}>
            <span style={{ color: C.muted }}><Icone nom="panier" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />Ventes du jour</span>
            <span style={{ color: C.text }}>{fmt(detail.ventesPures)}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", padding: "3px 0", fontSize: 12 }}>
            <span style={{ color: C.muted }}><Icone nom="credits" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />Règlements créanciers</span>
            <span style={{ color: C.text }}>{fmt(detail.reglements)}</span>
          </div>
        </div>
        {totalGlobal === 0 && <div style={{ color: C.muted, fontSize: 12, fontStyle: "italic" }}>Aucune vente ce jour.</div>}
      </div>

      {/* COMPTAGE ESPÈCES */}
      <div style={{ ...styleCarte(), padding: 14, marginBottom: 12 }}>
        <div style={{ color: C.muted, fontWeight: "bold", fontSize: 11, marginBottom: 10 }}><Icone nom="balance" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />{t("comptage_especes").toUpperCase()}</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <Ligne label={t("fond_caisse")} >
            <input type="number" inputMode="numeric" value={fond}
              onChange={e => { setFond(e.target.value); setFondAuto(false); }}
              aria-label="Fond de caisse du matin" placeholder="0" style={inp} />
          </Ligne>
          {/* D'OÙ VIENT CE FOND. Un écart calculé sur un fond compté le
              matin ne vaut pas la même chose qu'un écart calculé sur un
              fond tapé de mémoire le soir. Le patron doit savoir lequel il
              regarde avant d'accuser qui que ce soit. */}
          {fondAuto ? (
            <div style={{ fontSize: 11, color: C.green, marginTop: -4 }}>
              <Icone nom="valide" taille={12} style={{ verticalAlign: -2, marginRight: 4 }} />
              Compté ce matin à l&apos;ouverture.
            </div>
          ) : (fondF > 0 && (
            <div style={{ fontSize: 11, color: C.muted, marginTop: -4 }}>
              Tapé de mémoire : l&apos;écart sera approximatif.
            </div>
          ))}
          <Ligne label={t("ventes_especes")}><span style={{ color: C.green, fontWeight: "bold" }}>{fmt(ventesEspeces)}</span></Ligne>
          {/* ON MONTRE LA SORTIE, on ne la retranche pas en silence :
              un attendu plus bas sans explication se lit comme une
              erreur du logiciel. */}
          {sortiesEsp > 0 && (
            <Ligne label="Sorties en espèces (dépenses, fournisseurs)">
              <span style={{ color: C.red, fontWeight: "bold" }}>− {fmt(sortiesEsp)}</span>
            </Ligne>
          )}
          <div style={{ borderTop: `1px solid ${C.border}`, margin: "4px 0" }} />
          {/* Clôture aveugle : le vendeur ne voit pas l'attendu ni l'écart */}
          {estPatron ? (
            <Ligne label={t("attendu_caisse")}><span style={{ color: C.text, fontWeight: "bold" }}>{fmt(attendu)}</span></Ligne>
          ) : (
            <div style={{ fontSize: 11, color: C.muted, fontStyle: "italic", padding: "2px 0" }}>
              <Icone nom="verrou" taille={13} style={{ verticalAlign: -2, marginRight: 5 }} />
              Compte la caisse à l'aveugle. L'écart sera vérifié par le gérant.
            </div>
          )}
          {!estGlobal && <Ligne label={t("compte_physique")}>
            <input type="number" inputMode="numeric" value={compte} onChange={e => setCompte(e.target.value)} aria-label="Montant compté en caisse" placeholder="0" style={inp} />
          </Ligne>}
          {estPatron && compte !== "" && (
            <div style={{ background: (ecart === 0 ? C.green : C.red) + "18", border: `1px solid ${(ecart === 0 ? C.green : C.red)}55`, borderRadius: 8, padding: 10, textAlign: "center", marginTop: 4 }}>
              <div style={{ fontSize: 11, color: C.muted }}>{t("ecart").toUpperCase()}</div>
              <div style={{ fontSize: 20, fontWeight: "bold", color: ecart === 0 ? C.green : C.red }}>
                {ecart > 0 ? "+" : ""}{fmt(ecart)}
              </div>
              <div style={{ fontSize: 11, color: C.muted }}>{ecart === 0 ? "Caisse juste" : ecart > 0 ? "Excédent" : "Manquant"}</div>
            </div>
          )}
          <button onClick={cloturer} disabled={enCours}
            style={{ padding: 12, background: enCours ? C.muted : C.green, color: C.bg, border: "none", borderRadius: 8, fontWeight: "bold", fontSize: 14, cursor: "pointer", marginTop: 4 }}>
            {enCours ? "…" : <><Icone nom="verrou" taille={14} style={{ verticalAlign: -2, marginRight: 5 }} />{t("cloturer_caisse")}</>}
          </button>
        </div>
      </div>

      {/* HISTORIQUE DES CLÔTURES */}
      <div style={{ ...styleCarte(), padding: 14 }}>
        <div style={{ color: C.muted, fontWeight: "bold", fontSize: 11, marginBottom: 10 }}><Icone nom="inventaire" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />{t("clotures_recentes").toUpperCase()}</div>
        {passees.length === 0 && <div style={{ color: C.muted, fontSize: 12, fontStyle: "italic" }}>Aucune clôture enregistrée.</div>}
        {passees.map(c => (
          <div key={c.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0", borderBottom: `1px solid ${C.border}`, fontSize: 12, gap: 8 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ color: C.text }}>{c.date} · {c.vendeur_nom}</div>
              <div style={{ color: C.muted, fontSize: 11 }}>Attendu {fmt(c.attendu_especes)} · Compté {fmt(c.compte_especes)}</div>
              {/* SANS LE NOM DE LA BOUTIQUE, une liste mélangée est
                  illisible : on voit la ligne sans savoir où aller. */}
              {estGlobal && (
                <div style={{ color: C.muted, fontSize: 11, marginTop: 2 }}>
                  <Icone nom="boutique" taille={11} style={{ verticalAlign: -2, marginRight: 4 }} />
                  {nomsBoutiques[String(c.boutique_id)] || "Boutique"}
                </div>
              )}
            </div>
            <span style={{ background: (c.ecart === 0 ? C.green : C.red) + "22", color: c.ecart === 0 ? C.green : C.red, border: `1px solid ${(c.ecart === 0 ? C.green : C.red)}55`, borderRadius: 12, padding: "2px 8px", fontSize: 11, fontWeight: "bold", flexShrink: 0, whiteSpace: "nowrap" }}>
              {c.ecart > 0 ? "+" : ""}{fmt(c.ecart)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

const Ligne = ({ label, children }) => (
  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
    <span style={{ color: C.muted, fontSize: 12 }}>{label}</span>
    {children}
  </div>
);

const inp = { width: 120, padding: "7px 10px", background: "var(--surface2)", border: "1px solid var(--border)", borderRadius: 12, color: "var(--text)", fontSize: 13, textAlign: "right", outline: "none" };
