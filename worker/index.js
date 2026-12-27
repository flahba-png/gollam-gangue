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

const servirTuile = async (request, env) => {
  if (!env.TUILES) {
    /* Le seau n'est pas attaché. On le DIT, au lieu de laisser une
       carte blanche et muette. */
    return new Response("Le stockage des cartes n'est pas configuré.", { status: 503 });
  }

  const nom = decodeURIComponent(new URL(request.url).pathname.slice(PREFIXE.length));
  if (!NOM_VALIDE.test(nom)) return new Response("Introuvable.", { status: 404 });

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
    /* TOUT LE RESTE N'EST PAS NOTRE AFFAIRE. L'application reste un
       site statique : on la laisse passer exactement comme avant. */
    return env.ASSETS.fetch(request);
  },
};
