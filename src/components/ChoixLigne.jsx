import { C } from "../theme";

/* ════════════════════════════════════════════════════════════
   « LEQUEL, AU JUSTE ? » — 30 décembre 2026

   Le sélecteur d'articles regroupe par NOM : deux articles de même nom
   sous des marques différentes y apparaissent comme une seule entrée,
   dont l'`id` est celui de la PREMIÈRE ligne rencontrée.

   Pour chercher, c'est bien — on tape « huile », on voit « huile ».
   Pour AGIR sur une ligne précise, non. Un transfert retire du stock à
   une ligne ; une vente corrigée en décompte une. Prendre la première
   ferait sortir l'huile Total quand le patron voulait l'Elf.

   « N'oublie pas, y'a des articles qui peuvent porter le même nom mais
   de marque différente. » Il l'avait dit, et c'est pour ça que l'écran
   de réception des transferts refuse déjà un nom ambigu.

   POURQUOI UN COMPOSANT ET NON DEUX COPIES. Le patron, le 30 décembre :
   « je veux que toute l'application soit au même niveau ». Deux écrans
   qui posent la même question de deux façons, c'est précisément ce
   qu'il ne veut plus — et deux copies finiraient par ne plus poser la
   même question du tout. Celle-ci vit à un seul endroit.

   LA RÈGLE QUE CE COMPOSANT IMPOSE À SES APPELANTS : tant que la
   question est posée, RIEN n'est choisi. L'écran appelant doit vider sa
   sélection avant d'afficher ce panneau, sinon le patron peut valider
   sans voir la question — et c'est la première ligne qui part.
   ════════════════════════════════════════════════════════════ */
export default function ChoixLigne({ lignes = [], onChoisir, question }) {
  if (!lignes || lignes.length < 2) return null;
  return (
    <div style={{ background: C.surface2, border: `1px solid ${C.yellow}55`,
      borderRadius: 8, padding: 10 }}>
      <div style={{ color: C.yellow, fontSize: 11, fontWeight: "bold", marginBottom: 6 }}>
        {question || "PLUSIEURS ARTICLES PORTENT CE NOM — lequel ?"}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {lignes.map((p) => (
          <button key={p.id} onClick={() => onChoisir && onChoisir(p)}
            /* Nommé pour qui ne voit pas l'écran : « Total, stock 4 » ne
               dit rien hors contexte, et c'est un choix qui engage du
               stock. */
            aria-label={`Choisir ${(p.marque || "").trim() || "sans marque"}, stock ${p.stock || 0}`}
            style={{ textAlign: "left", padding: "8px 10px", background: C.surface,
              color: C.text, border: `1px solid ${C.border}`, borderRadius: 6,
              cursor: "pointer", fontSize: 12 }}>
            <b>{(p.marque || "").trim() || "Sans marque"}</b>
            <span style={{ color: C.muted }}> — stock {p.stock || 0}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
