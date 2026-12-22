import { useState, useEffect, useCallback, useMemo } from "react";
import { C, fmt, todayISO, styleCarte } from "../theme";
import { Icone } from "../icones";
import { supabase } from "../supabase";
import { BandeCompteurs } from "./Compteurs";
import {
  TABLE, etatDe, LIBELLE_ETAT, enRetard, resteDe, resumeFactures,
  creerFacture, payerFacture, estIndisponible, estDoublon,
} from "../facturesFournisseurs";

/* LES FACTURES FOURNISSEURS.

   La pièce qui manquait entre le bon de commande et la dette. Elle répond
   à « combien je dois à APSONIC, et sur quelles factures » — question à
   laquelle un total seul ne répond pas.

   EN VUE GLOBALE ON LIT, ON N'ÉCRIT PAS : une facture arrive DANS une
   boutique, et la payer engage l'argent de cette boutique-là. */

const COULEUR_ETAT = {
  get impayee() { return C.red; },
  get partielle() { return C.orange; },
  get payee() { return C.green; },
  get vide() { return C.muted; },
};

export default function FacturesFournisseurs({ boutiqueId, boutiqueIds = null,
  nomsBoutiques = {}, fournisseurs = [], monNom, onStatut }) {
  const [factures, setFactures] = useState([]);
  const [creation, setCreation] = useState(false);
  const [indispo, setIndispo] = useState(false);
  const [filtre, setFiltre] = useState("du");
  const [paiement, setPaiement] = useState({});
  const [enCours, setEnCours] = useState(false);

  const [fNom, setFNom] = useState("");
  const [fId, setFId] = useState("");
  const [numero, setNumero] = useState("");
  const [date, setDate] = useState(todayISO());
  const [echeance, setEcheance] = useState("");
  const [total, setTotal] = useState("");
  const [description, setDescription] = useState("");

  const estGlobal = Array.isArray(boutiqueIds) && boutiqueIds.length > 0;
  const cleIds = estGlobal ? boutiqueIds.join(",") : (boutiqueId ? String(boutiqueId) : "");

  const charger = useCallback(async () => {
    const ids = cleIds ? cleIds.split(",") : [];
    if (ids.length === 0) return;
    const { data, error } = await supabase.from(TABLE).select("*")
      .in("boutique_id", ids).order("date_iso", { ascending: false });
    if (error) {
      if (estIndisponible(error)) { setIndispo(true); return; }
      onStatut?.("Factures illisibles (réseau ?). La liste peut être incomplète.");
      return;
    }
    setIndispo(false);
    setFactures(data || []);
  }, [cleIds]);

  useEffect(() => { charger(); }, [charger]);

  const resume = useMemo(() => resumeFactures(factures), [factures]);

  const visibles = useMemo(() => {
    if (filtre === "retard") return factures.filter(f => enRetard(f));
    if (filtre === "du") return factures.filter(f => etatDe(f) !== "payee");
    return factures;
  }, [factures, filtre]);

  const enregistrer = async () => {
    if (enCours) return;
    setEnCours(true);
    const { error } = await creerFacture({
      boutiqueId, fournisseurId: fId || null, fournisseurNom: fNom,
      numero, dateISO: date, echeance, total, description, parQui: monNom,
    });
    setEnCours(false);
    if (error) {
      if (estIndisponible(error)) { setIndispo(true); onStatut?.("Mise à jour de la base requise (migration 65)."); return; }
      if (estDoublon(error)) { onStatut?.(`La facture ${numero} de ${fNom} est déjà enregistrée.`); return; }
      onStatut?.(error.message || "Enregistrement impossible.");
      return;
    }
    setFNom(""); setFId(""); setNumero(""); setEcheance(""); setTotal(""); setDescription("");
    setCreation(false);
    onStatut?.("Facture enregistrée.");
    charger();
  };

  const payer = async (f) => {
    const montant = paiement[f.id];
    const r = await payerFacture(f, montant);
    if (r.error) { onStatut?.(r.error.message || "Paiement non enregistré."); return; }
    setPaiement(p => ({ ...p, [f.id]: "" }));
    onStatut?.(r.solde
      ? `${f.numero} soldée.`
      : `${fmt(parseInt(montant) || 0)} payé. Reste ${fmt(r.reste)}.`);
    charger();
  };

  return (
    <div style={{ padding: "0 12px 12px" }}>
      {indispo && (
        <div style={{ ...styleCarte(), padding: 12, marginBottom: 10 }}>
          <div style={{ fontSize: 12, color: C.muted, lineHeight: 1.5 }}>
            Mise à jour de la base requise (migration 65) pour enregistrer les
            factures fournisseurs. Les bons de commande et les dettes
            continuent de fonctionner normalement.
          </div>
        </div>
      )}

      <BandeCompteurs
        tuiles={[
          { libelle: "FACTURES", valeur: resume.total, couleur: C.text },
          { libelle: "NON SOLDÉES", valeur: resume.nbImpayees, couleur: resume.nbImpayees > 0 ? C.orange : C.green },
          { libelle: "EN RETARD", valeur: resume.nbRetard, couleur: resume.nbRetard > 0 ? C.red : C.green },
        ]}
        montant={resume.du > 0 ? fmt(resume.du) : null}
        libelleMontant="Ce que je dois en tout" />

      {/* CE QUI EST EN RETARD, dit à part et en premier : c'est la seule
          partie qui demande d'agir aujourd'hui. */}
      {resume.retard > 0 && (
        <div style={{ background: C.red + "14", border: `1px solid ${C.red}55`,
          borderRadius: 10, padding: 12, marginBottom: 10 }}>
          <div style={{ color: C.red, fontWeight: "bold", fontSize: 12 }}>
            <Icone nom="alerte" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />
            {fmt(resume.retard)} en retard sur {resume.nbRetard} facture(s)
          </div>
        </div>
      )}

      {/* PAR FOURNISSEUR : la question qu'on se pose vraiment. */}
      {resume.parFournisseur.length > 0 && (
        <div style={{ ...styleCarte(), padding: 12, marginBottom: 10 }}>
          <div style={{ fontSize: 11, color: C.muted, fontWeight: "bold", marginBottom: 9 }}>
            <Icone nom="fournisseurs" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />
            À QUI JE DOIS
          </div>
          {resume.parFournisseur.map(e => (
            <div key={e.nom} style={{ display: "flex", justifyContent: "space-between",
              fontSize: 12, padding: "5px 0", borderBottom: `1px solid ${C.border}` }}>
              <span>{e.nom} <span style={{ color: C.muted }}>· {e.factures} facture(s)</span></span>
              <strong style={{ color: C.red }}>{fmt(e.du)}</strong>
            </div>
          ))}
        </div>
      )}

      {/* LE FILTRE */}
      <div style={{ display: "flex", gap: 5, marginBottom: 10 }}>
        {[["du", "À payer"], ["retard", "En retard"], ["tous", "Toutes"]].map(([v, l]) => (
          <button key={v} onClick={() => setFiltre(v)}
            style={{ flex: 1, padding: "8px 6px", fontSize: 11, borderRadius: 8, cursor: "pointer",
              border: `1px solid ${filtre === v ? C.green : C.border}`,
              background: filtre === v ? C.green + "22" : "transparent",
              color: filtre === v ? C.green : C.muted,
              fontWeight: filtre === v ? "bold" : "normal" }}>
            {l}
          </button>
        ))}
      </div>

      {visibles.length === 0 && (
        <div style={{ ...styleCarte(), padding: 20, marginBottom: 10, textAlign: "center",
          color: C.muted, fontSize: 12 }}>
          {factures.length === 0
            ? "Aucune facture fournisseur enregistrée."
            : "Rien dans cette vue."}
        </div>
      )}

      {visibles.map(f => {
        const etat = etatDe(f);
        const reste = resteDe(f);
        const retard = enRetard(f);
        return (
          <div key={f.id} style={{ ...styleCarte(), padding: 12, marginBottom: 8,
            borderLeft: `3px solid ${retard ? C.red : COULEUR_ETAT[etat]}` }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: "bold" }}>{f.fournisseur_nom}</div>
                <div style={{ fontSize: 11, color: C.muted, marginTop: 3 }}>
                  N° {f.numero} · {f.date_iso}
                  {f.echeance ? ` · à payer le ${f.echeance}` : ""}
                  {estGlobal && nomsBoutiques[String(f.boutique_id)]
                    ? ` · ${nomsBoutiques[String(f.boutique_id)]}` : ""}
                </div>
                {f.description && (
                  <div style={{ fontSize: 11, color: C.muted, marginTop: 3 }}>{f.description}</div>
                )}
              </div>
              <div style={{ textAlign: "right", flexShrink: 0, paddingLeft: 8 }}>
                <div style={{ fontSize: 13, fontWeight: "bold" }}>{fmt(f.total)}</div>
                <div style={{ fontSize: 11, color: retard ? C.red : COULEUR_ETAT[etat], fontWeight: "bold", marginTop: 2 }}>
                  {retard ? "En retard" : LIBELLE_ETAT[etat]}
                </div>
              </div>
            </div>

            {etat === "partielle" && (
              <div style={{ fontSize: 11, color: C.muted, marginTop: 6 }}>
                Déjà payé {fmt(f.paye)} · reste <strong style={{ color: C.red }}>{fmt(reste)}</strong>
              </div>
            )}

            {/* PAYER — seulement dans une boutique précise. */}
            {!estGlobal && etat !== "payee" && (
              <div style={{ display: "flex", gap: 6, marginTop: 9 }}>
                <input type="number" inputMode="numeric"
                  value={paiement[f.id] || ""}
                  onChange={e => setPaiement(p => ({ ...p, [f.id]: e.target.value }))}
                  aria-label={`Montant payé sur ${f.numero}`}
                  placeholder={`Reste ${fmt(reste)}`}
                  style={{ flex: 1, padding: "8px 10px", background: C.surface2,
                    border: `1px solid ${C.border}`, borderRadius: 6, color: C.text, fontSize: 12 }} />
                <button onClick={() => payer(f)} aria-label={`Enregistrer le paiement de ${f.numero}`}
                  style={{ padding: "8px 13px", background: C.green, color: "#FFFFFF", border: "none",
                    borderRadius: 6, fontWeight: "bold", fontSize: 12, cursor: "pointer" }}>
                  Payer
                </button>
              </div>
            )}
          </div>
        );
      })}

      {/* LA CRÉATION — jamais en vue globale : une facture arrive DANS une
          boutique, et on ne saurait pas laquelle. */}
      {estGlobal ? (
        <div style={{ fontSize: 11, color: C.muted, textAlign: "center", padding: "10px 0", lineHeight: 1.5 }}>
          Toutes les boutiques, en lecture seule. Choisis une boutique précise
          pour enregistrer une facture ou payer un fournisseur.
        </div>
      ) : !creation ? (
        <button onClick={() => setCreation(true)}
          style={{ width: "100%", padding: 11, borderRadius: 9, fontSize: 12, fontWeight: "bold",
            background: C.green + "22", color: C.green, border: `1px solid ${C.green}55`, cursor: "pointer" }}>
          Enregistrer une facture reçue
        </button>
      ) : (
        <div style={{ ...styleCarte(), padding: 12 }}>
          <div style={{ fontSize: 11, color: C.muted, fontWeight: "bold", marginBottom: 10 }}>
            FACTURE REÇUE DU FOURNISSEUR
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {fournisseurs.length > 0 && (
              <select value={fId} aria-label="Fournisseur connu"
                onChange={e => {
                  setFId(e.target.value);
                  const f = fournisseurs.find(x => String(x.id) === e.target.value);
                  if (f) setFNom(f.nom);
                }}
                style={champ}>
                <option value="">— Fournisseur connu —</option>
                {fournisseurs.map(f => <option key={f.id} value={f.id}>{f.nom}</option>)}
              </select>
            )}
            <input value={fNom} onChange={e => { setFNom(e.target.value); setFId(""); }}
              aria-label="Nom du fournisseur" placeholder="Nom du fournisseur" style={champ} />
            <input value={numero} onChange={e => setNumero(e.target.value)}
              aria-label="Numéro de la facture" placeholder="N° de la facture (celui du fournisseur)" style={champ} />
            <div style={{ display: "flex", gap: 6 }}>
              <input type="date" value={date} onChange={e => setDate(e.target.value)}
                aria-label="Date de la facture" style={{ ...champ, flex: 1 }} />
              <input type="date" value={echeance} onChange={e => setEcheance(e.target.value)}
                aria-label="À payer le" title="À payer le" style={{ ...champ, flex: 1 }} />
            </div>
            <input type="number" value={total} onChange={e => setTotal(e.target.value)}
              aria-label="Montant total" placeholder="Montant total" style={champ} />
            <input value={description} onChange={e => setDescription(e.target.value)}
              aria-label="Description" placeholder="Ce qu'elle couvre (facultatif)" style={champ} />
          </div>
          <div style={{ fontSize: 11, color: C.muted, marginTop: 8, lineHeight: 1.45 }}>
            Le numéro est celui écrit sur le papier du fournisseur. Deux fois le
            même numéro du même fournisseur est refusé : c&apos;est ce qui évite
            de payer deux fois.
          </div>
          <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
            <button onClick={enregistrer} disabled={enCours}
              style={{ flex: 1, padding: 10, borderRadius: 8, fontSize: 12, fontWeight: "bold",
                background: C.green, color: "#FFFFFF", border: "none",
                cursor: enCours ? "default" : "pointer", opacity: enCours ? 0.6 : 1 }}>
              {enCours ? "..." : "Enregistrer"}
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
