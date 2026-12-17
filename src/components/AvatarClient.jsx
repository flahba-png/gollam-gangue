import { C } from "../theme";

/* Pastille d'un client : sa photo si elle existe, son initiale sinon.

   L'initiale reste le défaut, et ce n'est pas une solution de repli timide :
   photographier ses clients ne se fait pas partout, et beaucoup de
   commerçants ne le feront jamais. L'application ne doit ni le réclamer ni
   laisser un trou là où il n'y a pas de photo.

   On n'affiche ici que des vignettes (~2 Ko). Passer la photo pleine dans
   une liste de cinquante débiteurs ferait plusieurs mégaoctets. */
export default function AvatarClient({ photo, nom, taille = 44 }) {
  return (
    <div style={{ width: taille, height: taille, borderRadius: "50%", background: C.green + "22", color: C.green,
      display: "flex", alignItems: "center", justifyContent: "center",
      fontSize: Math.round(taille * 0.39), fontWeight: "bold", flexShrink: 0, overflow: "hidden" }}>
      {photo
        ? <img src={photo} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        : String(nom || "?").charAt(0).toUpperCase()}
    </div>
  );
}
