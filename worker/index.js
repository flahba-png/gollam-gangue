/* ─────────────────────────────────────────────────────────────────
   LE WORKER QUI SERT LES FONDS DE CARTE

   Gollam était un site entièrement statique. Il ne l'est plus tout à
   fait : il sert aussi les trois fichiers de tuiles, depuis le
   stockage R2 de Cloudflare.

   POURQUOI PAS L'ADRESSE PUBLIQUE DE R2 ? Cloudflare en propose une,
   en `r2.dev`, et une seule commande suffirait. Mais sa propre
   documentation dit qu'elle est « limitée en débit » et « destinée à
   du trafic non productif ». Gollam a 21 clients : ce n'est pas du
   développement.

   L'autre chemin officiel est un nom de domaine à soi. Il faut en
   acheter un, et `workers.dev` ne nous appartient pas.

   En servant les tuiles depuis le Worker lui-même, les fichiers
   sortent à la MÊME adresse que l'application. Trois conséquences,
   toutes bonnes :
     · aucune limite de débit ;
     · rien à acheter ;
     · et surtout AUCUNE autorisation de lecture à configurer — un
       navigateur n'a rien à autoriser pour que le site lise ses
       propres fichiers.
   ───────────────────────────────────────────────────────────────── */

const PREFIXE = "/tuiles/";

/* UN AN, ET « IMMUABLE ». Ces fichiers ne changent jamais : quand on
   refait un découpage, on change son nom. Le navigateur peut donc les
   garder sans jamais revenir demander s'ils ont bougé. Sans cette
   ligne, chaque ouverture de la carte redemanderait les mêmes morceaux
   à Cloudflare, et le téléphone d'un commerçant paierait le trajet. */
const CACHE = "public, max-age=31536000, immutable";

/* Une adresse de tuiles ne contient qu'un nom de fichier. Tout ce qui
   ressemble à une remontée de dossier est refusé : le seau ne contient
   que ces fichiers-là, et il n'y a aucune raison d'y naviguer. */
const NOM_VALIDE = /^[a-zA-Z0-9._-]+\.pmtiles$/;

/* ─────────────────────────────────────────────────────────────────
   DEUXIÈME CHEMIN : LES FICHIERS VIENNENT D'UNE RELEASE GITHUB
   27 décembre 2026.

   R2 demande d'être activé dans le tableau de bord, et l'écran
   d'activation peut réclamer une carte bancaire. Le patron n'en met
   pas dans l'application. On garde donc R2 — il reste le meilleur
   chemin le jour où il sera activé — et on en AJOUTE un second, qui
   ne demande rien : les fichiers posés dans une release du dépôt
   public, et ce Worker qui va y chercher les morceaux.

   POURQUOI LE WORKER DOIT RELAYER, et pas le navigateur aller
   directement chez GitHub : les fichiers de release répondent bien
   aux demandes par morceaux (`206 Partial Content`, vérifié), mais
   n'envoient AUCUN en-tête d'autorisation entre sites. Un navigateur
   refuserait donc de lire le fichier depuis gollam-gangue. En passant
   par le Worker, la carte ne parle qu'à sa propre adresse, et la
   question ne se pose plus.

   Deux avantages en prime : la limite est de 2 Go par fichier au lieu
   des 300 Mio de wrangler, et Cloudflare garde les morceaux en cache
   devant GitHub.
   ───────────────────────────────────────────────────────────────── */
const relayerDepuisRelease = async (request, nom, base) => {
  const amont = `${base.replace(/\/+$/, "")}/${nom}`;

  /* On ne transmet QUE ce qui concerne le morceau demandé. Surtout
     pas les cookies ni l'en-tête d'autorisation du visiteur : ils
     n'ont rien à faire chez GitHub. */
  const enTetes = new Headers();
  for (const champ of ["range", "if-range", "if-none-match", "if-modified-since"]) {
    const v = request.headers.get(champ);
    if (v) enTetes.set(champ, v);
  }

  const reponse = await fetch(amont, {
    method: request.method === "HEAD" ? "HEAD" : "GET",
    headers: enTetes,
    /* GitHub renvoie une redirection vers son stockage : on la suit. */
    redirect: "follow",
  });

  if (reponse.status === 404) return new Response("Introuvable.", { status: 404 });
  if (reponse.status >= 500) {
    return new Response("Les fonds de carte sont momentanément injoignables.", { status: 503 });
  }

  /* On recopie ce qui décrit le morceau, et on impose NOTRE politique
     de cache : ces fichiers ne changent jamais de contenu, seulement
     de nom. */
  const h = new Headers();
  for (const champ of ["content-type", "content-length", "content-range", "etag", "last-modified"]) {
    const v = reponse.headers.get(champ);
    if (v) h.set(champ, v);
  }
  h.set("accept-ranges", "bytes");
  h.set("cache-control", CACHE);
  if (!h.has("content-type")) h.set("content-type", "application/octet-stream");

  const sansCorps = request.method === "HEAD" || reponse.status === 304;
  return new Response(sansCorps ? null : reponse.body, { status: reponse.status, headers: h });
};

const servirTuile = async (request, env) => {
  const nom = decodeURIComponent(new URL(request.url).pathname.slice(PREFIXE.length));
  /* Le contrôle du nom vient AVANT tout accès : il garde les deux
     chemins, pas seulement celui de R2. */
  if (!NOM_VALIDE.test(nom)) return new Response("Introuvable.", { status: 404 });

  if (!env.TUILES) {
    /* Pas de seau : on essaie la release. */
    if (env.TUILES_RELEASE) return relayerDepuisRelease(request, nom, env.TUILES_RELEASE);
    /* Ni l'un ni l'autre. On le DIT, au lieu de laisser une carte
       blanche et muette. */
    return new Response("Le stockage des cartes n'est pas configuré.", { status: 503 });
  }

  if (request.method === "HEAD") {
    const tete = await env.TUILES.head(nom);
    if (!tete) return new Response(null, { status: 404 });
    const h = new Headers();
    tete.writeHttpMetadata(h);
    h.set("etag", tete.httpEtag);
    h.set("accept-ranges", "bytes");
    h.set("content-length", String(tete.size));
    h.set("cache-control", CACHE);
    return new Response(null, { status: 200, headers: h });
  }

  if (request.method !== "GET") {
    return new Response("Méthode non autorisée.", { status: 405, headers: { allow: "GET, HEAD" } });
  }

  /* ─── LE CŒUR : NE PAS ENVOYER 343 Mo ───

     Une carte ne lit jamais un fichier de tuiles en entier. Elle en
     demande des MORCEAUX, quelques kilo-octets à la fois, par
     l'en-tête `Range`. Sans cette mécanique, ouvrir la carte
     téléchargerait le fichier complet — impensable sur un forfait
     téléphone, et de toute façon trop lent.

     R2 sait lire l'en-tête lui-même : on lui passe les en-têtes de la
     demande et il s'occupe du reste. */
  const siPlage = request.headers.get("if-range");
  const enTetes = siPlage ? new Headers() : request.headers;

  let objet;
  try {
    objet = await env.TUILES.get(nom, { range: enTetes, onlyIf: request.headers });
  } catch (e) {
    /* Une plage impossible (au-delà de la fin du fichier) lève une
       erreur dont le message finit par (10039). La réponse juste est
       416, avec la taille réelle — c'est elle qui permet au client de
       se corriger tout seul. */
    if (String(e?.message || "").includes("10039")) {
      const tete = await env.TUILES.head(nom);
      return new Response("Plage hors du fichier.", {
        status: 416,
        headers: { "content-range": `bytes */${tete ? tete.size : 0}` },
      });
    }
    throw e;
  }

  if (!objet) return new Response("Introuvable.", { status: 404 });

  const h = new Headers();
  objet.writeHttpMetadata(h);
  h.set("etag", objet.httpEtag);
  h.set("accept-ranges", "bytes");
  h.set("cache-control", CACHE);

  /* `body` absent veut dire que le fichier n'a pas changé depuis la
     dernière fois : rien à renvoyer, et c'est le cas le moins cher. */
  if (!("body" in objet) || objet.body === null) {
    return new Response(null, { status: 304, headers: h });
  }

  /* `objet.range` décrit ce qui part VRAIMENT — et il peut décrire le
     fichier entier même quand on a demandé un morceau. On ne répond
     donc 206 que si l'on a réellement découpé. */
  const plage = objet.range;
  const partiel = plage && typeof plage.offset === "number"
    && typeof plage.length === "number" && plage.length < objet.size;

  if (partiel) {
    const fin = plage.offset + plage.length - 1;
    h.set("content-range", `bytes ${plage.offset}-${fin}/${objet.size}`);
    h.set("content-length", String(plage.length));
    return new Response(objet.body, { status: 206, headers: h });
  }

  h.set("content-length", String(objet.size));
  return new Response(objet.body, { status: 200, headers: h });
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith(PREFIXE)) return servirTuile(request, env);

    /* UN FICHIER ABSENT DOIT LE DIRE — 28 décembre 2026.

       ATTENTION, CE BRANCHEMENT EST INERTE EN PRODUCTION, et c'est
       voulu. `run_worker_first` ne nomme que /tuiles/* : le routeur de
       fichiers de Cloudflare répond pour tout le reste AVANT que ce
       code ne soit appelé, repli page-unique compris. Vérifié sur le
       site déployé — /assets/nexistepas renvoie toujours 200 + html.

       Le rendre vivant demanderait d'ajouter /assets/* à cette liste,
       donc de faire passer chaque fichier JS et CSS par le Worker, pour
       les 21 boutiques. Ce 404 n'a qu'une valeur de diagnostic : il ne
       vaut pas ce prix. On le garde écrit pour le jour où un /assets/*
       y entrerait, et pour que la raison soit lisible ici.


       Le repli page-unique sert index.html pour toute adresse inconnue.
       C'est juste pour les routes de l'application (/credits, /stock),
       et faux pour /assets/ : rien n'y est une page. MapLibre y
       demandait son ouvrier, recevait 200 + text/html, tentait
       d'exécuter la page d'accueil comme un module, et la carte mourait
       sur « Worker failed to load » — aucun 404 nulle part pour mettre
       sur la piste.

       On ne change pas le repli : on refuse seulement qu'il réponde à
       la place d'un fichier statique. */
    const reponseAsset = await env.ASSETS.fetch(request);
    if (url.pathname.startsWith("/assets/")) {
      const type = reponseAsset.headers.get("content-type") || "";
      if (type.includes("text/html")) {
        return new Response("Introuvable.", {
          status: 404,
          headers: { "content-type": "text/plain; charset=utf-8" },
        });
      }
    }
    return reponseAsset;
  },
};
