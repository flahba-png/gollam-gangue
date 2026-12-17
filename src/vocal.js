/* Recherche vocale : comparer ce qui est dit à des noms déjà écrits.

   Le point de départ est une remarque de terrain : ne pas savoir lire
   n'empêche pas de savoir dire. Un commerçant connaît ses articles par leur
   nom, il les prononce toute la journée. C'est seulement le nom *écrit*
   qu'il ne peut pas retrouver.

   On ne cherche donc pas à transcrire fidèlement la parole — c'est le
   problème difficile. On cherche à retrouver, parmi quarante noms déjà
   écrits, celui qui ressemble le plus à ce qui a été entendu. C'est un
   problème beaucoup plus facile : il n'y a pas des millions de réponses
   possibles, il y en a quarante, et une erreur sur une ou deux lettres ne
   coûte rien.

   Conséquence qui n'est pas un détail : le nom écrit ne bouge jamais. Le
   reçu du client continue de sortir exactement comme avant. */

// Enlève les accents, la casse et la ponctuation. « Bidon d'huile 1L »
// et « bidon dhuile 1 l » doivent se rencontrer.
export const normaliser = (s) => String(s || "")
  .normalize("NFD").replace(/[̀-ͯ]/g, "")
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, " ")
  .trim();

const bigrammes = (s) => {
  const t = [];
  for (let i = 0; i < s.length - 1; i++) t.push(s.slice(i, i + 2));
  return t;
};

/* Coefficient de Dice sur les paires de lettres : combien de paires les deux
   mots ont en commun. Choisi plutôt qu'une distance d'édition parce qu'il
   pardonne les inversions et les syllabes avalées, qui sont exactement les
   erreurs d'une transcription — « patin » entendu « patain » garde presque
   toutes ses paires. */
export const similarite = (a, b) => {
  const x = normaliser(a), y = normaliser(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  if (x.length < 2 || y.length < 2) return x === y ? 1 : 0;
  const ba = bigrammes(x), bb = bigrammes(y);
  const reste = new Map();
  bb.forEach(g => reste.set(g, (reste.get(g) || 0) + 1));
  let communs = 0;
  ba.forEach(g => {
    const n = reste.get(g) || 0;
    if (n > 0) { communs++; reste.set(g, n - 1); }
  });
  return (2 * communs) / (ba.length + bb.length);
};

/* Part de ce qui a été DIT qu'on retrouve dans le nom.

   Mesure volontairement asymétrique, et c'est tout l'intérêt. La
   ressemblance de Dice punit un nom d'être long : mesurée ainsi,
   « batterie » ne trouvait pas « BATTERIE 12V 7AH SANS ENTRETIEN YUASA »
   (0,33, sous le seuil). Or dire un seul mot juste est exactement ce que
   fait un commerçant devant un nom de catalogue à six mots.

   La question posée ici n'est donc pas « ces deux textes se ressemblent-ils »
   mais « ce qu'il a dit se trouve-t-il dans ce nom ». */
export const couverture = (dit, nom) => {
  const x = normaliser(dit), y = normaliser(nom);
  // En dessous de quatre lettres on ne désigne rien : « de » se retrouve
  // dans la moitié du catalogue et ne distingue aucun article.
  if (x.length < 4 || y.length < 2) return 0;
  const bx = bigrammes(x), by = bigrammes(y);
  const reste = new Map();
  by.forEach(g => reste.set(g, (reste.get(g) || 0) + 1));
  let communs = 0;
  bx.forEach(g => {
    const n = reste.get(g) || 0;
    if (n > 0) { communs++; reste.set(g, n - 1); }
  });
  return communs / bx.length;
};

export const SEUIL = 0.34;
// La couverture se lit sur une autre échelle : on ne la croit qu'au-delà de
// trois quarts, sinon des bouts de mots sans rapport suffiraient.
export const SEUIL_COUVERTURE = 0.75;

/* Même mesure, mais appliquée aux mots de ce qui a été dit, un par un.

   Chrome rend souvent le nom noyé dans du bruit : « euh, le casque là ».
   Mesurée d'un bloc, cette phrase ne couvre plus rien — les mots en trop
   mangent le score. Mot à mot, « casque » couvre entièrement le nom et
   l'emporte. On ignore les mots de moins de quatre lettres, qui ne
   désignent aucun article. */
export const couvertureMots = (dit, nom) => {
  const md = normaliser(dit).split(" ").filter(m => m.length >= 4);
  let best = 0;
  for (const m of md) best = Math.max(best, couverture(m, nom));
  return best;
};

/* Trois lectures, et on garde la meilleure :
   - la ressemblance d'ensemble, quand le nom est prononcé en entier ;
   - la couverture de la phrase, qui retrouve un mot juste dans un nom très
     long ;
   - la couverture mot à mot, qui encaisse le bruit autour du nom.
   Aucune ne couvre les trois cas seule. */
export const score = (dit, nom) => {
  const d = similarite(dit, nom);
  const c = Math.max(couverture(dit, nom), couvertureMots(dit, nom));
  return Math.max(d, c >= SEUIL_COUVERTURE ? c : 0);
};

/* Classe les articles par ressemblance avec ce qui a été entendu.
   Rend une liste vide plutôt qu'un mauvais article : proposer le mauvais
   carton est pire que n'en proposer aucun. */
export const meilleursNoms = (dit, noms, seuil = SEUIL) => {
  if (!normaliser(dit)) return [];
  return noms
    .map(n => ({ nom: n, s: score(dit, n), d: similarite(dit, n) }))
    .filter(x => x.s >= seuil)
    // À score égal, le nom le plus proche passe devant : entre « CASQUE
    // INTEGRAL » et « CASQUE INTEGRAL AVEC VISIERE FUMEE TAILLE L », celui
    // qu'on a prononcé en entier gagne.
    .sort((a, b) => (b.s - a.s) || (b.d - a.d))
    .map(x => x.nom);
};

/* La reconnaissance vocale du navigateur. Présente sur Chrome Android, d'où
   viennent la plupart des commerçants ; absente ailleurs, et c'est pour ça
   que le micro ne doit jamais être le seul chemin. */
export const moteurReconnaissance = () => {
  if (typeof window === "undefined") return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
};
export const reconnaissanceDisponible = () => !!moteurReconnaissance();

/* Lire un nom à voix haute.

   C'est le renversement du problème de l'étiquette enregistrée : au lieu de
   demander à quelqu'un d'enregistrer le nom de chaque article, on fait lire
   par le téléphone le nom DÉJÀ ÉCRIT. Rien à préparer, rien à stocker, et
   surtout : tous les articles sont couverts d'un coup, pas seulement ceux
   que quelqu'un a pris la peine d'enregistrer.

   Sur Android la voix est installée sur l'appareil, donc cela fonctionne
   HORS RÉSEAU — à la différence de la reconnaissance vocale, qui envoie le
   son dehors pour le comprendre. C'est ce qui en fait le chemin principal
   et non un gadget. */
export const syntheseDisponible = () => (
  typeof window !== "undefined" &&
  !!window.speechSynthesis &&
  typeof window.SpeechSynthesisUtterance === "function"
);

export const direTexte = (texte, langue = "fr-FR") => {
  if (!syntheseDisponible()) return false;
  const t = String(texte || "").trim();
  if (!t) return false;
  try {
    // Couper ce qui parle déjà : deux noms qui se chevauchent ne
    // s'entendent ni l'un ni l'autre.
    window.speechSynthesis.cancel();
    /* En minuscules, volontairement. Plusieurs moteurs épellent les mots
       tout en capitales — « PATIN » devient « P-A-T-I-N » —, et les noms du
       catalogue sont presque tous écrits ainsi. */
    const u = new window.SpeechSynthesisUtterance(t.toLowerCase());
    u.lang = langue;
    u.rate = 0.95; // à peine ralenti : on cherche à être compris, pas rapide
    window.speechSynthesis.speak(u);
    return true;
  } catch {
    return false;
  }
};
