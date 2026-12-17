import { useState, useMemo, useRef, useEffect } from "react";
import { C, fmt , styleCarte} from "../theme";
import { useBloquerFond } from "../defilement";
import { Icone } from "../icones";
import { cleClient, normNom } from "../clients";

// Recherche globale : produits, clients (crédits), mouvements/factures (historique).
// Un clic sur un résultat amène vers l'onglet concerné.
const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

export default function RechercheGlobale({ produits, credits, historique, onNaviguer, onClose }) {
  // Tant que ce panneau est ouvert, la page du fond ne défile plus.
  useBloquerFond(true);
  const [q, setQ] = useState("");
  const inputRef = useRef(null);

  useEffect(() => { inputRef.current?.focus(); }, []);

  const resultats = useMemo(() => {
    const s = norm(q.trim());
    if (s.length < 2) return null;

    const produitsR = produits.filter(p =>
      norm(p.nom).includes(s) || norm(p.reference_oem).includes(s) || norm(p.code_barre).includes(s) || norm(p.compatibilite).includes(s)
    ).slice(0, 8);

    /* CLIENTS — LE NUMÉRO FAIT FOI, ICI AUSSI.

       Ce bloc additionnait les crédits par NOM. Chercher « Ahmad » affichait
       donc 10 000 dû alors que la personne, notée aussi « Flaba » sous le
       même numéro, en devait 25 000. C'est le pire endroit pour se tromper :
       la barre de recherche est ce qu'on ouvre quand le client est au
       comptoir et qu'on veut savoir vite ce qu'il doit. Sous-estimer une
       dette là, c'est la laisser passer.

       On regroupe donc par numéro, on additionne TOUT ce que la personne
       doit, et on cherche dans chacune de ses orthographes — sinon regrouper
       la rendrait introuvable sous son ancien nom. */
    const parCle = new Map();
    credits.forEach(c => {
      const cle = cleClient(c.client, c.client_phone);
      if (!parCle.has(cle)) parCle.set(cle, { client: c.client, phone: c.client_phone || "", noms: [], reste: 0, n: 0 });
      const g = parCle.get(cle);
      g.reste += c.reste_a_payer || 0;
      g.n += 1;
      if (!g.phone && c.client_phone) g.phone = c.client_phone;
      const nom = c.client || "";
      if (nom && !g.noms.some(x => normNom(x) === normNom(nom))) g.noms.push(nom);
    });
    const clientsR = [...parCle.values()].filter(g => g.noms.some(n => norm(n).includes(s)));

    const mouvementsR = historique.filter(h =>
      norm(h.texte).includes(s) || norm(h.details_facture?.client).includes(s) || norm(h.details_facture?.article).includes(s)
    ).slice(0, 8);

    return { produitsR, clientsR: clientsR.slice(0, 8), mouvementsR };
  }, [q, produits, credits, historique]);

  const aller = (onglet) => { onNaviguer(onglet); onClose(); };

  const Section = ({ titre, vide, children }) => (
    <div style={{ marginBottom: 14 }}>
      <div style={{ fontSize: 11, color: C.muted, fontWeight: "bold", letterSpacing: 0.5, marginBottom: 6 }}>{titre}</div>
      {vide ? <div style={{ fontSize: 12, color: C.muted, fontStyle: "italic" }}>Aucun résultat</div> : children}
    </div>
  );

  const ligne = (key, principal, secondaire, droite, onClick) => (
    <div key={key} onClick={onClick}
      style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 10px", borderRadius: 8, cursor: "pointer", background: C.surface2, border: `1px solid ${C.border}`, marginBottom: 6 }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ color: C.text, fontSize: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{principal}</div>
        {secondaire && <div style={{ color: C.muted, fontSize: 11 }}>{secondaire}</div>}
      </div>
      {droite && <span style={{ flexShrink: 0, marginLeft: 8, fontSize: 12, fontWeight: "bold" }}>{droite}</span>}
    </div>
  );

  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 200, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "calc(16px + var(--marge-haut)) 16px 16px" }}>
      <div onClick={e => e.stopPropagation()} style={{ ...styleCarte(), padding: 16, width: "100%", maxWidth: 480, marginTop: 24, maxHeight: "85vh", display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 14 }}>
          <input ref={inputRef} value={q} onChange={e => setQ(e.target.value)}
            placeholder="🔍 Produit, client, facture..."
            style={{ flex: 1, padding: "11px 14px", background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 10, color: C.text, fontSize: 14, outline: "none" }} />
          <button onClick={onClose} aria-label="Fermer" style={{ width: 40, height: 40, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 10, color: C.text, fontSize: 18, cursor: "pointer" }}><Icone nom="fermer" taille={16} /></button>
        </div>

        <div style={{ overflowY: "auto" }}>
          {!resultats ? (
            <div style={{ color: C.muted, fontSize: 13, textAlign: "center", padding: "24px 0", fontStyle: "italic" }}>
              Tape au moins 2 lettres pour chercher.
            </div>
          ) : (
            <>
              <Section titre={`📦 PRODUITS (${resultats.produitsR.length})`} vide={resultats.produitsR.length === 0}>
                {resultats.produitsR.map(p => ligne(
                  "p" + p.id, p.nom,
                  p.reference_oem ? `réf. ${p.reference_oem}` : null,
                  <span style={{ color: (p.stock || 0) <= 2 ? C.red : C.green }}>{p.stock || 0} u · {fmt(p.prix_vente)}</span>,
                  () => aller("stock")
                ))}
              </Section>

              <Section titre={`👥 CLIENTS (${resultats.clientsR.length})`} vide={resultats.clientsR.length === 0}>
                {resultats.clientsR.map((c, i) => ligne(
                  "c" + i, c.client,
                  // Les autres orthographes se disent, sinon la ligne semble
                  // ne pas répondre au nom qu'on vient de taper.
                  `${c.n} crédit(s)${c.noms.length > 1 ? " · aussi : " + c.noms.filter(n => normNom(n) !== normNom(c.client)).join(", ") : ""}${c.phone ? " · " + c.phone : ""}`,
                  c.reste > 0 ? <span style={{ color: C.red }}>{fmt(c.reste)} dû</span> : <span style={{ color: C.green }}>à jour</span>,
                  () => aller("credits")
                ))}
              </Section>

              <Section titre={`🧾 MOUVEMENTS (${resultats.mouvementsR.length})`} vide={resultats.mouvementsR.length === 0}>
                {resultats.mouvementsR.map(h => ligne(
                  "h" + h.id, h.texte,
                  `${h.heure || ""} · ${h.date_iso || ""}`,
                  h.montant ? <span style={{ color: h.type === "depense" || h.type === "retour" ? C.red : C.green }}>{fmt(h.montant)}</span> : null,
                  () => aller("historique")
                ))}
              </Section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
