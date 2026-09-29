// Échappement HTML.
//
// Les reçus, factures, devis et rapports sont construits en assemblant du HTML
// dans une fenêtre d'impression. Sans filtrage, un nom de produit ou de client
// contenant du code (ex : <img src=x onerror="...">) s'exécuterait dans le
// navigateur du patron, au même domaine que l'application — donc avec accès à
// sa session. Toute donnée saisie par un utilisateur doit passer par `esc()`
// avant d'être insérée dans du HTML.
export const esc = (v) => String(v ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

// Pour une valeur insérée dans un attribut de style ou une URL : on refuse
// tout ce qui n'est pas une image en data URL (logos, photos produits).
export const escImage = (v) => {
  const s = String(v ?? "");
  return /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(s) ? s : "";
};
