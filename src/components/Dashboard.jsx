import { useState, useMemo } from "react";
import { C, fmt, MODES_PAIEMENT, todayISO, ageEnJours, SEUIL_RETARD, repartitionPaiement, R, OMBRE, TAILLES, styleCarte as carte } from "../theme";
import { t } from "../i18n";
import { Icone, Pastille } from "../icones";

const StatCard = ({ label, value, color, sub }) => (
  <div style={{ ...carte(), padding: 16 }}>
    <div style={{ fontSize: TAILLES.texte, color: C.muted }}>{label}</div>
    <div style={{ fontSize: TAILLES.gros, fontWeight: 700, color, marginTop: 6, letterSpacing: -0.3 }}>{fmt(value)}</div>
    {sub && <div style={{ fontSize: TAILLES.petit, color: C.muted, marginTop: 3 }}>{sub}</div>}
  </div>
);

const BarChart = ({ data, label }) => {
  const max = Math.max(...data.map(d => d.value), 1);
  return (
    <div style={{ padding: "4px 0" }}>
      <div style={{ fontSize: 12, color: C.muted, marginBottom: 12 }}>{label}</div>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 6, height: 88 }}>
        {data.map((d, i) => (
          <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 5 }}>
            <div style={{ fontSize: 11, color: C.muted }}>{d.value > 0 ? fmt(d.value) : ""}</div>
            <div style={{
              width: "100%",
              height: `${Math.max((d.value / max) * 60, d.value > 0 ? 4 : 0)}px`,
              background: d.color || C.green,
              borderRadius: 8,
              transition: "height 0.3s"
            }} />
            <div style={{ fontSize: 11, color: C.muted, textAlign: "center" }}>{d.label}</div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default function Dashboard({ kpi, historique, credits, produits, dettesFournisseurs = 0, estPatron = true, onImprimer, onWhatsApp, onVoirCredits, cameras = [], peutGererCameras = false, onSurveillance }) {
  const alertesStock = produits.filter(p => (p.stock || 0) <= 2);
  const creancesEnRetard = useMemo(
    () => credits.filter(c => (c.reste_a_payer || 0) > 0 && ageEnJours(c) >= SEUIL_RETARD),
    [credits]
  );

  // Jour consulté (défaut = aujourd'hui). Le Patron peut remonter dans le temps.
  const [dateSel, setDateSel] = useState(todayISO());
  const estAujourdhui = dateSel === todayISO();

  // Mouvements du jour sélectionné uniquement
  const histoJour = useMemo(
    () => historique.filter(h => h.date_iso === dateSel),
    [historique, dateSel]
  );

  // KPI du jour (CA / dépenses / bénéfice). Les créances restent cumulées (kpi.dettes).
  const kpiJour = useMemo(() => {
    let ca = 0, dep = 0, marge = 0;
    histoJour.forEach(h => {
      if (h.type === "vente") { ca += h.montant || 0; marge += h.benefice_etabli || 0; }
      else if (h.type === "retour") { ca -= h.montant || 0; marge += h.benefice_etabli || 0; }
      else if (h.type === "depense") dep += h.montant || 0;
    });
    return { ca, depenses: dep, benefice: marge - dep };
  }, [histoJour]);

  // Graphique : 7 jours se terminant au jour sélectionné
  const chartData = useMemo(() => {
    const jours = [];
    const base = new Date(dateSel + "T12:00:00");
    for (let i = 6; i >= 0; i--) {
      const d = new Date(base); d.setDate(d.getDate() - i);
      const iso = d.toISOString().split("T")[0];
      const label = d.toLocaleDateString("fr-FR", { weekday: "short" }).slice(0, 2);
      const ventes = historique.filter(h => h.date_iso === iso && (h.type === "vente" || h.type === "retour"))
        .reduce((s, h) => s + (h.type === "retour" ? -(h.montant || 0) : (h.montant || 0)), 0);
      jours.push({ label, value: ventes, color: iso === dateSel ? C.green : C.green + "99" });
    }
    return jours;
  }, [historique, dateSel]);

  // Totaux encaissés par mode de paiement (ventes/retours du jour sélectionné)
  const totauxParMode = MODES_PAIEMENT.map(m => ({
    ...m,
    total: histoJour
      .filter(h => h.type === "vente" || h.type === "retour")
      .reduce((s, h) => { const part = repartitionPaiement(h)[m.id] || 0; return s + (h.type === "retour" ? -part : part); }, 0),
  }));
  const totalEncaisse = totauxParMode.reduce((s, m) => s + m.total, 0);

  const boutiqueVide = produits.length === 0 && historique.length === 0;

  return (
    <div style={{ padding: "0 12px 12px" }}>
      {/* SÉLECTEUR DE DATE (discret) */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: C.text, fontWeight: 600 }}>
          <Pastille nom="date" ton="vert" diametre={30} taille={16} />
          {estAujourdhui ? "Aujourd'hui" : new Date(dateSel + "T12:00:00").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {!estAujourdhui && (
            <button onClick={() => setDateSel(todayISO())}
              style={{ background: C.vertClair, color: C.green, border: "none", borderRadius: R.bouton, padding: "7px 11px", fontSize: 11, fontWeight: 600, cursor: "pointer" }}>
              Aujourd'hui
            </button>
          )}
          <input type="date" value={dateSel} max={todayISO()} onChange={e => setDateSel(e.target.value || todayISO())}
            style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: R.bouton, color: C.text, fontSize: 12, padding: "7px 9px" }} />
        </div>
      </div>

      {/* SURVEILLANCE : direct caméra boutique (patron/gérant) */}
      {onSurveillance && (cameras.length > 0 || peutGererCameras) && (
        <button onClick={onSurveillance}
          style={{ width: "100%", padding: 13, marginBottom: 12, background: C.vertClair, color: C.green, border: "none", borderRadius: R.bouton, fontWeight: 600, fontSize: 13, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
          <Icone nom="journal" taille={18} /> Voir le direct boutique {cameras.length > 0 ? `(${cameras.length} caméra${cameras.length > 1 ? "s" : ""})` : "— configurer"}
        </button>
      )}

      {/* ALERTE RELANCES : créances en retard */}
      {estPatron && creancesEnRetard.length > 0 && (
        <div onClick={onVoirCredits} style={{ background: C.red + "12", borderRadius: R.carte, border: "none", boxShadow: OMBRE.douce, padding: 14, marginBottom: 12, cursor: onVoirCredits ? "pointer" : "default", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Pastille nom="heure" ton="rouge" />
            <div style={{ fontSize: 13, color: C.text }}>
              <b>{creancesEnRetard.length} client(s)</b> te doivent de l'argent depuis +{SEUIL_RETARD}j
              <div style={{ fontSize: 11, color: C.red, fontWeight: 600, marginTop: 2 }}>{fmt(creancesEnRetard.reduce((s, c) => s + (c.reste_a_payer || 0), 0))} à récupérer</div>
            </div>
          </div>
          <span style={{ color: C.red, fontSize: 18 }}>›</span>
        </div>
      )}

      {boutiqueVide && (
        <div style={{ background: C.surface, borderRadius: 12, border: `1px solid ${C.green}55`, padding: 18, marginBottom: 12 }}>
          <div style={{ fontSize: 15, fontWeight: "bold", color: C.text, marginBottom: 10 }}>Bienvenue ! Démarre en 2 étapes</div>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 10, marginBottom: 8 }}>
            <span style={{ display: "inline-flex", color: C.blue }}><Icone nom="stock" taille={20} /></span>
            <div style={{ fontSize: 13, color: C.muted }}><b style={{ color: C.text }}>1. Ajoute tes produits</b><br />Onglet ➕ Saisie → « Stock » → mets prix d'achat, prix de vente et quantité.</div>
          </div>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
            <span style={{ display: "inline-flex", color: C.green }}><Icone nom="panier" taille={20} /></span>
            <div style={{ fontSize: 13, color: C.muted }}><b style={{ color: C.text }}>2. Enregistre ta première vente</b><br />Onglet ➕ Saisie → ajoute au panier → choisis le paiement → valide.</div>
          </div>
        </div>
      )}

      {/* CARTE HÉROS : le chiffre pour lequel on ouvre l'app */}
      <div style={{ ...carte(), padding: 20, marginBottom: 10 }}>
        <div style={{ fontSize: TAILLES.texte, color: C.muted }}>
          {estPatron ? t("benefice_net") : t("chiffre_affaires")} <span style={{ fontSize: TAILLES.petit }}>· {estAujourdhui ? "du jour" : "ce jour-là"}</span>
        </div>
        <div style={{ fontSize: TAILLES.hero, fontWeight: 700, letterSpacing: -1, lineHeight: 1.15, marginTop: 6,
          color: estPatron ? (kpiJour.benefice >= 0 ? C.positif : C.red) : C.positif }}>
          {fmt(estPatron ? kpiJour.benefice : kpiJour.ca)}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 10, fontSize: TAILLES.petit, color: C.muted }}>
          <Icone nom="stats" taille={14} />
          {histoJour.filter(h => h.type === "vente").length} vente(s)
        </div>
      </div>

      {/* CHIFFRES SECONDAIRES */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 12 }}>
        {estPatron && <StatCard label={t("chiffre_affaires")} value={kpiJour.ca} color={C.text} sub={estAujourdhui ? "du jour" : "ce jour-là"} />}
        {estPatron && <StatCard label={t("depenses")} value={kpiJour.depenses} color={C.red} sub={estAujourdhui ? "du jour" : "ce jour-là"} />}
        <StatCard label={t("creances")} value={kpi.dettes} color={C.red} sub={`cumul · ${credits.length} client(s)`} />
        {estPatron && dettesFournisseurs > 0 && (
          <StatCard label="Dettes fournisseurs" value={dettesFournisseurs} color={C.red} sub="à payer" />
        )}
      </div>

      {/* TRÉSORERIE NETTE : ce qu'on me doit − ce que je dois */}
      {estPatron && (kpi.dettes > 0 || dettesFournisseurs > 0) && (
        <div style={{ ...carte(), padding: 16, marginBottom: 12, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Pastille nom="balance" ton="vert" />
            <div>
              <div style={{ fontSize: 12, color: C.text, fontWeight: 600 }}>Position nette</div>
              <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>créances {fmt(kpi.dettes)} − dettes {fmt(dettesFournisseurs)}</div>
            </div>
          </div>
          <div style={{ fontSize: 19, fontWeight: 700, color: (kpi.dettes - dettesFournisseurs) >= 0 ? C.positif : C.red }}>
            {fmt(kpi.dettes - dettesFournisseurs)}
          </div>
        </div>
      )}

      {/* RÉPARTITION CAISSE PAR MODE DE PAIEMENT */}
      <div style={{ ...carte(), padding: 16, marginBottom: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Pastille nom="argent" ton="vert" diametre={30} taille={16} />
            <span style={{ color: C.text, fontWeight: 600, fontSize: 13 }}>{t("caisse_par_mode")}</span>
          </div>
          <div style={{ color: C.text, fontSize: 14, fontWeight: 700 }}>{fmt(totalEncaisse)}</div>
        </div>
        {totalEncaisse === 0 ? (
          <div style={{ color: C.muted, fontSize: 12, fontStyle: "italic" }}>Aucun encaissement enregistré.</div>
        ) : (
          totauxParMode.filter(m => m.total > 0).map(m => {
            const pct = Math.round((m.total / totalEncaisse) * 100);
            return (
              <div key={m.id} style={{ marginBottom: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4 }}>
                  <span style={{ color: C.text }}>{m.emoji} {m.label}</span>
                  <span style={{ color: m.color, fontWeight: "bold" }}>{fmt(m.total)} <span style={{ color: C.muted, fontWeight: "normal" }}>· {pct}%</span></span>
                </div>
                <div style={{ background: C.bg, borderRadius: 999, height: 7, overflow: "hidden" }}>
                  <div style={{ background: m.color, height: 7, width: `${pct}%`, borderRadius: 999, transition: "width 0.3s" }} />
                </div>
              </div>
            );
          })
        )}
      </div>

      <div style={{ ...carte(), padding: 16, marginBottom: 12 }}>
        <BarChart data={chartData} label={`${t("ventes_7j")} (FCFA)`} />
      </div>

      {alertesStock.length > 0 && (
        <div style={{ ...carte(), padding: 16, marginBottom: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
            <Pastille nom="alerte" ton="rouge" diametre={30} taille={16} />
            <span style={{ color: C.red, fontWeight: 600, fontSize: 13 }}>{t("alertes_stock")} ({alertesStock.length})</span>
          </div>
          {/* Un commerçant avec des centaines d'articles en rupture n'a pas
              besoin de la liste entière sur l'accueil : le compte est au-dessus,
              la liste complète est dans l'écran Stock. */}
          {alertesStock.slice(0, 10).map(p => (
            <div key={p.id} style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: `1px solid ${C.border}`, fontSize: 13 }}>
              <span style={{ color: C.text }}>{p.nom}</span>
              <span style={{ background: C.red + "14", color: C.red, border: "none", borderRadius: 999, padding: "3px 10px", fontSize: 11, fontWeight: 600 }}>
                {p.stock} unité(s)
              </span>
            </div>
          ))}
          {alertesStock.length > 10 && (
            <div style={{ color: C.muted, fontSize: 12, paddingTop: 10, fontStyle: "italic" }}>
              + {alertesStock.length - 10} autre(s) article(s) en rupture — liste complète dans Stock.
            </div>
          )}
        </div>
      )}

      <div style={{ ...carte(), padding: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
          <Pastille nom="historique" ton="vert" diametre={30} taille={16} />
          <span style={{ color: C.text, fontWeight: 600, fontSize: 13 }}>{t("dernieres_operations")}</span>
        </div>
        {/* Pas de hauteur fixe avec son propre défilement. Une boîte de 220 px
            qui défile toute seule au milieu de l'écran d'accueil attrape le
            pouce : le commerçant croit faire défiler la page et ne bouge que
            la boîte. La liste est déjà bornée à 30 lignes juste en dessous,
            elle peut donc couler dans la page comme le reste. */}
        <div>
          {histoJour.slice(0, 30).map(h => (
            <div key={h.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0", borderBottom: `1px solid ${C.border}`, fontSize: 12, gap: 8 }}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ color: C.muted, marginRight: 6 }}>{h.heure}</span>
                <span style={{ color: C.text }}>{h.texte}</span>
                {(h.details_facture?.beneficiaire || h.vendeur_nom) && (
                  <span style={{ color: h.type === "depense" ? C.red : C.muted, fontSize: 11, marginLeft: 6, fontWeight: h.type === "depense" ? "bold" : "normal" }}>
                    <Icone nom="personne" taille={12} style={{ verticalAlign: -2, marginRight: 4 }} />
                    {h.details_facture?.beneficiaire || h.vendeur_nom}
                    {h.details_facture?.beneficiaire && h.vendeur_nom && (
                      <span style={{ color: C.muted, fontWeight: "normal" }}> · saisi par {h.vendeur_nom}</span>
                    )}
                  </span>
                )}
              </span>
              <div style={{ display: "flex", gap: 6, alignItems: "center", flexShrink: 0, whiteSpace: "nowrap" }}>
                {h.type === "transfert" ? (
                  <span style={{ background: C.blue + "22", color: C.blue, border: `1px solid ${C.blue}44`, borderRadius: 12, padding: "2px 8px", fontSize: 11, fontWeight: "bold" }}>
                    Mouvement
                  </span>
                ) : (
                  <span style={{ color: h.type === "vente" ? C.green : h.type === "depense" ? C.red : C.text, fontWeight: "bold" }}>
                    {h.type === "depense" ? "-" : "+"}{fmt(h.montant)}
                  </span>
                )}
                {h.type === "vente" && (
                  <>
                    <button aria-label="Envoyer le reçu par WhatsApp" title="Envoyer le reçu par WhatsApp" onClick={() => onWhatsApp(h)} style={{ background: "#25D36622", color: "#25D366", border: "1px solid #25D36644", padding: "2px 6px", borderRadius: 4, fontSize: 11, cursor: "pointer" }}><Icone nom="whatsapp" taille={16} /></button>
                    <button aria-label="Imprimer le reçu" title="Imprimer le reçu" onClick={() => onImprimer(h)} style={{ background: C.green + "22", color: C.green, border: `1px solid ${C.green}44`, padding: "2px 6px", borderRadius: 4, fontSize: 11, cursor: "pointer" }}><Icone nom="imprimer" taille={16} /></button>
                  </>
                )}
              </div>
            </div>
          ))}
          {histoJour.length === 0 && <div style={{ color: C.muted, fontSize: 12, fontStyle: "italic" }}>{t("aucune_operation")}</div>}
        </div>
      </div>
    </div>
  );
}
