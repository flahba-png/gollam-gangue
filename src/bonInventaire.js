/* ═══════════════════════════════════════════════════════════════════════
   LE BON D'INVENTAIRE IMPRIMABLE — 22 déc. 2026

   La feuille vierge qu'on imprime, qu'on emporte entre les rayons avec un
   stylo, et qu'on ressaisit au calme.

   ─── LE COMPTAGE À L'AVEUGLE ───────────────────────────────────────────

   La feuille NE PORTE PAS le stock théorique, et c'est la décision la plus
   importante de ce fichier.

   Si elle dit « PATIN CD110 : 50 », celui qui compte voit 50 avant de
   compter. Il ouvre le carton, voit « à peu près cinquante », et écrit 50.
   Il n'a pas compté : il a confirmé.

   C'est ainsi qu'on découvre un vol six mois trop tard — chaque inventaire
   confirmait le précédent. Une feuille qui porte la réponse ne mesure plus
   rien, elle fabrique un accord avec elle-même.

   `avecTheorique` existe quand même, parce qu'il y a des cas réels (vérifier
   une seule catégorie après une livraison douteuse). Mais il est FAUX par
   défaut, et l'écran dit pourquoi avant de le cocher.
   ═══════════════════════════════════════════════════════════════════════ */

import { esc } from "./securite";
import { ouvrirImpression } from "./impression";

export const SANS_CATEGORIE = "Sans catégorie";

/* Les articles, rangés par catégorie et nommés dans l'ordre.

   ON GARDE LES ARTICLES À ZÉRO. Un article en rupture est justement celui
   qu'il faut aller regarder : si on en trouve trois sur l'étagère, c'est
   qu'une sortie a été saisie en trop, et c'est une information qui vaut de
   l'argent. Les retirer de la feuille, c'est décider à l'avance qu'ils ont
   raison d'être à zéro. */
export const grouperParCategorie = (produits = []) => {
  const paquets = new Map();
  produits.forEach(p => {
    const cat = String(p?.categorie || "").trim() || SANS_CATEGORIE;
    if (!paquets.has(cat)) paquets.set(cat, []);
    paquets.get(cat).push(p);
  });
  return [...paquets.entries()]
    .map(([categorie, articles]) => ({
      categorie,
      articles: [...articles].sort((a, b) =>
        String(a?.nom || "").localeCompare(String(b?.nom || ""), "fr")),
    }))
    .sort((a, b) => {
      /* « Sans catégorie » en dernier : c'est le fourre-tout, pas un rayon. */
      if (a.categorie === SANS_CATEGORIE) return 1;
      if (b.categorie === SANS_CATEGORIE) return -1;
      return a.categorie.localeCompare(b.categorie, "fr");
    });
};

const STYLES = `
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; color: #000; margin: 0; padding: 14px; }
  h1 { font-size: 17px; margin: 0 0 2px; }
  .sous { font-size: 11px; color: #444; margin-bottom: 10px; }
  .qui { display: flex; gap: 14px; font-size: 11px; margin-bottom: 12px; }
  .qui div { flex: 1; border-bottom: 1px solid #000; padding-bottom: 14px; }
  .avert { border: 1px solid #000; padding: 7px 9px; font-size: 11px; margin-bottom: 12px; }
  h2 { font-size: 13px; margin: 16px 0 5px; border-bottom: 2px solid #000; padding-bottom: 3px; }
  table { width: 100%; border-collapse: collapse; }
  th { font-size: 10px; text-align: left; border-bottom: 1px solid #000; padding: 4px 5px; }
  td { font-size: 11px; border-bottom: 1px solid #bbb; padding: 0 5px; height: 26px; }
  .nom { width: auto; }
  .ref { width: 80px; color: #555; font-size: 10px; }
  .theo { width: 55px; text-align: right; }
  /* LA CASE OÙ ON ÉCRIT AU STYLO, DEBOUT, PARFOIS MAL.
     Une petite case donne un chiffre illisible au retour — et un chiffre
     illisible, on le retape « comme on croit », ce qui est pire que rien. */
  .compte { width: 78px; background: #f2f2f2; }
  .note { width: 110px; }
  .pied { font-size: 10px; color: #555; margin-top: 7px; }
  @media print {
    body { padding: 0; }
    /* UNE CATÉGORIE PAR PAGE : deux personnes comptent en même temps,
       chacune ses rayons. Avec 2724 articles, c'est ça ou y passer
       la journée entière. */
    .bloc { page-break-after: always; }
    .bloc:last-child { page-break-after: auto; }
    thead { display: table-header-group; }
    tr { page-break-inside: avoid; }
  }
`;

const ligne = (p, avecTheorique) => `
  <tr>
    <td class="nom">${esc(p?.nom)}</td>
    <td class="ref">${esc(p?.reference || "")}</td>
    ${avecTheorique ? `<td class="theo">${parseInt(p?.stock) || 0}</td>` : ""}
    <td class="compte"></td>
    <td class="note"></td>
  </tr>`;

export const corpsBonInventaire = ({ produits = [], boutique = null,
  avecTheorique = false, date = new Date() }) => {
  const groupes = grouperParCategorie(produits);
  const jour = date.toLocaleDateString("fr-FR", {
    weekday: "long", day: "numeric", month: "long", year: "numeric" });

  const blocs = groupes.map(g => `
    <div class="bloc">
      <h2>${esc(g.categorie)} <span style="font-weight:400;font-size:11px">· ${g.articles.length} article(s)</span></h2>
      <table>
        <thead><tr>
          <th>Article</th><th>Réf.</th>
          ${avecTheorique ? "<th style='text-align:right'>Théorique</th>" : ""}
          <th>Compté</th><th>Remarque</th>
        </tr></thead>
        <tbody>${g.articles.map(p => ligne(p, avecTheorique)).join("")}</tbody>
      </table>
      <div class="pied">${esc(g.categorie)} — fin du rayon.</div>
    </div>`).join("");

  return `
    <h1>BON D'INVENTAIRE</h1>
    <div class="sous">
      ${esc(boutique?.nom || "")} · ${esc(jour)} · ${produits.length} article(s)
    </div>
    <div class="qui">
      <div>Compté par :</div>
      <div>Vérifié par :</div>
      <div>Date et heure :</div>
    </div>
    ${avecTheorique ? `
      <div class="avert">
        <b>Attention :</b> le stock théorique est imprimé sur cette feuille.
        Celui qui compte verra le chiffre attendu avant de compter, et aura
        tendance à le recopier. Le résultat vaudra moins qu'un comptage à
        l'aveugle.
      </div>` : `
      <div class="avert">
        Comptage à l'aveugle : le stock attendu n'est pas imprimé, exprès.
        Comptez ce que vous voyez, même si cela vous paraît faux.
        Les écarts se regardent au retour, pas dans le rayon.
      </div>`}
    ${blocs || "<p>Aucun article à compter.</p>"}`;
};

export const imprimerBonInventaire = ({ produits = [], boutique = null,
  avecTheorique = false, date = new Date() }) =>
  ouvrirImpression({
    /* LE TITRE EST DU HTML, PAS DU TEXTE. Il part dans <title> ET dans
       la barre de retour. `ouvrirImpression` nomme d'ailleurs son
       paramètre `titreEchappe` : le contrat était écrit, il n'était
       simplement pas tenu ici. */
    titre: `Bon d'inventaire — ${esc(boutique?.nom || "")}`,
    styles: STYLES,
    corps: corpsBonInventaire({ produits, boutique, avecTheorique, date }),
  });
