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
/* LES BOUTONS NE PEUVENT PAS PORTER LEUR PROPRE CODE — 28 déc. 2026.

   Ils le portaient : onclick="window.print()". Depuis que l'en-tête de
   sécurité du 11 décembre pose `script-src 'self'` SANS
   'unsafe-inline', un gestionnaire écrit dans l'attribut est du script
   en ligne, et le navigateur le bloque. Or window.open("", "_blank")
   ouvre une page about:blank, qui HÉRITE de la politique de celle qui
   l'ouvre : la fenêtre s'ouvrait, le reçu s'affichait, et « Retour »,
   « WhatsApp » et « Imprimer » ne faisaient rien. Douze boutons dans
   cinq fichiers, dix-sept jours, les 21 boutiques.

   Invisible en développement : le serveur de Vite ne pose pas cet
   en-tête. Et on ne rouvre pas 'unsafe-inline' pour trois boutons —
   ce serait défaire la seule protection qui arrête un script étranger.

   On attache donc les gestionnaires DEPUIS l'application, qui est du
   script autorisé, une fois la page écrite. `gollamPartager` marchait
   déjà ainsi : c'était le seul à moitié correct, et il aurait dû
   servir de modèle au lieu d'être l'exception. */
export const ID_RETOUR = "btn-retour";
export const ID_IMPRIMER = "btn-imprimer";
export const ID_WA = "btn-wa";

export const brancherBarre = (w, { partager = null } = {}) => {
  /* `getElementById` manque dans certaines fenetres : un environnement
     durci, un document a moitie ecrit. Sans ce controle, brancher les
     boutons ferait planter TOUTE l'ouverture — on perdrait le recu
     entier pour une barre d'outils. */
  if (!w || !w.document || typeof w.document.getElementById !== "function") return false;
  const par = (id) => w.document.getElementById(id);

  const retour = par(ID_RETOUR);
  if (retour) retour.addEventListener("click", () => w.close());

  const imprimer = par(ID_IMPRIMER);
  if (imprimer) imprimer.addEventListener("click", () => w.print());

  const wa = par(ID_WA);
  if (wa && partager) {
    wa.addEventListener("click", async () => {
      wa.disabled = true;
      const avant = wa.textContent;
      wa.textContent = "⏳ Préparation…";
      try {
        await partager();
      } finally {
        /* Le commerçant doit pouvoir réessayer : un partage annulé, une
           connexion coupée, et le bouton resterait mort. */
        wa.disabled = false;
        wa.textContent = avant;
      }
    });
  }
  return true;
};

export const barreRetour = (titreEchappe = "", avecPartage = false, libelleImpression = "🖨️ Imprimer") => `
    <div class="barre noprint">
      <button id="${ID_RETOUR}" type="button">← Retour</button>
      <span>${titreEchappe}</span>
      ${avecPartage ? `<button id="${ID_WA}" type="button">📤 WhatsApp</button>` : ""}
      <button id="${ID_IMPRIMER}" type="button">${libelleImpression}</button>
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

  /* Après document.close() : les boutons n'existent qu'une fois la page
     écrite. `w.gollamPartager` est conservé pour qui l'appellerait
     encore, mais plus aucun bouton n'en dépend. */
  brancherBarre(w, { partager });

  w.focus();
  return w;
};
