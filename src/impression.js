// ============================================================
// FENÊTRES D'IMPRESSION — la barre de retour
// ============================================================
//
// POURQUOI CE FICHIER. Le patron, le 11 déc. 2026 : « dans le suivi
// client, quand je tape sur l'état, ça donne un fichier PDF, mais il n'y
// a pas un bouton de retour. »
//
// Ces écrans s'ouvrent dans une NOUVELLE FENÊTRE. Sur un téléphone, cette
// fenêtre n'a pas de barre de navigation : sans bouton dedans, le
// commerçant est enfermé. Il doit fermer l'application pour en sortir —
// et sur une app de caisse, en pleine vente, c'est inacceptable.
//
// La barre existait déjà dans documents.js, dossier.js et rapport.js,
// recopiée trois fois. Elle manquait dans trois autres : l'état de compte
// client, le rapport financier et le reçu de vente. Recopier une
// quatrième fois, c'était garantir un quatrième oubli. Elle vit ici.

// La fenêtre peut ne pas s'ouvrir : navigateur qui bloque les pop-ups,
// mémoire pleine sur un téléphone d'entrée de gamme. Sans ce contrôle,
// l'app plantait sur un écran blanc au lieu d'expliquer.
export const BLOQUEE = "fenetre_bloquee";

export const stylesBarre = `
    .barre{position:sticky;top:0;z-index:10;display:flex;gap:8px;justify-content:space-between;align-items:center;background:#0a8a5e;color:#fff;padding:10px 14px;border-radius:0 0 8px 8px;margin:-30px -30px 18px}
    .barre button{background:#fff;color:#0a8a5e;border:none;border-radius:6px;padding:9px 14px;font-weight:bold;font-size:14px;cursor:pointer}
    .barre span{font-weight:bold;font-size:13px;text-align:center;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    @media print{.noprint{display:none!important}}
`;

// Le titre est déjà échappé par l'appelant : cette fonction ne touche pas
// au contenu, elle ne fait que l'encadrer.
/* Le bouton WhatsApp n'apparaît que si l'appelant sait fabriquer l'image
   du document. Demandé par le patron le 11 déc. 2026 : « dans
   l'impression, on peut mettre un bouton qui nous permet d'envoyer l'image
   du fichier PDF sur WhatsApp. »

   Il appelle window.gollamPartager, posée sur la fenêtre par l'appelant
   APRÈS l'écriture de la page. La fenêtre vient d'un window.open de même
   origine : elle partage le code de l'application, le dessin n'a donc pas
   à être recopié dedans. */
export const barreRetour = (titreEchappe = "", avecPartage = false) => `
    <div class="barre noprint">
      <button onclick="window.close()">← Retour</button>
      <span>${titreEchappe}</span>
      ${avecPartage ? `<button id="btn-wa" onclick="window.gollamPartager && window.gollamPartager()">📤 WhatsApp</button>` : ""}
      <button onclick="window.print()">🖨️ Imprimer</button>
    </div>
`;

/* Ouvre la fenêtre et y écrit la page, barre de retour comprise.
   Renvoie la fenêtre, ou BLOQUEE si le navigateur l'a refusée.

   PAS D'IMPRESSION AUTOMATIQUE. L'état de compte lançait print() tout
   seul après 400 ms : sur téléphone, le commerçant recevait la boîte
   d'impression par-dessus une fenêtre dont il ne pouvait pas sortir.
   C'est lui qui décide, avec le bouton. */
export const ouvrirImpression = ({ titre = "", styles = "", corps = "", taille = "width=800,height=900", partager = null }) => {
  const w = window.open("", "_blank", taille);
  if (!w || !w.document) return BLOQUEE;
  w.document.write(
    `<html><head><title>${titre}</title><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<style>${styles}${stylesBarre}</style></head><body>${barreRetour(titre, !!partager)}${corps}</body></html>`
  );
  w.document.close();

  /* Posée après document.close() : écrite dans la page, la fonction
     serait une chaîne de caractères, sans accès au reste de l'app. */
  if (partager) {
    w.gollamPartager = async () => {
      const bouton = w.document.getElementById("btn-wa");
      if (bouton) { bouton.disabled = true; bouton.textContent = "⏳ Préparation…"; }
      try {
        await partager();
      } finally {
        // Le commerçant doit pouvoir réessayer : un partage annulé, une
        // connexion coupée, et le bouton resterait mort.
        if (bouton) { bouton.disabled = false; bouton.textContent = "📤 WhatsApp"; }
      }
    };
  }

  w.focus();
  return w;
};
