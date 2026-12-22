import { useState, useMemo } from "react";
import { C, fmt, styleCarte } from "../theme";
import { Icone } from "../icones";
import {
  PERIODES, evolutionVentes, topArticles, stockParCategorie,
  parModeReglement, activiteParHeure, totalPeriode,
} from "../graphiques";
import { imprimerRapportCommercial, imprimerRapportFinancier } from "../rapport";
import { BLOQUEE } from "../impression";

/* LES GRAPHIQUES.

   Tout est dessiné à la main, sans bibliothèque. Une bibliothèque de
   graphiques pèse 150 à 400 Ko : sur un téléphone à Issia, en 3G, c'est
   une minute d'attente pour des barres qu'on sait tracer en SVG.

   COULEURS : prises dans le thème (C.*), jamais écrites en dur, pour que
   le mode sombre suive. Les tailles de texte ne descendent jamais sous
   11 px — règle de l'application, voir lisibilite.test.js. */

/* La palette des données vient du thème (C.serie), pas d'ici : elle doit
   suivre le mode sombre. Lue à l'appel et non au chargement du module,
   sinon elle resterait figée sur la palette du démarrage. */
const TEINTES = () => C.serie || [C.green, C.yellow, C.red, C.muted];

/* ───────────────────────── LES BARRES ───────────────────────── */

function Barres({ donnees, titre, couleur, formatValeur = fmt }) {
  const max = Math.max(...donnees.map(d => d.value), 1);
  /* Sur une longue série (30 jours, 24 heures), on n'écrit pas une
     étiquette sous chaque barre : elles se chevaucheraient et on ne
     lirait plus rien. Une sur quatre suffit à se repérer. */
  const pas = donnees.length > 12 ? Math.ceil(donnees.length / 7) : 1;

  return (
    <div style={{ ...styleCarte(), padding: 12, marginBottom: 10 }}>
      <div style={{ fontSize: 11, color: C.muted, fontWeight: "bold", marginBottom: 10 }}>{titre}</div>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 3, height: 96 }}>
        {donnees.map((d, i) => {
          const h = d.value > 0 ? Math.max((d.value / max) * 72, 3) : 0;
          return (
            <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column",
              alignItems: "center", justifyContent: "flex-end", gap: 3, minWidth: 0 }}>
              <div title={`${d.label} : ${formatValeur(d.value)}`}
                style={{ width: "100%", height: `${h}px`, background: d.value > 0 ? (couleur || C.green) : "transparent",
                  borderRadius: "3px 3px 0 0", minHeight: d.value > 0 ? 3 : 0 }} />
              <div style={{ fontSize: 11, color: C.muted, whiteSpace: "nowrap",
                visibility: i % pas === 0 ? "visible" : "hidden" }}>{d.label}</div>
            </div>
          );
        })}
      </div>
      {max <= 1 && (
        <div style={{ fontSize: 11, color: C.muted, textAlign: "center", paddingTop: 8 }}>
          Rien sur cette période.
        </div>
      )}
    </div>
  );
}

/* ───────────────────────── L'ANNEAU ─────────────────────────

   Un anneau et non un camembert : le trou du milieu sert à écrire le
   total, qu'on cherche de toute façon. Tracé avec un seul cercle et des
   pointillés calculés — pas d'arcs à assembler, donc rien à casser. */

function Anneau({ parts, total, titre, formatValeur = fmt }) {
  const teintes = TEINTES();
  const R = 54, EP = 20;
  const perimetre = 2 * Math.PI * R;

  /* LES DÉCALAGES SONT CALCULÉS AVANT LE DESSIN.

     Première version : un compteur incrémenté dans le map. Le lint du
     projet le refuse à juste titre — modifier une variable pendant le
     rendu donne des résultats qui dépendent de l'ordre d'exécution, et
     React ne garantit pas cet ordre. On prépare donc les arcs d'abord. */
  const arcs = [];
  parts.reduce((avance, p) => {
    const longueur = (p.pct / 100) * perimetre;
    arcs.push({ part: p, longueur, decalage: avance });
    return avance + longueur;
  }, 0);

  if (parts.length === 0) {
    return (
      <div style={{ ...styleCarte(), padding: 12, marginBottom: 10 }}>
        <div style={{ fontSize: 11, color: C.muted, fontWeight: "bold", marginBottom: 8 }}>{titre}</div>
        <div style={{ fontSize: 11, color: C.muted, textAlign: "center", padding: "14px 0" }}>
          Rien à répartir sur cette période.
        </div>
      </div>
    );
  }

  return (
    <div style={{ ...styleCarte(), padding: 12, marginBottom: 10 }}>
      <div style={{ fontSize: 11, color: C.muted, fontWeight: "bold", marginBottom: 10 }}>{titre}</div>
      <div style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
        <svg width="132" height="132" viewBox="0 0 132 132" style={{ flexShrink: 0 }} role="img"
          aria-label={`Répartition : ${parts.map(p => `${p.nom} ${p.pct}%`).join(", ")}`}>
          {arcs.map((a2, i) => (
            <circle key={a2.part.nom} cx="66" cy="66" r={R} fill="none"
              stroke={teintes[i % teintes.length]} strokeWidth={EP}
              strokeDasharray={`${a2.longueur} ${perimetre - a2.longueur}`}
              strokeDashoffset={-a2.decalage}
              transform="rotate(-90 66 66)" />
          ))}
          <text x="66" y="62" textAnchor="middle" fill={C.muted} fontSize="11">TOTAL</text>
          <text x="66" y="78" textAnchor="middle" fill={C.text} fontSize="13" fontWeight="bold">
            {formatValeur(total)}
          </text>
        </svg>

        {/* LA LÉGENDE PORTE LES CHIFFRES. Un anneau seul ne se lit pas :
            on compare mal deux arcs à l'œil. C'est la légende qui dit. */}
        <div style={{ flex: "1 1 160px", minWidth: 150 }}>
          {parts.map((p, i) => (
            <div key={p.nom} style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 6 }}>
              <span style={{ width: 11, height: 11, borderRadius: 3, flexShrink: 0,
                background: teintes[i % teintes.length] }} />
              <span style={{ fontSize: 12, flex: 1, minWidth: 0, overflow: "hidden",
                textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                title={p.detail ? p.detail.join(", ") : p.nom}>{p.nom}</span>
              <span style={{ fontSize: 12, color: C.muted, whiteSpace: "nowrap" }}>
                {p.pct}% · {formatValeur(p.valeur)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────── LE PALMARÈS ───────────────────────── */

function Palmares({ articles, par, onPar }) {
  const max = Math.max(...articles.map(a => (par === "unites" ? a.unites : a.ca)), 1);
  return (
    <div style={{ ...styleCarte(), padding: 12, marginBottom: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
        <div style={{ fontSize: 11, color: C.muted, fontWeight: "bold" }}>
          <Icone nom="cible" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />LES 10 PREMIERS
        </div>
        {/* DEUX LECTURES, parce qu'elles ne donnent pas le même gagnant :
            l'article qui PART le plus n'est pas celui qui RAPPORTE le
            plus. Trancher à la place du patron le tromperait. */}
        <div style={{ display: "flex", gap: 4 }}>
          {[["ca", "Argent"], ["unites", "Quantité"]].map(([v, l]) => (
            <button key={v} onClick={() => onPar(v)}
              style={{ padding: "4px 9px", fontSize: 11, borderRadius: 6, cursor: "pointer",
                border: `1px solid ${par === v ? C.green : C.border}`,
                background: par === v ? C.green + "22" : "transparent",
                color: par === v ? C.green : C.muted, fontWeight: par === v ? "bold" : "normal" }}>
              {l}
            </button>
          ))}
        </div>
      </div>

      {articles.length === 0 && (
        <div style={{ fontSize: 11, color: C.muted, textAlign: "center", padding: "14px 0" }}>
          Aucune vente sur cette période.
        </div>
      )}

      {articles.map((a, i) => {
        const v = par === "unites" ? a.unites : a.ca;
        return (
          <div key={a.nom} style={{ marginBottom: 9 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 3 }}>
              <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                <strong style={{ color: C.muted, marginRight: 6 }}>{i + 1}.</strong>{a.nom}
              </span>
              <span style={{ whiteSpace: "nowrap", paddingLeft: 8, fontWeight: "bold" }}>
                {par === "unites" ? `${a.unites} u` : fmt(a.ca)}
              </span>
            </div>
            <div style={{ height: 6, background: C.border, borderRadius: 3, overflow: "hidden" }}>
              <div style={{ width: `${Math.max((v / max) * 100, 2)}%`, height: "100%", background: C.green }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ───────────────────────── L'ÉCRAN ───────────────────────── */

export default function Graphiques({ historique = [], produits = [], voirPrixAchat = true,
  credits = [], dettesFournisseurs = 0, boutique = null, onStatut = null }) {
  const [periode, setPeriode] = useState("mois");
  const [par, setPar] = useState("ca");

  const total = useMemo(() => totalPeriode(historique, periode), [historique, periode]);
  const evolution = useMemo(() => evolutionVentes(historique, periode), [historique, periode]);
  const top = useMemo(() => topArticles(historique, periode, par, 10), [historique, periode, par]);
  const modes = useMemo(() => parModeReglement(historique, periode), [historique, periode]);
  const heures = useMemo(() => activiteParHeure(historique, periode), [historique, periode]);
  const categories = useMemo(() => stockParCategorie(produits), [produits]);

  /* L'HEURE LA PLUS FORTE, dite en toutes lettres. Un graphique d'heures
     demande de chercher la plus haute barre ; la phrase le dit tout de
     suite, et c'est elle qui décide quand mettre le deuxième vendeur. */
  const pointe = useMemo(() => {
    const meilleure = heures.reduce((a, b) => (b.value > a.value ? b : a), heures[0] || { value: 0 });
    return meilleure && meilleure.value > 0 ? meilleure : null;
  }, [heures]);

  return (
    <div style={{ padding: "0 12px 12px" }}>
      {/* LE FILTRE DE PÉRIODE, en haut : il commande tout le reste. */}
      <div style={{ display: "flex", gap: 5, marginBottom: 10, flexWrap: "wrap" }}>
        {Object.entries(PERIODES).map(([cle, p]) => (
          <button key={cle} onClick={() => setPeriode(cle)}
            style={{ flex: "1 1 72px", padding: "8px 6px", fontSize: 11, borderRadius: 8, cursor: "pointer",
              border: `1px solid ${periode === cle ? C.green : C.border}`,
              background: periode === cle ? C.green + "22" : "transparent",
              color: periode === cle ? C.green : C.muted,
              fontWeight: periode === cle ? "bold" : "normal" }}>
            {p.label}
          </button>
        ))}
      </div>

      {/* LE TOTAL DE LA PÉRIODE. Sans lui, il faudrait additionner les
          barres à l'œil. */}
      <div style={{ ...styleCarte(), padding: 12, marginBottom: 10 }}>
        <div style={{ fontSize: 11, color: C.muted, fontWeight: "bold", marginBottom: 6 }}>
          {PERIODES[periode].label.toUpperCase()}
        </div>
        <div style={{ fontSize: 22, fontWeight: "bold", color: C.green, lineHeight: 1.1 }}>{fmt(total.ca)}</div>
        <div style={{ fontSize: 12, color: C.muted, marginTop: 4 }}>
          {total.ventes} vente(s){total.retours > 0 ? ` · ${total.retours} retour(s) déduit(s)` : ""}
        </div>
      </div>

      <Barres donnees={evolution} couleur={C.green}
        titre={`ÉVOLUTION DES VENTES — ${PERIODES[periode].label.toUpperCase()}`} />

      <Palmares articles={top} par={par} onPar={setPar} />

      <Anneau parts={modes.parts} total={modes.total} titre="COMMENT ON M'A PAYÉ" />

      <Barres donnees={heures} couleur={TEINTES()[2]} titre="À QUELLE HEURE ON TRAVAILLE" />
      {pointe && (
        <div style={{ fontSize: 12, color: C.muted, textAlign: "center", marginTop: -4, marginBottom: 10 }}>
          Le plus gros passe à <strong style={{ color: TEINTES()[2] }}>{pointe.label}</strong> — {pointe.ventes} vente(s), {fmt(pointe.value)}.
        </div>
      )}

      {/* LES DEUX RAPPORTS, SUR LA PÉRIODE AFFICHÉE.

          Placés EN BAS : on imprime après avoir regardé, pas avant. Et le
          bouton reprend la période choisie plus haut, sinon on imprimerait
          autre chose que ce qu'on vient de lire. */}
      <div style={{ ...styleCarte(), padding: 12, marginBottom: 10 }}>
        <div style={{ fontSize: 11, color: C.muted, fontWeight: "bold", marginBottom: 4 }}>
          <Icone nom="imprimer" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />
          IMPRIMER — {PERIODES[periode].label.toUpperCase()}
        </div>
        <div style={{ fontSize: 11, color: C.muted, marginBottom: 10, lineHeight: 1.45 }}>
          Le rapport commercial ne contient aucune marge : il peut être remis à l&apos;équipe.
          Le rapport financier montre les marges et les dettes — garde-le pour toi.
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button onClick={() => {
            const r = imprimerRapportCommercial(historique, boutique, periode);
            if (r === BLOQUEE && onStatut) onStatut("Autorise les fenêtres pour imprimer le rapport.");
          }}
            style={{ flex: "1 1 130px", padding: "10px 8px", fontSize: 12, fontWeight: "bold",
              background: C.green + "22", color: C.green, border: `1px solid ${C.green}55`,
              borderRadius: 8, cursor: "pointer" }}>
            Rapport commercial
          </button>
          {/* LE FINANCIER SUIT LA PERMISSION : il expose les marges. */}
          {voirPrixAchat && (
            <button onClick={() => {
              const r = imprimerRapportFinancier(historique, credits, dettesFournisseurs, boutique, periode);
              if (r === BLOQUEE && onStatut) onStatut("Autorise les fenêtres pour imprimer le rapport.");
            }}
              style={{ flex: "1 1 130px", padding: "10px 8px", fontSize: 12, fontWeight: "bold",
                background: C.surface2, color: C.text, border: `1px solid ${C.border}`,
                borderRadius: 8, cursor: "pointer" }}>
              Rapport financier
            </button>
          )}
        </div>
      </div>

      {/* LE STOCK : sa valeur de vente sort ici, donc la permission
          commande, comme pour la marge. */}
      {voirPrixAchat && (
        <Anneau parts={categories.parts} total={categories.total}
          titre="OÙ EST L'ARGENT DANS LE MAGASIN" />
      )}
    </div>
  );
}
