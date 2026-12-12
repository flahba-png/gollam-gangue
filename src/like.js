/* ===== Échapper un nom avant de le mettre dans un ilike =====

   Dans un `ilike`, `%` remplace n'importe quelle suite de caractères et
   `_` n'importe quel caractère unique. Vingt-et-un appels passaient des
   noms saisis par le commerçant — clients, articles, fournisseurs —
   directement dans un ilike, sans rien échapper.

   Ce que ça donnait :

     · App.jsx faisait un DELETE sur les crédits filtré par `ilike` sur
       un nom de client. Un client nommé « % » effaçait les créances de
       TOUS les clients de la boutique.
     · Renommer un client (SuiviClient) réécrivait les lignes d'autres
       clients si l'ancien nom contenait un joker.
     · Le plafond de crédit additionnait les dettes de plusieurs
       clients à la fois.
     · Un article « REF_12 » correspondait aussi à « REF-12 » et
       « REFA12 » : avec maybeSingle(), l'opération échoue ou touche le
       mauvais article — donc le mauvais stock.

   Ce n'est pas une injection SQL : PostgREST passe bien la valeur en
   paramètre, la base n'exécute rien d'étranger. C'est le MOTIF qui est
   mal formé, et le résultat porte sur les mauvaises lignes.

   POURQUOI ilike ET NON eq. L'intention est de retrouver un nom quelle
   que soit la casse — « Koné » saisi « KONÉ » au comptoir. On garde donc
   ilike, mais sans joker : le motif échappé ne correspond plus qu'au
   nom exact, casse ignorée.

   L'ANTISLASH D'ABORD. Le doubler après avoir introduit `\%` et `\_`
   échapperait les antislashs qu'on vient soi-même d'écrire, et le motif
   cesserait de correspondre. */
export const echapperLike = (valeur) =>
  String(valeur ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/%/g, "\\%")
    .replace(/_/g, "\\_");
