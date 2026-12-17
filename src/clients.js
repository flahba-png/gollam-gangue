/* L'identité d'un client, en un seul endroit.

   Le patron note le surnom, le prénom, parfois le nom du quartier — mais il
   compose toujours le même numéro. Le téléphone est donc le seul repère
   stable, et c'est lui qui décide si deux écritures désignent la même
   personne. « Ahmad » et « Flaba » étaient le même client.

   Contrepartie assumée : un téléphone partagé (un mari et sa femme) réunira
   deux personnes et additionnera leurs dettes. Les écrans affichent pour
   cette raison les autres orthographes sous le nom, afin que la fiche
   unique s'explique au lieu d'être mystérieuse.

   Cette règle vit ici et pas dans chaque écran : deux copies d'une règle
   d'identité finissent toujours par diverger, et ce jour-là deux écrans
   donneraient deux dettes différentes pour la même personne. */

export const normNom = (s) => String(s || "").trim().toLowerCase();

/* Ne garder que les chiffres, et seulement les huit derniers : « +225 07 00
   00 00 01 », « 0700000001 » et « 07 00 00 00 01 » sont le même téléphone. */
export const chiffresTel = (p) => String(p || "").replace(/\D/g, "").slice(-8);

/* La clé sous laquelle ranger une personne : son numéro s'il en a un, son
   nom sinon. Un client sans numéro ne peut être reconnu que par son nom —
   et deux clients sans numéro ne doivent surtout pas se retrouver réunis
   parce qu'ils n'en ont ni l'un ni l'autre. */
export const cleClient = (nom, phone) => {
  const tel = chiffresTel(phone);
  return tel ? `tel:${tel}` : `nom:${normNom(nom) || "(sans nom)"}`;
};

/* Toutes les orthographes d'un contact, et la question qu'on pose partout :
   « ce nom-là, est-ce lui ? ». Cette règle vit ici avec le reste de
   l'identité : les écrans l'interrogent, ils ne la réécrivent pas. */
export const nomsDe = (c) => (c && c.noms && c.noms.length ? c.noms : [c && c.nom].filter(Boolean));
export const estLui = (c, nom) => nomsDe(c).some(n => normNom(n) === normNom(nom));

/* Regroupe une liste de { nom, phone } : une entrée par numéro, les autres
   orthographes conservées dans `noms`. Sortie d'App.jsx pour être testable
   seule — une règle qu'on ne peut pas éprouver n'est pas une règle, c'est
   une intention. Les entrées sans numéro ne se rejoignent jamais : rien ne
   dit que ce sont les mêmes gens. */
export const fusionnerParTel = (entrees) => {
  const sortie = [];
  for (const e of entrees || []) {
    const tel = chiffresTel(e && e.phone);
    const jumeau = tel && sortie.find(g => chiffresTel(g.phone) === tel);
    if (!jumeau) { sortie.push({ ...e, noms: [e.nom] }); continue; }
    if (!jumeau.noms.some(n => normNom(n) === normNom(e.nom))) jumeau.noms.push(e.nom);
  }
  return sortie;
};
