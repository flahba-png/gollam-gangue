// ============================================================
// VERROU PAR CODE — déverrouillage rapide de l'app
// ============================================================
// But : rouvrir Gollam avec 6 chiffres au lieu de retaper email + mot de passe,
// SANS affaiblir la sécurité quand quelqu'un prend le téléphone d'un autre.
//
// Le principe, et c'est tout l'intérêt :
// on ne « cache » pas la session derrière un écran — on la CHIFFRE avec le code.
// Un mauvais code ne déchiffre rien. Ce n'est pas un `if` qu'on contourne en
// ouvrant les outils du navigateur, c'est de la cryptographie.
//
// Conséquence importante : quand le verrou est posé, la session Supabase en
// clair est EFFACÉE du téléphone. Il ne reste que le paquet chiffré. Sans le
// code, le contenu du téléphone ne sert à rien.

// PLUSIEURS PERSONNES SUR UN SEUL APPAREIL
// ------------------------------------------
// L'appareil du comptoir est partagé. On garde donc NON PAS un paquet chiffré,
// mais une LISTE : un paquet par personne, chacun chiffré avec son propre code.
//
// Conséquence, et c'est tout l'intérêt : le code d'un vendeur ne déchiffre que
// la session de ce vendeur. Même avec l'appareil en main, il ne peut pas ouvrir
// celle du patron — il n'y a pas de privilège à contourner, la clé n'ouvre
// simplement pas l'autre serrure.
//
// Et comme chaque personne travaille dans SA session, le journal attribue
// enfin les ventes à qui les a faites. Trois vendeurs sur un compte unique
// rendaient le journal et la surveillance inutiles : tout était signé
// « le patron ».

const CLE = "gollam_verrou";

// Email de la personne dont la session est ouverte sur cet appareil.
let emailActif = null;

// Dérivation volontairement lente : rend l'essai en masse des codes pénible.
// 250 000 tours ≈ quelques centaines de ms sur un téléphone d'entrée de gamme —
// imperceptible pour une personne, très coûteux pour qui essaie 10 000 codes.
const TOURS = 250000;
export const LONGUEUR_CODE = 6;
export const ESSAIS_AVANT_BLOCAGE = 5;
export const ESSAIS_AVANT_EFFACEMENT = 10;

const enc = new TextEncoder();
const dec = new TextDecoder();

const versB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const deB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

const sousCrypto = () => globalThis.crypto?.subtle;

// Le verrou n'est proposé que si le navigateur sait chiffrer. Sur un navigateur
// trop ancien, on ne propose rien plutôt que d'offrir une fausse protection.
export const verrouPossible = () => !!sousCrypto() && !!globalThis.crypto?.getRandomValues;

const deriverCle = async (code, sel) =>
  sousCrypto().deriveKey(
    { name: "PBKDF2", salt: sel, iterations: TOURS, hash: "SHA-256" },
    await sousCrypto().importKey("raw", enc.encode(code), "PBKDF2", false, ["deriveKey"]),
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );

const normEmail = (e) => String(e || "").trim().toLowerCase();

// Lit le coffre, et migre au passage l'ancien format à un seul compte.
// Personne ne doit reposer son code parce qu'on a changé de structure.
const lireCoffre = () => {
  let brut = null;
  try { brut = JSON.parse(localStorage.getItem(CLE)); } catch { return { v: 2, comptes: [] }; }
  if (!brut) return { v: 2, comptes: [] };
  if (Array.isArray(brut.comptes)) return { v: 2, comptes: brut.comptes };
  // Format v1 : un seul paquet, posé à la racine.
  if (brut.paquet) return { v: 2, comptes: [brut] };
  return { v: 2, comptes: [] };
};

const ecrireCoffre = (coffre) => {
  try {
    if (!coffre.comptes.length) localStorage.removeItem(CLE);
    else localStorage.setItem(CLE, JSON.stringify({ v: 2, comptes: coffre.comptes }));
  } catch { /* mode privé */ }
};

// Qui est sur cet appareil. Le nom et l'email sont en clair — il faut bien
// afficher la liste avant que quiconque ait tapé son code. Ce ne sont pas des
// secrets ; le secret, c'est le jeton, et lui est chiffré.
export const listeComptes = () =>
  lireCoffre().comptes.map(c => ({
    nom: c.nom || "",
    email: c.email || "",
    poseLe: c.poseLe || 0,
    essais: c.essais || 0,
  }));

const trouver = (comptes, email) => {
  if (email) return comptes.find(c => normEmail(c.email) === normEmail(email)) || null;
  // Sans précision : seulement s'il n'y a aucune ambiguïté.
  return comptes.length === 1 ? comptes[0] : null;
};

// `email` facultatif : sans lui, renvoie le compte s'il n'y en a qu'un.
export const lireVerrou = (email) => trouver(lireCoffre().comptes, email);

export const verrouPose = () => lireCoffre().comptes.length > 0;

/* Enlève tout l'appareil. Utilisé par la déconnexion complète.

   ON OUBLIE AUSSI QUI TRAVAILLAIT. Le coffre partait, mais emailActif
   restait en mémoire sur le dernier compte : après une déconnexion
   complète, l'application continuait de désigner la personne précédente
   comme active jusqu'au prochain rechargement. Sur un appareil que
   plusieurs vendeurs se passent — ce pour quoi tout ce fichier existe —
   c'est exactement ce qui ne doit pas rester. */
export const retirerVerrou = () => {
  try { localStorage.removeItem(CLE); } catch { /* mode privé */ }
  emailActif = null;
};

// Enlève une seule personne, et laisse les autres travailler.
export const retirerCompte = (email) => {
  const coffre = lireCoffre();
  coffre.comptes = coffre.comptes.filter(c => normEmail(c.email) !== normEmail(email));
  ecrireCoffre(coffre);
  return coffre.comptes.length;
};

// Valide la forme du code avant tout calcul coûteux.
export const codeValide = (code) =>
  typeof code === "string" && new RegExp(`^\\d{${LONGUEUR_CODE}}$`).test(code);

// ------------------------------------------------------------
// POSER LE VERROU
// ------------------------------------------------------------
// Chiffre le jeton de rafraîchissement avec le code choisi.
// `nom` et `email` sont gardés en clair : il faut bien afficher à qui appartient
// l'appareil sur l'écran de déverrouillage. Ce ne sont pas des secrets.
export const poserVerrou = async ({ code, refreshToken, nom, email }) => {
  if (!verrouPossible()) return { ok: false, err: "Ce navigateur ne sait pas chiffrer le code." };
  if (!codeValide(code)) return { ok: false, err: `Le code doit faire ${LONGUEUR_CODE} chiffres.` };
  if (!refreshToken) return { ok: false, err: "Session introuvable, reconnecte-toi." };

  const sel = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cle = await deriverCle(code, sel);
  const chiffre = await sousCrypto().encrypt({ name: "AES-GCM", iv }, cle, enc.encode(refreshToken));

  const entree = {
    nom: nom || "",
    email: email || "",
    sel: versB64(sel),
    iv: versB64(iv),
    paquet: versB64(chiffre),
    essais: 0,
    poseLe: Date.now(),
  };

  const coffre = lireCoffre();
  // Même email : on remplace. C'est ce qui se passe quand quelqu'un change son
  // code, et à chaque rotation du jeton par Supabase.
  const i = coffre.comptes.findIndex(c => normEmail(c.email) === normEmail(email));
  if (i >= 0) coffre.comptes[i] = entree; else coffre.comptes.push(entree);
  ecrireCoffre(coffre);
  emailActif = normEmail(email);
  return { ok: true, comptes: coffre.comptes.length };
};

// ------------------------------------------------------------
// OUVRIR LE VERROU
// ------------------------------------------------------------
// Renvoie le jeton de rafraîchissement si le code est bon.
// Un mauvais code fait échouer le déchiffrement (AES-GCM vérifie l'intégrité) :
// on ne compare jamais le code à une valeur stockée, il n'y a rien à comparer.
// `email` facultatif : sans lui, s'il n'y a qu'une personne sur l'appareil.
// Les essais ratés sont comptés PAR PERSONNE : un vendeur qui se trompe dix
// fois efface sa propre session, pas celle des autres.
export const ouvrirVerrou = async (code, email) => {
  const coffre = lireCoffre();
  const v = trouver(coffre.comptes, email);
  if (!v) return { ok: false, err: "Aucun code enregistré sur cet appareil." };
  const maj = (entree) => {
    const i = coffre.comptes.indexOf(v);
    if (entree === null) coffre.comptes.splice(i, 1); else coffre.comptes[i] = entree;
    ecrireCoffre(coffre);
  };

  if ((v.essais || 0) >= ESSAIS_AVANT_EFFACEMENT) {
    maj(null);
    return { ok: false, efface: true, err: "Trop d'essais. Reconnecte-toi avec ton email et ton mot de passe." };
  }
  if (!codeValide(code)) return { ok: false, err: `Le code doit faire ${LONGUEUR_CODE} chiffres.` };

  try {
    const cle = await deriverCle(code, deB64(v.sel));
    const clair = await sousCrypto().decrypt(
      { name: "AES-GCM", iv: deB64(v.iv) }, cle, deB64(v.paquet)
    );
    maj({ ...v, essais: 0 }); // code bon : on remet le compteur à zéro
    emailActif = normEmail(v.email);
    return { ok: true, refreshToken: dec.decode(clair), nom: v.nom, email: v.email };
  } catch {
    const essais = (v.essais || 0) + 1;
    if (essais >= ESSAIS_AVANT_EFFACEMENT) {
      // L'appareil est probablement entre de mauvaises mains : on efface le
      // paquet de cette personne. Elle, se reconnecte normalement.
      maj(null);
      return { ok: false, efface: true, essais, err: "Trop d'essais. Ton code a été effacé de cet appareil." };
    }
    maj({ ...v, essais });
    const reste = ESSAIS_AVANT_EFFACEMENT - essais;
    return {
      ok: false,
      essais,
      bloque: essais >= ESSAIS_AVANT_BLOCAGE,
      err: `Code incorrect. ${reste} essai${reste > 1 ? "s" : ""} avant effacement.`,
    };
  }
};

// Après chaque ouverture, Supabase fournit un NOUVEAU jeton de rafraîchissement
// (l'ancien ne vaut plus rien). Sans ce rechiffrement, le deuxième
// déverrouillage échouerait.
export const rafraichirVerrou = async (code, nouveauRefreshToken, email) => {
  const v = lireVerrou(email || emailActif || undefined);
  if (!v || !nouveauRefreshToken) return { ok: false };
  return poserVerrou({ code, refreshToken: nouveauRefreshToken, nom: v.nom, email: v.email });
};

// ------------------------------------------------------------
// STOCKAGE DE LA SESSION QUAND UN VERROU EST POSÉ
// ------------------------------------------------------------
// Tant qu'aucun code n'existe, Supabase écrit la session dans localStorage :
// pratique, et c'est le comportement normal.
//
// Dès qu'un code existe, on bascule sur un stockage EN MÉMOIRE. La session ne
// touche plus le disque du téléphone. Sans ça, le code ne protégerait rien :
// il suffirait de lire localStorage pour récupérer la session en clair et
// contourner complètement l'écran de déverrouillage.
//
// Conséquence voulue : à chaque réouverture de l'app, la mémoire est vide,
// donc le code est demandé. C'est précisément ce qu'on cherche.
const memoire = new Map();
export const stockageMemoire = {
  getItem: (k) => (memoire.has(k) ? memoire.get(k) : null),
  setItem: (k, v) => { memoire.set(k, v); },
  removeItem: (k) => { memoire.delete(k); },
};

// Le code reste en mémoire le temps de la session ouverte, et seulement là :
// il sert à rechiffrer le jeton chaque fois que Supabase le fait tourner.
let codeEnMemoire = null;
// Qui travaille en ce moment. Sert à rechiffrer le bon paquet quand Supabase
// fait tourner le jeton : sur un appareil partagé, se tromper de personne
// écraserait la session de quelqu'un d'autre.
export const compteActif = () => emailActif;
export const oublierCompteActif = () => { emailActif = null; };
export const memoriserCode = (code) => { codeEnMemoire = code; };
export const oublierCode = () => { codeEnMemoire = null; };
export const codeMemorise = () => codeEnMemoire;

// Durée d'inactivité (app en arrière-plan) au bout de laquelle on reverrouille.
export const DELAI_REVERROUILLAGE_MS = 5 * 60 * 1000;
