// Empêche qu'une opération rejouée soit comptée deux fois.
//
// Le cas réel : réseau faible, la vente part, la réponse ne revient pas.
// L'app ne peut pas savoir si la base l'a enregistrée. Si elle renonce, la
// vente est perdue ; si elle réessaie à l'aveugle, elle est comptée double.
//
// On tranche avec un numéro unique posé sur l'opération AVANT le premier
// essai. Deux garde-fous s'appuient dessus :
//   1. en base, la colonne `op_id` de l'historique est unique — deux
//      enregistrements du même numéro sont impossibles (migration 51) ;
//   2. sur l'appareil, on note quelles étapes ont déjà abouti, car le stock
//      est déduit avant que la vente ne soit inscrite : sans cette note, un
//      rejeu déduirait le stock une deuxième fois.
const CLE = "gollam_etapes_operations";

export const nouvelIdOperation = () => {
  try {
    if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  } catch { /* vieux navigateur : on retombe plus bas */ }
  return `op-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
};

const lire = () => {
  try { return JSON.parse(localStorage.getItem(CLE)) || {}; }
  catch { return {}; }
};

const ecrire = (o) => {
  try { localStorage.setItem(CLE, JSON.stringify(o)); } catch { /* quota plein */ }
};

// Une étape de l'opération a abouti : on s'en souviendra si on doit rejouer.
export const noterEtape = (opId, etape) => {
  if (!opId) return;
  const o = lire();
  o[opId] = { ...(o[opId] || {}), [etape]: true, _ts: Date.now() };
  ecrire(o);
};

export const etapeFaite = (opId, etape) => {
  if (!opId) return false;
  return Boolean(lire()[opId]?.[etape]);
};

// L'opération est entièrement passée : plus besoin de s'en souvenir.
export const oublierOperation = (opId) => {
  if (!opId) return;
  const o = lire();
  delete o[opId];
  ecrire(o);
};

// Ménage : au-delà de 7 jours, une opération en suspens ne sera plus rejouée.
export const nettoyerVieillesEtapes = (maxAgeMs = 7 * 24 * 3600 * 1000) => {
  const o = lire();
  const limite = Date.now() - maxAgeMs;
  let change = false;
  for (const [id, v] of Object.entries(o)) {
    if (!v?._ts || v._ts < limite) { delete o[id]; change = true; }
  }
  if (change) ecrire(o);
};
