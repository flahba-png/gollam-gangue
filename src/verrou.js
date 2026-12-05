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

const CLE = "gollam_verrou";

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

export const lireVerrou = () => {
  try { return JSON.parse(localStorage.getItem(CLE)) || null; }
  catch { return null; }
};

const ecrireVerrou = (v) => localStorage.setItem(CLE, JSON.stringify(v));

export const verrouPose = () => !!lireVerrou();

export const retirerVerrou = () => {
  try { localStorage.removeItem(CLE); } catch { /* mode privé */ }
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

  ecrireVerrou({
    v: 1,
    nom: nom || "",
    email: email || "",
    sel: versB64(sel),
    iv: versB64(iv),
    paquet: versB64(chiffre),
    essais: 0,
    poseLe: Date.now(),
  });
  return { ok: true };
};

// ------------------------------------------------------------
// OUVRIR LE VERROU
// ------------------------------------------------------------
// Renvoie le jeton de rafraîchissement si le code est bon.
// Un mauvais code fait échouer le déchiffrement (AES-GCM vérifie l'intégrité) :
// on ne compare jamais le code à une valeur stockée, il n'y a rien à comparer.
export const ouvrirVerrou = async (code) => {
  const v = lireVerrou();
  if (!v) return { ok: false, err: "Aucun code enregistré sur cet appareil." };
  if (v.essais >= ESSAIS_AVANT_EFFACEMENT) {
    retirerVerrou();
    return { ok: false, efface: true, err: "Trop d'essais. Reconnecte-toi avec ton email et ton mot de passe." };
  }
  if (!codeValide(code)) return { ok: false, err: `Le code doit faire ${LONGUEUR_CODE} chiffres.` };

  try {
    const cle = await deriverCle(code, deB64(v.sel));
    const clair = await sousCrypto().decrypt(
      { name: "AES-GCM", iv: deB64(v.iv) }, cle, deB64(v.paquet)
    );
    ecrireVerrou({ ...v, essais: 0 }); // code bon : on remet le compteur à zéro
    return { ok: true, refreshToken: dec.decode(clair) };
  } catch {
    const essais = (v.essais || 0) + 1;
    if (essais >= ESSAIS_AVANT_EFFACEMENT) {
      // Le téléphone est probablement entre de mauvaises mains : on efface le
      // paquet chiffré. Le propriétaire, lui, se reconnecte normalement.
      retirerVerrou();
      return { ok: false, efface: true, essais, err: "Trop d'essais. Le code a été effacé de cet appareil." };
    }
    ecrireVerrou({ ...v, essais });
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
export const rafraichirVerrou = async (code, nouveauRefreshToken) => {
  const v = lireVerrou();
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
export const memoriserCode = (code) => { codeEnMemoire = code; };
export const oublierCode = () => { codeEnMemoire = null; };
export const codeMemorise = () => codeEnMemoire;

// Durée d'inactivité (app en arrière-plan) au bout de laquelle on reverrouille.
export const DELAI_REVERROUILLAGE_MS = 5 * 60 * 1000;
