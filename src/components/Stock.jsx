import { useState, useMemo, useEffect, useRef, lazy, Suspense } from "react";
import { morceau } from "../morceau";
import { C, fmt, styleCarte, R, isoVersFr, ageEnJours } from "../theme";
import { Icone } from "../icones";
import PhotoCamera from "./PhotoCamera";
import { t } from "../i18n";
import { supabase } from "../supabase";
import { SEUIL_DORMANT } from "../reassort";
import { BandeCompteurs } from "./Compteurs";
import { etatStock as proportionsStock } from "../graphiques";
import FicheProduit from "./FicheProduit";
import Scanner from "./Scanner";
import { compresserPhoto, vignetteDepuisDataUrl, partagerPubArticle } from "../affiche";
import EtiquetteVocale from "./EtiquetteVocale";
import { estIndisponible } from "../fallback";
import { msgErreur } from "../erreurs";
import { EtatVide } from "./Etats";
const ImportStock = lazy(morceau(() => import("./ImportStock"), "ImportStock"));
import { exporterStockExcel } from "../exportStock";

// Au-delà de ce nombre de jours sans vente ni entrée, l'article est signalé :
// c'est de l'argent immobilisé sur une étagère.
// Définition partagée avec la pastille « À racheter » (src/reassort.js).
// Une seule valeur pour toute l'app.

// Date du dernier mouvement d'un article. Sans elle, un produit à 0 n'apprend
// rien : impossible de distinguer "vidé ce matin" de "mort depuis 3 mois".
function Dormance({ produit }) {
  const iso = produit.dernier_mouvement;
  if (!iso) return null; // migration 44 pas encore passée, ou article jamais vu
  const jours = ageEnJours({ date_iso: String(iso).slice(0, 10) });
  const dormant = jours >= SEUIL_DORMANT;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11, marginTop: 2, color: dormant ? C.yellow : C.muted, fontWeight: dormant ? 600 : 400 }}>
      <Icone nom={dormant ? "alerte" : "heure"} taille={13} />
      {jours === 0 ? "Mouvement aujourd'hui"
        : jours === 1 ? "Dernier mouvement hier"
        : dormant ? `Rien depuis ${jours} j (${isoVersFr(String(iso).slice(0, 10))})`
        : `Dernier mouvement il y a ${jours} j`}
    </div>
  );
}

const TRIS = [
  { id: "stock", label: "Stock ↑" },
  { id: "stock_desc", label: "Stock ↓" },
  { id: "az", label: "A → Z" },
  { id: "za", label: "Z → A" },
  { id: "prix_desc", label: "Prix ↓" },
  { id: "prix", label: "Prix ↑" },
  // Les articles qui ne bougent pas en premier : de l'argent immobilisé
  { id: "dormants", label: "Dormants" },
];

// Vignette de la grille de vente : ~2 Ko par article au lieu de ~50 Ko pour
// la photo pleine. C'est l'écart qui décide si un catalogue entier peut
// s'afficher en images sur un téléphone en réseau faible, ou pas.
/* LA MINIATURE DOIT RESTER NETTE QUAND ON L'AGRANDIT.

   À 200 px elle était nette tant qu'on l'affichait à 94 px. Dès qu'on
   l'affiche plus grand — et c'est tout l'intérêt des photos pour un
   commerçant qui ne lit pas — elle devient floue : un écran ordinaire
   demande deux vrais pixels pour chaque pixel affiché.

   320 px couvre un affichage jusqu'à 160 px sur ces écrans. Le prix : une
   douzaine de kilo-octets par article au lieu de quelques-uns, donc une
   synchronisation un peu plus lourde au premier chargement. Arbitrage
   assumé par le patron le 18 déc. 2026 : « il faut faire tout pour que
   les photos soient lisibles ».

   Les articles déjà photographiés gardent leur miniature de 200 px
   jusqu'à leur prochaine modification ; la photo d'origine (900 px)
   reste en base, donc rien n'est perdu.

   Les photos de CLIENTS gardent 200 px (voir SuiviClient.jsx) : elles
   s'affichent en petit, les agrandir coûterait du poids pour rien. */
const VIGNETTE_PX = 320;
const VIGNETTE_Q = 0.68;

export default function Stock({ produits, boutiqueId, boutique, onRefresh, fournisseurs = [], tranches = [], onTransfer, voirPrixAchat = true, peutModifier = true, onAudit, onStatut, historique = [] }) {
  const [recherche, setRecherche] = useState("");
  const [ficheId, setFicheId] = useState(null);
  const [editId, setEditId] = useState(null);
  const [editData, setEditData] = useState({});

  // Photo de l'article : un champ pour l'appareil photo, un pour la galerie.
  // Taille de la vignette : assez grande pour reconnaître un article sur une
  // tuile de téléphone, assez petite pour en charger des centaines.
  const refGalerie = useRef(null);
  /* UN SEUL TRAITEMENT POUR LES DEUX CHEMINS.

     Une image vient soit de la galerie (un `File`), soit de l'appareil
     photo intégré (un `Blob` sorti d'une toile). `compresserPhoto`
     accepte les deux. En les faisant se rejoindre ici, il n'y a qu'une
     façon de traiter une photo — donc un seul endroit où se tromper. */
  /* VERS QUELLE FICHE PART LA PHOTO — 28 décembre 2026.

     Demandé : la photo dès la création, pas seulement derrière le
     crayon. Le traitement, lui, ne se dédouble PAS : `compresserPhoto`
     reste l'unique façon de fabriquer les deux tailles, et seule la
     destination change. Deux traitements auraient dérivé au premier
     réglage de qualité.

     L'appareil photo INTÉGRÉ est partagé lui aussi, et c'est
     essentiel : `capture="environment"` lance l'application caméra du
     téléphone, Android tue Gollam pour lui laisser la mémoire, et la
     photo n'a nulle part où revenir au retour — « ça rouvre
     l'application et puis ça prend pas », 27 décembre 2026. La
     création ne devait surtout pas rouvrir cette porte. */
  const [photoVers, setPhotoVers] = useState("edition");

  const traiterPhoto = async (f) => {
    if (!f) return;
    try {
      // Deux tailles depuis le même fichier : la grande pour la fiche produit
      // et l'affiche, la vignette pour la grille de vente. La vignette est le
      // seule des deux qui soit assez légère pour être chargée en nombre.
      const [d, mini] = await Promise.all([
        compresserPhoto(f),
        compresserPhoto(f, VIGNETTE_PX, VIGNETTE_Q),
      ]);
      if (photoVers === "creation") setNouveau(x => ({ ...x, photo: d, photo_min: mini }));
      else setEditData(x => ({ ...x, photo: d, photo_min: mini }));
    } catch {
      onStatut && onStatut("❌ Photo illisible. Reprends-la, ou choisis-en une dans la galerie.");
    }
  };

  const recevoirPhoto = async (e) => {
    const f = e.target.files[0];
    // On vide le champ TOUT DE SUITE : sinon reprendre deux fois la même
    // photo ne déclenche aucun changement et le bouton paraît mort.
    e.target.value = "";
    await traiterPhoto(f);
  };
  const [sauvegarde, setSauvegarde] = useState(false);
  const [cameraOuverte, setCameraOuverte] = useState(false); // appareil photo intégré
  const [scanOuvert, setScanOuvert] = useState(false);
  const [importOuvert, setImportOuvert] = useState(false);
  const [tri, setTri] = useState("stock");
  const [categorie, setCategorie] = useState("toutes");
  const [marque, setMarque] = useState("toutes");
  /* Quel état de stock la liste montre : "tous", "dispo", "alerte" ou
     "rupture". Voir ETAT_DE au-dessus de produitsFiltres. */
  const [etat, setEtat] = useState("tous");
  const [creation, setCreation] = useState(false);
  // Les photos ne sont pas chargées avec le catalogue (trop lourdes) : on va
  // les chercher ici, une seule fois à l'ouverture de l'onglet Stock.
  const [photos, setPhotos] = useState({});     // id produit -> data URL pleine
  const [vignettes, setVignettes] = useState({}); // id produit -> data URL mini
  /* ===== LES ANCIENNES PHOTOS REDEVIENNENT VISIBLES EN VENTE =====

     Chaque article porte deux images : la photo pleine, et une miniature
     légère fabriquée à partir d'elle. L'écran de vente ne charge QUE la
     miniature — charger les photos pleines de tout le stock sur un téléphone
     en données mobiles serait insupportable. Conséquence : un article
     photographié AVANT l'arrivée des miniatures a bien sa photo, mais aucune
     miniature, et il sort donc sans image en vente. Ici, dans Stock, il
     s'affiche quand même (voir vignetteDe plus bas) — d'où le signalement du
     patron le 19 déc. 2026 : « les anciennes photos là ne sont pas là par
     hasard ». Il les voit dans Stock, pas en vente.

     Les réparer à la main n'était une réponse que pour lui. Chacun des
     commerçants a ses propres anciens articles, et personne ne peut aller
     les corriger chez eux. La réparation doit donc se faire toute seule.

     Cet écran a déjà téléchargé la photo pleine : la miniature se fabrique
     sur place, sans un octet de plus, et s'enregistre. Chaque commerçant
     répare son propre stock en ouvrant Stock une fois.

     Trois précautions.
     On n'écrit QUE la colonne de la miniature, et seulement là où elle est
     vide : la photo d'origine n'est jamais touchée.
     On n'essaie chaque article qu'une fois par session (dejaTente) : sans ça
     un article dont l'écriture échoue serait repris à chaque passage de
     l'effet, en boucle.
     On y va un par un, avec une pause : ces téléphones ont deux cœurs, et
     redimensionner vingt images d'affilée ferait saccader l'écran pendant
     que le commerçant s'en sert. Personne n'attend après cette réparation —
     elle peut prendre son temps. */
  const dejaTente = useRef(new Set());
  const reparerVignettes = async (data) => {
    const aFaire = (data || []).filter(p =>
      p.photo && !p.photo_min && !dejaTente.current.has(p.id));
    for (const p of aFaire) {
      dejaTente.current.add(p.id);
      try {
        const mini = await vignetteDepuisDataUrl(p.photo, VIGNETTE_PX, VIGNETTE_Q);
        if (!mini) continue;
        const { error } = await supabase.from("produits")
          .update({ photo_min: mini }).eq("id", p.id).is("photo_min", null);
        /* Hors ligne ou base occupée : on ne dit rien et on ne casse rien.
           L'article reste exactement comme avant, et la prochaine ouverture
           de Stock retentera. */
        if (error) continue;
        setVignettes(v => ({ ...v, [p.id]: mini }));
      } catch { /* une photo illisible ne doit pas arrêter les suivantes */ }
      await new Promise(r => setTimeout(r, 120));
    }
  };

  useEffect(() => {
    let annule = false;
    if (!boutiqueId) { setPhotos({}); setVignettes({}); return; }
    const ranger = (data) => {
      const grandes = {}, minis = {};
      (data || []).forEach(p => {
        if (p.photo) grandes[p.id] = p.photo;
        if (p.photo_min) minis[p.id] = p.photo_min;
      });
      setPhotos(grandes); setVignettes(minis);
    };
    supabase.from("produits").select("id, photo, photo_min").eq("boutique_id", boutiqueId).not("photo", "is", null)
      .then(({ data, error }) => {
        if (annule) return;
        // Base pas encore migrée (pas de colonne photo_min) : on se rabat sur
        // la photo seule, pour ne jamais priver l'écran Stock de ses images.
        if (error) {
          supabase.from("produits").select("id, photo").eq("boutique_id", boutiqueId).not("photo", "is", null)
            .then(({ data: d2, error: e2 }) => { if (!annule && !e2) ranger(d2); });
          return;
        }
        ranger(data);
        reparerVignettes(data);
      });
    return () => { annule = true; };
  }, [boutiqueId, produits.length]);

  const photoDe = (p) => p.photo || photos[p.id] || "";
  // La vignette d'abord : c'est elle qui sert aux listes. On retombe sur la
  // photo pleine pour les articles d'avant les vignettes.
  const vignetteDe = (p) => p.photo_min || vignettes[p.id] || photoDe(p);
  const [nouveau, setNouveau] = useState(NOUVEAU_VIDE);
  /* LES DÉTAILS SE DÉPLIENT, ILS NE S'IMPOSENT PAS.
     Le catalogue se saisit souvent debout, entre deux clients : nom,
     prix, quantité, suivant. Dérouler dix-huit champs devant quelqu'un
     qui en veut quatre lui coûterait chaque jour ce qu'il gagne une
     fois. Tout est là, rien n'encombre. */
  const [detailsOuverts, setDetailsOuverts] = useState(false);

  const creerProduit = async () => {
    const nom = (nouveau.nom || "").trim();
    if (!nom) { onStatut && onStatut("Donne un nom au produit."); return; }
    /* LE MÊME NOM AVEC UNE AUTRE MARQUE, C'EST UN AUTRE ARTICLE.
       28 décembre 2026, sur la remarque du patron : « il y a des articles
       qui peuvent porter le même nom mais de marque différente. »

       Cette garde refusait le nom seul : impossible d'avoir un PATIN
       SONLINK et un PATIN HAOJUE au catalogue, alors que ce sont deux
       pièces différentes, à deux prix, chez deux fournisseurs. Le
       commerçant contournait en bricolant le nom, ou l'article entrait
       par une autre porte (import, livraison, transfert) qui, elle, ne
       vérifiait rien.

       On ne refuse donc plus que le VRAI doublon — même nom ET même
       marque. Le même nom sous une autre marque passe, et le stock le
       retrouve par son identifiant, jamais par son nom (articleParNom.js). */
    const marqueSaisie = (nouveau.marque || "").trim().toLowerCase();
    const memeNom = produits.filter(p => (p.nom || "").trim().toLowerCase() === nom.toLowerCase());
    if (memeNom.some(p => (p.marque || "").trim().toLowerCase() === marqueSaisie)) {
      onStatut && onStatut(marqueSaisie
        ? `ℹ️ « ${nom} » de la marque ${(nouveau.marque || "").trim()} existe déjà dans le catalogue.`
        : `ℹ️ « ${nom} » existe déjà dans le catalogue. Précise une marque si c'est un autre article.`);
      return;
    }
    setSauvegarde(true);
    /* TOUT CE QUE LA FICHE SAIT PORTER, DÈS LA CRÉATION.
       Demandé le 28 décembre 2026 : « dans stock nouveau produit on
       doit pouvoir mettre toutes les informations du produit ».

       La création n'écrivait que six champs sur dix-huit. Le reste —
       tarifs de gros, seuils, code-barres, référence OEM — n'existait
       que derrière le crayon, sur une fiche qu'il fallait rouvrir
       article par article. Un commerçant qui saisit son catalogue le
       faisait donc deux fois.

       Les clés sont CELLES DE LA FICHE DE MODIFICATION, à la lettre :
       deux écrans qui nomment différemment la même colonne finissent
       par en écrire deux versions. */
    const nb = (v, parDefaut = 0) => {
      const n = parseInt(v);
      return Number.isFinite(n) ? n : parDefaut;
    };
    const txt = (v) => (String(v || "").trim() || null);
    const { error } = await supabase.from("produits").insert({
      boutique_id: boutiqueId, nom,
      marque: txt(nouveau.marque),
      categorie: txt(nouveau.categorie),
      prix_achat: nb(nouveau.prixAchat),
      prix_vente: nb(nouveau.prixVente),
      stock: nb(nouveau.stock),
      /* Le seuil d'alerte vaut 2 par défaut partout ailleurs
         (`p.seuil_alerte ?? 2`) : l'écrire ici évite qu'un article
         créé se comporte autrement qu'un article importé. */
      seuil_alerte: nb(nouveau.seuil, 2),
      fournisseur_id: nouveau.fournisseurId || null,
      code_barre: txt(nouveau.codeBarre),
      reference_oem: txt(nouveau.refOem),
      compatibilite: txt(nouveau.compat),
      frais_unitaire: nb(nouveau.frais),
      unites_par_carton: nb(nouveau.carton, 1) || 1,
      /* Les tarifs de gros restent VIDES s'ils ne sont pas saisis, et
         surtout pas à zéro : un prix de gros à 0 F se vendrait à zéro. */
      prix_demi_gros: nouveau.prixDemiGros === "" ? null : nb(nouveau.prixDemiGros),
      prix_gros: nouveau.prixGros === "" ? null : nb(nouveau.prixGros),
      seuil_demi_gros: nouveau.seuilDemiGros === "" ? null : nb(nouveau.seuilDemiGros, 3),
      seuil_gros: nouveau.seuilGros === "" ? null : nb(nouveau.seuilGros),
      tranche_id: nouveau.trancheId || null,
      /* Les deux tailles, fabriquées au moment du choix par le même
         `compresserPhoto` que la fiche de modification. La vignette est
         la seule assez légère pour être chargée par centaines dans la
         grille de vente ; la grande sert la fiche et l'affiche. */
      photo: nouveau.photo || null,
      photo_min: nouveau.photo_min || null,
    });
    setSauvegarde(false);
    if (error) { onStatut && onStatut(msgErreur(error, "La création")); return; }
    setNouveau(NOUVEAU_VIDE);
    setCreation(false);
    onStatut && onStatut(`« ${nom} » ajouté au catalogue.`);
    onRefresh();
  };

  // Catégories existantes (pour les boutons de filtre)
  const categories = useMemo(() => {
    const set = new Set();
    produits.forEach(p => { if (p.categorie) set.add(p.categorie); });
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [produits]);

  // Marques existantes (APSONIC, Yamaha, Haojue...) + nombre d'articles
  const marques = useMemo(() => {
    const map = new Map();
    produits.forEach(p => { if (p.marque) map.set(p.marque, (map.get(p.marque) || 0) + 1); });
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [produits]);

  // Avec 800 articles, tout afficher d'un coup bloquait l'écran plusieurs
  // secondes sur un téléphone d'entrée de gamme. On affiche par paquets.
  const PAR_PAGE = 60;
  const [limite, setLimite] = useState(PAR_PAGE);

  /* `etat` est dans la liste : sans lui, passer de 2 724 articles aux 187
     en rupture garderait la pagination là où elle était, et le bouton
     « afficher de plus » compterait des articles que le filtre a retirés. */
  useEffect(() => { setLimite(PAR_PAGE); }, [recherche, categorie, marque, tri, etat]);

  /* LA MARGE DE STOCK.

     Relevé chez un concurrent le 21 déc. 2026 : il affiche ce que le stock
     a coûté, ce qu'il rapportera, et la différence. Chez nous il n'y avait
     que la valeur de vente — un chiffre qui flatte sans rien dire.

     Les trois ensemble répondent à la vraie question : « si je vends tout
     ce qui est dans le magasin, combien je gagne ». C'est ce qui décide
     s'il faut commander ou attendre.

     LES FRAIS SONT COMPTÉS. Un article acheté 1 000 avec 100 de transport
     a coûté 1 100. Oublier le transport, c'est se croire plus riche qu'on
     n'est — l'erreur que fait tout carnet papier.

     RÉSERVÉ : ce bloc expose les prix d'achat. Il ne s'affiche que si
     voirPrixAchat est vrai, la permission qui existe déjà pour le
     bénéfice. Le patron l'a ; il peut la donner à qui il veut. */
  const margeStock = useMemo(() => {
    let achat = 0, vente = 0;
    produits.forEach(p2 => {
      const q = p2.stock || 0;
      if (q <= 0) return;
      achat += ((p2.prix_achat || 0) + (p2.frais_unitaire || 0)) * q;
      vente += (p2.prix_vente || 0) * q;
    });
    return { achat, vente, marge: vente - achat };
  }, [produits]);

  /* Ce qui demande une action : rupture d'abord, alerte ensuite. Un
     article à zéro ne se vend plus — c'est de l'argent qui part chez le
     voisin pendant qu'on ne le sait pas. */
  const parts = useMemo(() => proportionsStock(produits), [produits]);
  const etatStock = useMemo(() => {
    let rupture = 0, alerte = 0;
    produits.forEach(p2 => {
      const q = p2.stock || 0;
      if (q <= 0) rupture += 1;
      else if (q <= (p2.seuil_alerte ?? 2)) alerte += 1;
    });
    return { rupture, alerte };
  }, [produits]);

  const ficheProduit = useMemo(
    () => produits.find(p2 => String(p2.id) === String(ficheId)) || null,
    [produits, ficheId]);

  /* ══════════════════════════════════════════════════════════════
     LES COMPTEURS SONT DES BOUTONS — 25 décembre 2026.

     Demandé par le patron : « je veux que ça soit des boutons de filtre.
     Quand on touche le stock disponible, on voit les produits qui sont
     disponibles. Quand on touche le stock en péril, on voit les produits
     qui sont finis. »

     LA DÉFINITION N'EST PAS RÉÉCRITE ICI. Elle vient de etatStock()
     (src/graphiques.js), qui sert déjà la bande de compteurs, la barre de
     proportions et le tableau de bord. Une deuxième définition du mot
     « disponible » donnerait deux chiffres pour la même chose : la tuile
     dirait 1 240 et la liste en montrerait 1 253, et plus personne ne
     saurait lequel croire.

     Les trois familles s'excluent et couvrent tout : un article est fini,
     bas, ou au-dessus du seuil. Leur somme fait le total — c'est ce qui
     rend les boutons honnêtes, on peut les toucher l'un après l'autre et
     avoir vu tout le catalogue sans rien compter deux fois. */
  const ETAT_DE = (p) => {
    const q = p.stock || 0;
    if (q <= 0) return "rupture";
    if (q <= (p.seuil_alerte ?? 2)) return "alerte";
    return "dispo";
  };

  const produitsFiltres = useMemo(() => {
    const q = recherche.toLowerCase();
    const liste = produits.filter(p => {
      if (etat !== "tous" && ETAT_DE(p) !== etat) return false;
      const okCat = categorie === "toutes"
        || (categorie === "_sans" ? !p.categorie : p.categorie === categorie);
      if (!okCat) return false;
      const okMarque = marque === "toutes"
        || (marque === "_sans" ? !p.marque : p.marque === marque);
      if (!okMarque) return false;
      if (!recherche) return true;
      return p.nom?.toLowerCase().includes(q)
        || p.reference_oem?.toLowerCase().includes(q)
        || p.compatibilite?.toLowerCase().includes(q)
        || p.categorie?.toLowerCase().includes(q)
        || p.marque?.toLowerCase().includes(q)
        || p.code_barre?.toLowerCase().includes(q);
    });
    const cmp = {
      stock: (a, b) => (a.stock || 0) - (b.stock || 0),
      stock_desc: (a, b) => (b.stock || 0) - (a.stock || 0),
      az: (a, b) => (a.nom || "").localeCompare(b.nom || ""),
      za: (a, b) => (b.nom || "").localeCompare(a.nom || ""),
      prix: (a, b) => (a.prix_vente || 0) - (b.prix_vente || 0),
      prix_desc: (a, b) => (b.prix_vente || 0) - (a.prix_vente || 0),
      // Le plus ancien mouvement d'abord. Un article sans date connue passe en
      // tête : on ne sait rien de lui, c'est au moins aussi suspect.
      dormants: (a, b) => {
        const j = (p) => p.dernier_mouvement ? ageEnJours({ date_iso: String(p.dernier_mouvement).slice(0, 10) }) : Infinity;
        return j(b) - j(a);
      },
    }[tri] || (() => 0);
    return [...liste].sort(cmp);
  }, [produits, recherche, categorie, marque, tri, etat]);

  const startEdit = (p) => {
    setEditId(p.id);
    setEditData({ nom: p.nom, marque: p.marque || "", categorie: p.categorie || "", prixAchat: p.prix_achat, prixVente: p.prix_vente, stock: p.stock, seuil: p.seuil_alerte ?? 2, fournisseurId: p.fournisseur_id || "", codeBarre: p.code_barre || "", refOem: p.reference_oem || "", compat: p.compatibilite || "", frais: p.frais_unitaire || 0, carton: p.unites_par_carton || 1,
      prixDemiGros: p.prix_demi_gros || "", prixGros: p.prix_gros || "", trancheId: p.tranche_id || "",
      seuilDemiGros: p.seuil_demi_gros ?? 3, seuilGros: p.seuil_gros ?? ((p.unites_par_carton || 0) > 1 ? p.unites_par_carton : ""),
      photo: photoDe(p), photo_min: p.photo_min || vignettes[p.id] || "", voix: "" });
    /* L'étiquette vocale pèse ~16 Ko : on la charge pour CE produit seulement,
       au moment où sa fiche s'ouvre. La charger pour tout le catalogue
       coûterait plusieurs méga-octets que personne n'écoutera. */
    supabase.from("produits").select("voix").eq("id", p.id).single()
      .then(({ data, error }) => {
        if (error || !data || !data.voix) return;
        setEditData(d => (d.voix ? d : { ...d, voix: data.voix }));
      })
      // Hors ligne ou base sans la migration 61 : la fiche s'ouvre sans son.
      .catch(() => {});
  };

  /* DEUX ARTICLES NE PEUVENT PAS PORTER LE MÊME NOM.

     Onze endroits de l'application retrouvent un article PAR SON NOM en
     exigeant une seule ligne : la réception de stock, le retour d'un client,
     la réception d'un transfert, celle d'un bon de commande, et les
     réajustements à la suppression d'un mouvement. Avec deux articles du
     même nom, cette recherche renvoie une erreur, l'article est traité comme
     introuvable, et la réception CRÉE un troisième article au lieu d'ajouter
     au stock. La marchandise se disperse sur des fiches fantômes.

     L'import Excel dédoublonne déjà par nom normalisé. Le trou était ici :
     renommer un article avec le nom d'un autre n'était bloqué nulle part.
     On compare sans accents ni casse, parce que c'est ainsi que la base
     compare (ilike) — « Pneu » et « pneu » sont le même article pour elle. */
  const memeNom = (a, b) =>
    (a || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase() ===
    (b || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

  const saveEdit = async () => {
    const dejaPris = produits.find(p => p.id !== editId && memeNom(p.nom, editData.nom));
    if (dejaPris) {
      onStatut && onStatut(`⚠️ Un autre article s'appelle déjà « ${dejaPris.nom} ». Donne un nom différent : deux articles de même nom empêchent les réceptions et les retours de retrouver le bon.`);
      return;
    }
    setSauvegarde(true);
    const ancien = produits.find(p => p.id === editId) || null;
    // Vignette : déjà fabriquée si la photo vient d'être prise. Sinon, on la
    // dérive de la photo existante — c'est le rattrapage des articles
    // photographiés avant que les vignettes existent. Si ça échoue, on
    // enregistre quand même : une vignette manquante ne doit jamais empêcher
    // un commerçant de sauvegarder son produit.
    let vignette = editData.photo_min || "";
    if (!vignette && editData.photo) {
      try { vignette = await vignetteDepuisDataUrl(editData.photo, VIGNETTE_PX, VIGNETTE_Q); }
      catch { vignette = ""; }
    }
    if (!editData.photo) vignette = "";
    const nouveau = {
      nom: editData.nom,
      marque: (editData.marque || "").trim() || null,
      categorie: (editData.categorie || "").trim() || null,
      prix_achat: parseInt(editData.prixAchat) || 0,
      prix_vente: parseInt(editData.prixVente) || 0,
      stock: parseInt(editData.stock) || 0,
      seuil_alerte: parseInt(editData.seuil) || 0,
      fournisseur_id: editData.fournisseurId || null,
      code_barre: editData.codeBarre || null,
      reference_oem: editData.refOem || null,
      compatibilite: editData.compat || null,
      frais_unitaire: parseInt(editData.frais) || 0,
      unites_par_carton: Math.max(1, parseInt(editData.carton) || 1),
      tranche_id: editData.trancheId || null,
      prix_demi_gros: parseInt(editData.prixDemiGros) || 0,
      prix_gros: parseInt(editData.prixGros) || 0,
      seuil_demi_gros: parseInt(editData.seuilDemiGros) || 0,
      seuil_gros: parseInt(editData.seuilGros) || 0,
      photo: editData.photo || null,
      photo_min: vignette || null,
      voix: editData.voix || null,
    };
    let { error } = await supabase.from("produits").update(nouveau).eq("id", editId);
    if (error && estIndisponible(error)) {
      /* Premier repli : il ne manque que la vignette (migration 60 pas encore
         appliquée). On la retire SEULE, et la photo part normalement. Sans
         cette étape, l'absence d'une colonne toute neuve ferait perdre la
         photo elle-même — une fonction qui marchait avant. */
      const { photo_min, voix, ...sansVignette } = nouveau;
      void photo_min; void voix;
      ({ error } = await supabase.from("produits").update(sansVignette).eq("id", editId));
    }
    if (error && estIndisponible(error)) {
      // Second repli : ce sont des colonnes plus anciennes qui manquent
      // (photo, tarifs gros). On enregistre au moins le reste du produit.
      const { photo, photo_min, voix, marque, prix_demi_gros, prix_gros, seuil_demi_gros, seuil_gros, ...base } = nouveau;
      void photo_min; void voix;
      ({ error } = await supabase.from("produits").update(base).eq("id", editId));
      if (!error && (photo || marque || prix_demi_gros || prix_gros)) onStatut && onStatut("Produit enregistré, mais photo/marque/tarifs gros nécessitent la mise à jour de la base (SUPABASE_TOUT_EN_UN.sql).");
    }
    if (error) { setSauvegarde(false); onStatut && onStatut(msgErreur(error, "L'enregistrement")); return; }
    if (onAudit) await onAudit({ table: "produits", cibleId: editId, action: "modification", ancien, nouveau });
    // La photo n'est pas dans `produits` : on tient nos listes locales à jour
    setPhotos(m => ({ ...m, [editId]: editData.photo || undefined }));
    setVignettes(m => ({ ...m, [editId]: vignette || undefined }));
    setEditId(null);
    setSauvegarde(false);
    onRefresh();
  };

  const supprimerProduit = async (id) => {
    if (!confirm("Supprimer ce produit du catalogue ?")) return;
    const ancien = produits.find(p => p.id === id) || null;
    const { error } = await supabase.from("produits").delete().eq("id", id);
    if (error) { onStatut && onStatut(`❌ Le produit n'a pas pu être supprimé (${error.message}). Il est toujours au catalogue.`); return; }
    if (onAudit) await onAudit({ table: "produits", cibleId: id, action: "suppression", ancien });
    onRefresh();
  };

  /* LA FICHE REMPLACE L'ÉCRAN au lieu de se poser dessus. Sur un
     téléphone, une fiche en surimpression laisse le catalogue visible
     derrière et on ne sait plus où on est. Le bouton « Fermer » et le
     bouton retour du téléphone ramènent tous les deux au catalogue. */
  if (ficheProduit) {
    return (
      <FicheProduit produit={ficheProduit} historique={historique}
        voirPrixAchat={voirPrixAchat} onFermer={() => setFicheId(null)} />
    );
  }

  return (
    <div style={{ padding: "0 12px 12px" }}>
      {cameraOuverte && (
        <PhotoCamera
          titre="Prends la photo de l'article"
          onClose={() => setCameraOuverte(false)}
          onGalerie={() => { setCameraOuverte(false); refGalerie.current?.click(); }}
          onPhoto={async (blob) => { setCameraOuverte(false); await traiterPhoto(blob); }}
        />
      )}
      {scanOuvert && <Scanner onScan={(code) => { setScanOuvert(false); setEditData(d => ({ ...d, codeBarre: code })); }} onClose={() => setScanOuvert(false)} />}
      {importOuvert && (
        <Suspense fallback={<div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", color: "#fff" }}>⏳ Chargement…</div>}>
          <ImportStock produits={produits} boutiqueId={boutiqueId} onRefresh={onRefresh}
            onStatut={onStatut || (() => {})} onClose={() => setImportOuvert(false)} />
        </Suspense>
      )}

      {peutModifier && !creation && (
        <button onClick={() => setCreation(true)}
          style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, width: "100%", padding: 13, marginBottom: 8, background: C.green, color: "#FFFFFF", border: "none", borderRadius: R.bouton, fontWeight: 600, fontSize: 14, cursor: "pointer" }}>
          <Icone nom="saisie" taille={17} />Nouveau produit
        </button>
      )}

      {/* CRÉATION RAPIDE D'UN PRODUIT */}
      {peutModifier && creation && (
        <div style={{ ...styleCarte(), padding: 14, marginBottom: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 7, fontWeight: 600, color: C.text, fontSize: 13, marginBottom: 10 }}><Icone nom="saisie" taille={15} />Nouveau produit</div>
          <input value={nouveau.nom} onChange={e => setNouveau(n => ({ ...n, nom: e.target.value }))}
            placeholder="Nom du produit *" autoFocus style={{ ...inputStyle, marginBottom: 6 }} />
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginBottom: 6 }}>
            <input value={nouveau.marque} onChange={e => setNouveau(n => ({ ...n, marque: e.target.value }))}
              placeholder="Marque (ex: APSONIC)" list="marques-connues" style={inputStyle} />
            <input value={nouveau.categorie} onChange={e => setNouveau(n => ({ ...n, categorie: e.target.value }))}
              placeholder="Catégorie (ex: Freinage)" list="cats-nouveau" style={inputStyle} />
          </div>
          <datalist id="cats-nouveau">{categories.map(c => <option key={c} value={c} />)}</datalist>
          <datalist id="marques-connues">{marques.map(([m]) => <option key={m} value={m} />)}</datalist>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6, marginBottom: 10 }}>
            <input type="number" inputMode="numeric" value={nouveau.prixAchat} onChange={e => setNouveau(n => ({ ...n, prixAchat: e.target.value }))} placeholder="Achat" style={inputStyle} />
            <input type="number" inputMode="numeric" value={nouveau.prixVente} onChange={e => setNouveau(n => ({ ...n, prixVente: e.target.value }))} placeholder="Vente" style={inputStyle} />
            <input type="number" inputMode="numeric" value={nouveau.stock} onChange={e => setNouveau(n => ({ ...n, stock: e.target.value }))} placeholder="Stock" style={inputStyle} />
          </div>
          {/* ─── TOUT LE RESTE DE LA FICHE, REPLIÉ ───
              Demandé le 28 décembre 2026. Avant, seuls six champs sur
              dix-huit se saisissaient ici : le reste n'existait que
              derrière le crayon, article par article. Celui qui entre
              son catalogue le faisait donc deux fois. */}
          <button type="button" onClick={() => setDetailsOuverts(o => !o)}
            style={{ width: "100%", padding: "9px 10px", marginBottom: 8, background: "transparent",
              color: C.muted, border: `1px dashed ${C.border}`, borderRadius: 8,
              cursor: "pointer", fontSize: 12, fontWeight: 600, textAlign: "left" }}>
            {detailsOuverts ? "▾ Masquer les détails" : "▸ Plus de détails (gros, seuils, code-barres…)"}
          </button>

          {detailsOuverts && (
            <div style={{ display: "grid", gap: 6, marginBottom: 10 }}>
              <div style={{ fontSize: 11, color: C.muted, fontWeight: 600 }}>Tarifs de gros</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                <input type="number" inputMode="numeric" value={nouveau.prixDemiGros}
                  onChange={e => setNouveau(n => ({ ...n, prixDemiGros: e.target.value }))}
                  placeholder="Prix demi-gros" style={inputStyle} />
                <input type="number" inputMode="numeric" value={nouveau.seuilDemiGros}
                  onChange={e => setNouveau(n => ({ ...n, seuilDemiGros: e.target.value }))}
                  placeholder="À partir de (qté)" style={inputStyle} />
                <input type="number" inputMode="numeric" value={nouveau.prixGros}
                  onChange={e => setNouveau(n => ({ ...n, prixGros: e.target.value }))}
                  placeholder="Prix gros" style={inputStyle} />
                <input type="number" inputMode="numeric" value={nouveau.seuilGros}
                  onChange={e => setNouveau(n => ({ ...n, seuilGros: e.target.value }))}
                  placeholder="À partir de (qté)" style={inputStyle} />
              </div>
              <div style={{ fontSize: 11, color: C.muted }}>
                Laissés vides, ces tarifs n'existent pas — ils ne tombent jamais à zéro.
              </div>

              <div style={{ fontSize: 11, color: C.muted, fontWeight: 600, marginTop: 4 }}>Alerte et conditionnement</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6 }}>
                <input type="number" inputMode="numeric" value={nouveau.seuil}
                  onChange={e => setNouveau(n => ({ ...n, seuil: e.target.value }))}
                  placeholder="Alerte (déf. 2)" style={inputStyle} />
                <input type="number" inputMode="numeric" value={nouveau.carton}
                  onChange={e => setNouveau(n => ({ ...n, carton: e.target.value }))}
                  placeholder="Unités/carton" style={inputStyle} />
                <input type="number" inputMode="numeric" value={nouveau.frais}
                  onChange={e => setNouveau(n => ({ ...n, frais: e.target.value }))}
                  placeholder="Frais/unité" style={inputStyle} />
              </div>

              <div style={{ fontSize: 11, color: C.muted, fontWeight: 600, marginTop: 4 }}>Identification</div>
              <input value={nouveau.codeBarre} onChange={e => setNouveau(n => ({ ...n, codeBarre: e.target.value }))}
                placeholder="Code-barres" style={inputStyle} />
              <input value={nouveau.refOem} onChange={e => setNouveau(n => ({ ...n, refOem: e.target.value }))}
                placeholder="Référence OEM" style={inputStyle} />
              <input value={nouveau.compat} onChange={e => setNouveau(n => ({ ...n, compat: e.target.value }))}
                placeholder="Compatibilité (ex: APSONIC AP125, HAOJUE HJ125)" style={inputStyle} />

              <div style={{ fontSize: 11, color: C.muted, fontWeight: 600, marginTop: 4 }}>Provenance</div>
              <select value={nouveau.fournisseurId}
                onChange={e => setNouveau(n => ({ ...n, fournisseurId: e.target.value }))}
                style={inputStyle}>
                <option value="">— Fournisseur inconnu —</option>
                {fournisseurs.map(f => <option key={f.id} value={f.id}>{f.nom}</option>)}
              </select>
              {tranches.length > 0 && (
                <select value={nouveau.trancheId}
                  onChange={e => setNouveau(n => ({ ...n, trancheId: e.target.value }))}
                  style={inputStyle}>
                  <option value="">— Aucune tranche de prix —</option>
                  {tranches.map(t => <option key={t.id} value={t.id}>{t.nom}</option>)}
                </select>
              )}

              <div style={{ fontSize: 11, color: C.muted, fontWeight: 600, marginTop: 4 }}>Photo</div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div style={{ width: 48, height: 48, borderRadius: 8, background: "var(--surface2)", border: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", flexShrink: 0 }}>
                  {nouveau.photo
                    ? <img src={nouveau.photo} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                    : <span style={{ color: C.muted, display: "flex" }}><Icone nom="stock" taille={20} /></span>}
                </div>
                <div style={{ display: "flex", gap: 6, flex: 1, minWidth: 0 }}>
                  {/* L'appareil photo INTÉGRÉ, le même que la fiche : on ne
                      sort pas de l'application, donc Android n'a rien à tuer. */}
                  <button type="button" onClick={() => { setPhotoVers("creation"); setCameraOuverte(true); }}
                    style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 5, flex: 1, minWidth: 0, padding: "10px 0", background: C.blue + "18", color: C.blue, border: "none", borderRadius: R.petit, fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                    <Icone nom="photo" taille={14} />Appareil photo
                  </button>
                  <button type="button" onClick={() => { setPhotoVers("creation"); refGalerie.current?.click(); }}
                    style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 5, flex: 1, minWidth: 0, padding: "10px 0", background: C.surface2, color: C.text, border: `1px solid ${C.border}`, borderRadius: R.petit, fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                    <Icone nom="stock" taille={14} />Galerie
                  </button>
                </div>
                {nouveau.photo && (
                  <button type="button" onClick={() => setNouveau(x => ({ ...x, photo: "", photo_min: "" }))}
                    style={{ padding: "9px 12px", background: C.red + "18", color: C.red, border: `1px solid ${C.red}44`, borderRadius: 8, fontSize: 12, cursor: "pointer" }}>Retirer</button>
                )}
              </div>
            </div>
          )}

          <div style={{ display: "flex", gap: 6 }}>
            <button onClick={() => { setCreation(false); setDetailsOuverts(false); }}
              style={{ padding: "10px 14px", background: C.surface2, color: C.muted, border: `1px solid ${C.border}`, borderRadius: 8, cursor: "pointer", fontSize: 13 }}>Annuler</button>
            <button onClick={creerProduit} disabled={sauvegarde}
              style={{ flex: 1, padding: 10, background: sauvegarde ? C.muted : C.green, color: C.bg, border: "none", borderRadius: 8, fontWeight: "bold", fontSize: 14, cursor: "pointer" }}>
              {sauvegarde ? "..." : "Créer le produit"}
            </button>
          </div>
        </div>
      )}

      {peutModifier && (
        <button onClick={() => setImportOuvert(true)}
          style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, width: "100%", padding: 12, marginBottom: 10, background: C.green + "18", color: C.green, border: "none", borderRadius: R.bouton, fontWeight: 600, fontSize: 13, cursor: "pointer" }}>
          <Icone nom="entrees" taille={16} />Importer depuis Excel / CSV
        </button>
      )}

      {/* L'EXPORT DU STOCK — 23 déc. 2026, demandé par le patron :
          « dans les stocks, on doit pouvoir exporter l'information du
          stock comme un fichier Excel ».

          ON EXPORTE CE QUI EST AFFICHÉ (`produitsFiltres`), pas tout le stock.
          Le commerçant qui a cherché « frein » et tapé Exporter attend
          les freins. Lui donner les 3 719 articles serait le trahir en
          silence — et c'est le genre de fichier qu'on n'ouvre jamais
          pour vérifier.

          LE BOUTON EST VISIBLE PAR TOUT LE MONDE, mais ce qu'il écrit
          dépend de `voirPrixAchat` : un vendeur obtient le stock et les
          prix de vente, jamais le prix d'achat ni la marge. Voir
          exportStock.js — c'est le point sensible de ce chantier. */}
      <button onClick={() => {
        const n = exporterStockExcel(produitsFiltres, { boutique, voirPrixAchat });
        /* ON DIT COMBIEN DE LIGNES. « ✅ Exporté » ne confirme rien : le
           commerçant ne saurait pas si son fichier est complet. */
        onStatut && onStatut(n === 0
          ? "⚠️ Aucun article à exporter : ton filtre ne laisse rien passer."
          : `✅ ${n} article(s) exportés${voirPrixAchat ? " (prix d'achat compris)" : ""}.`);
      }}
        style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, width: "100%", padding: 12, marginBottom: 10, background: C.blue + "18", color: C.blue, border: "none", borderRadius: R.bouton, fontWeight: 600, fontSize: 13, cursor: "pointer" }}>
        <Icone nom="sorties" taille={16} />Exporter vers Excel
      </button>

      {onTransfer && (
        <button onClick={onTransfer}
          style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, width: "100%", padding: 12, marginBottom: 10, background: C.blue + "18", color: C.blue, border: "none", borderRadius: R.bouton, fontWeight: 600, fontSize: 13, cursor: "pointer" }}>
          <Icone nom="transferts" taille={16} />{t("transferer_stock")}
        </button>
      )}

      <div style={{ marginBottom: 8, position: "relative" }}>
        <span style={{ position: "absolute", left: 13, top: "50%", transform: "translateY(-50%)", color: C.muted, display: "flex", pointerEvents: "none" }}>
          <Icone nom="recherche" taille={16} />
        </span>
        <input type="text" placeholder={t("rechercher_produit")}
          value={recherche} onChange={e => setRecherche(e.target.value)}
          style={{ width: "100%", padding: "11px 14px 11px 38px", background: C.surface, border: `1px solid ${C.border}`, borderRadius: R.champ, color: C.text, fontSize: 13, boxSizing: "border-box" }} />
      </div>

      {/* TRI */}
      <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 6, marginBottom: 6 }}>
        <span style={{ fontSize: 11, color: C.muted, alignSelf: "center", flexShrink: 0 }}>Trier :</span>
        {TRIS.map(o => (
          <button key={o.id} onClick={() => setTri(o.id)}
            style={{ flexShrink: 0, padding: "5px 10px", borderRadius: 14, fontSize: 11, fontWeight: "bold", cursor: "pointer", whiteSpace: "nowrap",
              border: `1px solid ${tri === o.id ? C.green : C.border}`, background: tri === o.id ? C.green + "22" : "transparent", color: tri === o.id ? C.green : C.muted }}>
            {o.label}
          </button>
        ))}
      </div>

      {/* FILTRE MARQUE (avec le nombre d'articles) */}
      {marques.length > 0 && (
        <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 6, marginBottom: 6, alignItems: "center" }}>
          <span style={{ fontSize: 11, color: C.muted, flexShrink: 0 }}>Marque :</span>
          {[["toutes", `Toutes (${produits.length})`], ...marques.map(([m, n]) => [m, `${m} (${n})`]), ["_sans", "Sans marque"]].map(([id, label]) => (
            <button key={id} onClick={() => setMarque(id)}
              style={{ flexShrink: 0, padding: "5px 10px", borderRadius: 14, fontSize: 11, fontWeight: "bold", cursor: "pointer", whiteSpace: "nowrap",
                border: `1px solid ${marque === id ? C.purple : C.border}`, background: marque === id ? C.purple + "22" : "transparent", color: marque === id ? C.purple : C.muted }}>
              {label}
            </button>
          ))}
        </div>
      )}

      {/* FILTRE CATÉGORIE */}
      {categories.length > 0 && (
        <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 6, marginBottom: 12 }}>
          {[{ id: "toutes", l: "Toutes" }, ...categories.map(c => ({ id: c, l: c })), { id: "_sans", l: "Sans catégorie" }].map(o => (
            <button key={o.id} onClick={() => setCategorie(o.id)}
              style={{ flexShrink: 0, padding: "5px 10px", borderRadius: 14, fontSize: 11, fontWeight: "bold", cursor: "pointer", whiteSpace: "nowrap",
                border: `1px solid ${categorie === o.id ? C.blue : C.border}`, background: categorie === o.id ? C.blue + "22" : "transparent", color: categorie === o.id ? C.blue : C.muted }}>
              {o.l}
            </button>
          ))}
        </div>
      )}

      {/* TOUCHER UN CHIFFRE MONTRE CES ARTICLES-LÀ.

          « ARTICLES » remet tout : c'est la sortie, et elle doit être là
          où le doigt est déjà. Retoucher la tuile active relâche aussi le
          filtre — sinon un commerçant qui a touché « RUPTURE » par
          curiosité cherche comment revenir en arrière.

          LE FILTRE D'ÉTAT NE TOUCHE PAS AUX AUTRES. Marque, catégorie et
          recherche restent posés : « rupture » + « SONLINK » donne ce qui
          est fini chez cette marque, et c'est le croisement qui sert au
          moment de commander. */}
      <BandeCompteurs
        tuiles={[
          { libelle: "ARTICLES", valeur: produits.length, couleur: C.text,
            onClick: () => setEtat("tous"), actif: etat === "tous" },
          { libelle: "DISPONIBLES", valeur: parts.dispo, couleur: parts.dispo > 0 ? C.positif : C.muted,
            onClick: () => setEtat(etat === "dispo" ? "tous" : "dispo"), actif: etat === "dispo" },
          /* LE MOT VIENT DES TRADUCTIONS, PAS D'ICI.

             Cette tuile disait « À RECOMMANDER » alors que le patron
             avait demandé « À commander » le 24 déc. 2026 : le
             renommage avait été fait dans traductions.js, et cette
             tuile écrivait son texte en dur — elle est passée à côté.
             En lisant la traduction, elle ne peut plus diverger. */
          { libelle: t("reassort").toUpperCase(), valeur: etatStock.alerte, couleur: etatStock.alerte > 0 ? C.orange : C.green,
            onClick: () => setEtat(etat === "alerte" ? "tous" : "alerte"), actif: etat === "alerte" },
          { libelle: "RUPTURE", valeur: etatStock.rupture, couleur: etatStock.rupture > 0 ? C.red : C.green,
            onClick: () => setEtat(etat === "rupture" ? "tous" : "rupture"), actif: etat === "rupture" },
        ]}
        montant={fmt(margeStock.vente)}
        libelleMontant="Valeur de vente du stock"
        couleurMontant={C.text}
        /* Quatre tuiles aux noms longs : à 72 px elles tiennent sur une
           ligne en coupant les mots en deux. À 120 elles passent à deux
           par ligne sur un téléphone, et chaque nom reste entier. */
        largeurMin={120} />

      {/* LA PROPORTION, PAS SEULEMENT LES NOMBRES — 22 déc. 2026.

          Les compteurs juste au-dessus donnent « 187 en rupture ». Mais
          187 sur 2724 articles n'est pas la même nouvelle que 187 sur
          300 : dans un cas c'est 7 %, dans l'autre c'est plus de la
          moitié du magasin. Le nombre seul ne permet pas de faire la
          différence, et c'est la différence qui dit s'il faut courir.

          UNE BARRE PLUTÔT QU'UN ANNEAU : sur un téléphone tenu d'une
          main, une barre pleine largeur se lit mieux qu'un disque, et
          les proportions s'y comparent à l'œil sans effort. */}
      {parts.total > 0 && (
        <div style={{ ...styleCarte(), padding: 12, marginBottom: 10 }}>
          <div style={{ display: "flex", height: 12, borderRadius: 6, overflow: "hidden",
            background: C.border, marginBottom: 9 }}>
            {parts.dispo > 0 && <div style={{ width: `${(parts.dispo / parts.total) * 100}%`, background: C.positif }} />}
            {parts.alerte > 0 && <div style={{ width: `${(parts.alerte / parts.total) * 100}%`, background: C.orange }} />}
            {parts.rupture > 0 && <div style={{ width: `${(parts.rupture / parts.total) * 100}%`, background: C.red }} />}
          </div>
          {parts.parts.map((x, i) => (
            <div key={x.nom} style={{ display: "flex", justifyContent: "space-between",
              fontSize: 12, padding: "3px 0" }}>
              <span>
                <span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 3,
                  marginRight: 7, background: [C.positif, C.orange, C.red][i] || C.muted }} />
                {x.nom}
              </span>
              <span style={{ color: C.muted }}>{x.valeur} · {x.pct} %</span>
            </div>
          ))}
        </div>
      )}

      {/* LA MARGE : le prix d'achat sort d'ici, donc la permission commande. */}
      {voirPrixAchat && margeStock.achat > 0 && (
        <div style={{ ...styleCarte(), padding: 12, marginBottom: 10 }}>
          <div style={{ color: C.muted, fontWeight: "bold", fontSize: 11, marginBottom: 8 }}>
            <Icone nom="argent" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />SI JE VENDS TOUT CE QUI EST LÀ
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4 }}>
            <span style={{ color: C.muted }}>Ce que le stock m'a coûté (transport compris)</span>
            <span>{fmt(margeStock.achat)}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 6 }}>
            <span style={{ color: C.muted }}>Ce qu'il rapportera</span>
            <span>{fmt(margeStock.vente)}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", paddingTop: 6, borderTop: `1px solid ${C.border}`, fontSize: 13 }}>
            <strong>Bénéfice</strong>
            <strong style={{ color: margeStock.marge > 0 ? C.green : C.red }}>{fmt(margeStock.marge)}</strong>
          </div>
        </div>
      )}

      <div style={{ ...styleCarte(), padding: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <div style={{ color: C.muted, fontWeight: "bold", fontSize: 11 }}><Icone nom="stock" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />CATALOGUE ({produitsFiltres.length} articles)</div>
        </div>

        {/* Deux vides différents, donc deux actions différentes :
            un catalogue jamais rempli (le premier jour de la boutique) et une
            recherche qui ne donne rien. Les confondre, c'est proposer
            « Importer » à quelqu'un qui a juste mal tapé un nom. */}
        {produitsFiltres.length === 0 && (
          produits.length === 0 ? (
            <EtatVide
              icone="stock"
              titre="Ton catalogue est vide"
              detail="Importe la liste de tes articles depuis un fichier Excel ou CSV — c'est le plus rapide pour démarrer."
              action={peutModifier ? () => setImportOuvert(true) : null}
              libelleAction={peutModifier ? "Importer depuis Excel / CSV" : null}
            />
          ) : (
            /* CE BOUTON DOIT TOUT RELÂCHER, LE FILTRE D'ÉTAT COMPRIS.

               Sans setEtat ici, le commerçant touche « RUPTURE » sur un
               stock sain, lit « aucun article ne correspond », touche
               « effacer les filtres »… et la liste reste vide. Il
               conclurait que son catalogue a disparu. */
            <EtatVide
              compact
              icone="recherche"
              titre="Aucun article ne correspond"
              detail={etat === "tous"
                ? "Essaie un autre nom, ou enlève les filtres de marque et de catégorie."
                : `Aucun article dans cet état avec les filtres posés. Touche « ARTICLES » pour tout revoir.`}
              action={() => { setRecherche(""); setMarque("toutes"); setCategorie("toutes"); setEtat("tous"); }}
              libelleAction="Effacer la recherche et les filtres"
            />
          )
        )}

        {produitsFiltres.slice(0, limite).map(p => (
          <div key={p.id} style={{ padding: "12px 0", borderBottom: `1px solid ${C.border}` }}>
            {editId === p.id ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <input value={editData.nom} onChange={e => setEditData(d => ({ ...d, nom: e.target.value }))}
                  style={inputStyle} placeholder="Nom" />
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                  <input value={editData.marque} onChange={e => setEditData(d => ({ ...d, marque: e.target.value }))}
                    style={inputStyle} placeholder="Marque (ex: APSONIC)" list="marques-stock" />
                  <input value={editData.categorie} onChange={e => setEditData(d => ({ ...d, categorie: e.target.value }))}
                    style={inputStyle} placeholder="Catégorie (ex: Freinage)" list="cats-stock" />
                </div>
                <datalist id="cats-stock">{categories.map(c => <option key={c} value={c} />)}</datalist>
                <datalist id="marques-stock">{marques.map(([m]) => <option key={m} value={m} />)}</datalist>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6 }}>
                  <input type="number" value={editData.prixAchat} onChange={e => setEditData(d => ({ ...d, prixAchat: e.target.value }))}
                    style={inputStyle} placeholder="Achat" />
                  <input type="number" value={editData.prixVente} onChange={e => setEditData(d => ({ ...d, prixVente: e.target.value }))}
                    style={inputStyle} placeholder="Vente" />
                  <input type="number" value={editData.stock} onChange={e => setEditData(d => ({ ...d, stock: e.target.value }))}
                    style={inputStyle} placeholder="Stock" />
                </div>
                {/* Photo de l'article (catalogue + pub) */}
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <div style={{ width: 48, height: 48, borderRadius: 8, background: "var(--surface2)", border: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", flexShrink: 0 }}>
                    {editData.photo
                      ? <img src={editData.photo} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                      : <span style={{ color: C.muted, display: "flex" }}><Icone nom="stock" taille={20} /></span>}
                  </div>
                  {/* DEUX BOUTONS, PAS UN.

                      Signalé le 14 décembre 2026 : un commerçant n'arrivait
                      pas à atteindre son appareil photo depuis cet écran.
                      Il y avait un seul bouton, et c'était un `<label>`
                      enveloppant un `<input type="file">` caché en
                      `display: none`. Deux défauts cumulés :

                      · dans une PWA installée sur Android, le clic sur un
                        label n'ouvre pas de façon fiable un champ caché en
                        `display: none` — le reste de l'application utilise
                        une référence et un `.click()`, qui lui marche ;
                      · `accept="image/*"` seul laisse le téléphone décider
                        s'il propose l'appareil photo. Selon la marque et
                        les applications installées, il ouvre directement la
                        galerie et la caméra n'apparaît jamais.

                      `capture="environment"` avait été la réponse : il lance
                      la caméra arrière sans passer par un menu.

                      CETTE RÉPONSE EST TOMBÉE LE 27 DÉCEMBRE 2026. Sur le
                      téléphone d'un client, sous Android : « ça rouvre
                      l'application et puis ça prend pas. » `capture` ne
                      prend pas de photo — il lance l'APPLICATION appareil
                      photo du téléphone. Gollam passe à l'arrière-plan, et
                      Android le tue pour récupérer la mémoire que réclame
                      la caméra. Au retour, la PWA redémarre à vide : la
                      photo n'a nulle part où revenir.

                      Le bouton ouvre désormais l'appareil photo INTÉGRÉ
                      (PhotoCamera) : on ne sort plus de l'application, donc
                      il n'y a plus rien à tuer. La galerie reste à côté,
                      inchangée — son sélecteur est léger et n'a jamais
                      posé de problème. */}
                  <div style={{ display: "flex", gap: 6, flex: 1, minWidth: 0 }}>
                    <input ref={refGalerie} type="file" accept="image/*"
                      style={{ display: "none" }} onChange={recevoirPhoto} />
                    <button type="button" onClick={() => { setPhotoVers("edition"); setCameraOuverte(true); }}
                      style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 5, flex: 1, minWidth: 0, padding: "10px 0", background: C.blue + "18", color: C.blue, border: "none", borderRadius: R.petit, fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                      <Icone nom="photo" taille={14} />Appareil photo
                    </button>
                    <button type="button" onClick={() => { setPhotoVers("edition"); refGalerie.current?.click(); }}
                      style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 5, flex: 1, minWidth: 0, padding: "10px 0", background: C.surface2, color: C.text, border: `1px solid ${C.border}`, borderRadius: R.petit, fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                      <Icone nom="stock" taille={14} />Galerie
                    </button>
                  </div>
                  {editData.photo && (
                    <button type="button" onClick={() => setEditData(x => ({ ...x, photo: "" }))}
                      style={{ padding: "9px 12px", background: C.red + "18", color: C.red, border: `1px solid ${C.red}44`, borderRadius: 8, fontSize: 12, cursor: "pointer" }}>Retirer</button>
                  )}
                </div>
                {/* Nom dit à voix haute : pour qui ne lit pas (et pour aller vite) */}
                <div style={{ background: "var(--surface2)", border: "1px solid var(--border)", borderRadius: 12, padding: 8 }}>
                  <EtiquetteVocale valeur={editData.voix || ""}
                    onChange={(v) => setEditData(d => ({ ...d, voix: v }))}
                    onStatut={onStatut} />
                </div>
                {/* Tarifs gros (facultatif) */}
                <div style={{ background: "var(--surface2)", border: "1px solid var(--border)", borderRadius: 12, padding: 8 }}>
                  <div style={{ fontSize: 11, color: C.muted, fontWeight: "bold", letterSpacing: 0.5, marginBottom: 6 }}><Icone nom="argent" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />TARIFS GROS (facultatif)</div>

                  {/* LA TRANCHE AVANT LES PRIX, ET CE N'EST PAS UN DÉTAIL.

                      C'est le chemin qu'on veut voir pris : régler une fois
                      pour tout le stock. Les deux champs en dessous restent
                      pour l'exception — l'article dont le prix de gros a été
                      négocié à part. Mettre la tranche en dessous en aurait
                      fait une option qu'on ne trouve jamais.

                      Un prix écrit ici GAGNE sur la tranche : c'est dit à
                      l'écran, parce que sinon le patron remplit les deux et
                      ne comprend pas lequel s'applique. */}
                  {tranches.length > 0 && (
                    <div style={{ marginBottom: 8 }}>
                      <select value={editData.trancheId || ""} aria-label="Tranche de prix de l'article"
                        onChange={e => setEditData(d => ({ ...d, trancheId: e.target.value }))}
                        style={{ ...inputStyle, width: "100%" }}>
                        <option value="">
                          {tranches.find(t => t.par_defaut)
                            ? `Tranche par défaut (${tranches.find(t => t.par_defaut).nom})`
                            : "Aucune tranche"}
                        </option>
                        {tranches.map(t => (
                          <option key={t.id} value={t.id}>{t.nom}</option>
                        ))}
                      </select>
                      {(editData.prixDemiGros || editData.prixGros) ? (
                        <div style={{ fontSize: 11, color: C.yellow, marginTop: 4 }}>
                          <Icone nom="alerte" taille={12} style={{ verticalAlign: -2, marginRight: 4 }} />
                          Les prix écrits ci-dessous passent avant la tranche.
                        </div>
                      ) : null}
                    </div>
                  )}
                  <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 6, marginBottom: 6 }}>
                    <input type="number" value={editData.prixDemiGros} onChange={e => setEditData(d => ({ ...d, prixDemiGros: e.target.value }))}
                      style={inputStyle} placeholder="Prix demi-gros" />
                    <input type="number" value={editData.seuilDemiGros} onChange={e => setEditData(d => ({ ...d, seuilDemiGros: e.target.value }))}
                      style={inputStyle} placeholder="dès … u" title="Quantité à partir de laquelle le prix demi-gros s'applique" />
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 6 }}>
                    <input type="number" value={editData.prixGros} onChange={e => setEditData(d => ({ ...d, prixGros: e.target.value }))}
                      style={inputStyle} placeholder="Prix gros" />
                    <input type="number" value={editData.seuilGros} onChange={e => setEditData(d => ({ ...d, seuilGros: e.target.value }))}
                      style={inputStyle} placeholder="dès … u" title="Quantité à partir de laquelle le prix gros s'applique (souvent le carton)" />
                  </div>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1.4fr", gap: 6 }}>
                  <input type="number" value={editData.seuil} onChange={e => setEditData(d => ({ ...d, seuil: e.target.value }))}
                    style={inputStyle} placeholder="Seuil alerte" title="Alerte de réassort quand le stock atteint ce niveau" />
                  <select value={editData.fournisseurId} onChange={e => setEditData(d => ({ ...d, fournisseurId: e.target.value }))}
                    style={inputStyle}>
                    <option value="">— Fournisseur —</option>
                    {fournisseurs.map(f => <option key={f.id} value={f.id}>{f.nom}</option>)}
                  </select>
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <input value={editData.codeBarre} onChange={e => setEditData(d => ({ ...d, codeBarre: e.target.value }))}
                    style={{ ...inputStyle, flex: 1 }} placeholder="Code-barres" />
                  <button type="button" onClick={() => setScanOuvert(true)} title="Scanner le code-barres"
                    style={{ flexShrink: 0, width: 42, background: C.blue + "22", color: C.blue, border: `1px solid ${C.blue}44`, borderRadius: 6, fontSize: 16, cursor: "pointer" }}><Icone nom="photo" taille={16} /></button>
                </div>
                <input value={editData.refOem} onChange={e => setEditData(d => ({ ...d, refOem: e.target.value }))}
                  style={inputStyle} placeholder="Référence OEM (ex: 90915-YZZD4)" />
                <input value={editData.compat} onChange={e => setEditData(d => ({ ...d, compat: e.target.value }))}
                  style={inputStyle} placeholder="Compatibilité (ex: Toyota Hilux 2010-2015)" />
                <input type="number" value={editData.frais} onChange={e => setEditData(d => ({ ...d, frais: e.target.value }))}
                  style={inputStyle} placeholder="Frais/unité (transport, douane)" />
                <input type="number" min="1" value={editData.carton} onChange={e => setEditData(d => ({ ...d, carton: e.target.value }))}
                  style={inputStyle} placeholder="Pièces par carton (1 = aucun)" />
                <div style={{ display: "flex", gap: 6 }}>
                  <button onClick={saveEdit} disabled={sauvegarde}
                    style={{ flex: 1, padding: "8px 0", background: C.green, color: "#FFFFFF", border: "none", borderRadius: R.petit, fontWeight: 600, cursor: "pointer", fontSize: 12 }}>
                    {sauvegarde ? "..." : "Sauvegarder"}
                  </button>
                  <button onClick={() => setEditId(null)}
                    style={{ padding: "6px 12px", background: C.surface2, color: C.muted, border: `1px solid ${C.border}`, borderRadius: 6, cursor: "pointer", fontSize: 12 }}>
                    Annuler
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                {photoDe(p) && (
                  <img src={vignetteDe(p)} alt={`Photo de ${p.nom}`} style={{ width: 44, height: 44, borderRadius: 8, objectFit: "cover", border: `1px solid ${C.border}`, flexShrink: 0 }} />
                )}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: "bold", color: C.text, fontSize: 13 }}>
                    {p.nom}
                    {p.marque && <span style={{ marginLeft: 6, fontSize: 11, fontWeight: "bold", color: C.purple, background: C.purple + "18", border: `1px solid ${C.purple}33`, borderRadius: 8, padding: "1px 6px" }}>{p.marque}</span>}
                    {p.categorie && <span style={{ marginLeft: 6, fontSize: 11, fontWeight: "bold", color: C.blue, background: C.blue + "18", border: `1px solid ${C.blue}33`, borderRadius: 8, padding: "1px 6px" }}>{p.categorie}</span>}
                  </div>
                  <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>
                    {voirPrixAchat && <>Achat : {fmt(p.prix_achat)} · </>}Vente : {fmt(p.prix_vente)}
                  </div>
                  {((p.prix_demi_gros || 0) > 0 || (p.prix_gros || 0) > 0) && (
                    <div style={{ fontSize: 11, color: C.green, marginTop: 1 }}>
                      {(p.prix_demi_gros || 0) > 0 && <>½gros {fmt(p.prix_demi_gros)} dès {p.seuil_demi_gros || 3}u</>}
                      {(p.prix_demi_gros || 0) > 0 && (p.prix_gros || 0) > 0 && " · "}
                      {(p.prix_gros || 0) > 0 && <>gros {fmt(p.prix_gros)} dès {p.seuil_gros || "?"}u</>}
                    </div>
                  )}
                  {voirPrixAchat && (
                    <div style={{ fontSize: 11, color: C.yellow, marginTop: 1 }}>
                      Marge nette : +{fmt((p.prix_vente || 0) - (p.prix_achat || 0) - (p.frais_unitaire || 0))}/u
                      {p.frais_unitaire > 0 && <span style={{ color: C.muted }}> (frais {fmt(p.frais_unitaire)})</span>}
                    </div>
                  )}
                  {p.reference_oem && <div style={{ fontSize: 11, color: C.blue, marginTop: 1 }}>réf. {p.reference_oem}</div>}
                  {p.compatibilite && <div style={{ fontSize: 11, color: C.muted, marginTop: 1 }}>compatible : {p.compatibilite}</div>}
                  {p.unites_par_carton > 1 && <div style={{ fontSize: 11, color: C.muted, marginTop: 1 }}><Icone nom="stock" taille={14} style={{ verticalAlign: -2, marginRight: 6 }} />{p.unites_par_carton} pièces/carton</div>}
                  <Dormance produit={p} />
                </div>
                <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 }}>
                  <span style={{
                    background: ((p.stock || 0) <= 2 ? C.red : (p.stock || 0) <= 5 ? C.yellow : C.green) + "22",
                    color: (p.stock || 0) <= 2 ? C.red : (p.stock || 0) <= 5 ? C.yellow : C.green,
                    border: `1px solid ${((p.stock || 0) <= 2 ? C.red : (p.stock || 0) <= 5 ? C.yellow : C.green)}55`,
                    borderRadius: 12, padding: "2px 8px", fontSize: 11, fontWeight: "bold"
                  }}>
                    {p.stock || 0} u
                  </span>
                  {/* SON PASSÉ — visible par tout le monde, vendeur compris.
                      Lire l'historique d'un article n'est pas le modifier, et
                      c'est le vendeur qui est devant l'étagère quand la
                      question se pose. */}
                  <button onClick={() => setFicheId(p.id)}
                    aria-label={`Voir le passé de ${p.nom}`} title="Tout ce qui est arrivé à cet article"
                    style={{ background: C.surface2, color: C.muted, border: `1px solid ${C.border}`, padding: "8px 12px", borderRadius: 8, fontSize: 14, cursor: "pointer" }}><Icone nom="historique" taille={16} /></button>
                  {peutModifier && <div style={{ display: "flex", gap: 4 }}>
                    <button onClick={() => photoDe(p) ? partagerPubArticle({ ...p, photo: photoDe(p) }, boutique, onStatut) : (onStatut && onStatut("Ajoute d'abord une photo à l'article (crayon) pour créer sa pub."))}
                      aria-label="Créer la pub" title="Créer le visuel publicitaire de cet article"
                      style={{ background: "#25D36618", color: "#25D366", border: "1px solid #25D36644", padding: "8px 12px", borderRadius: 8, fontSize: 14, cursor: "pointer" }}><Icone nom="pub" taille={16} /></button>
                    <button onClick={() => startEdit(p)} aria-label="Modifier"
                      style={{ background: C.blue + "22", color: C.blue, border: `1px solid ${C.blue}44`, padding: "8px 12px", borderRadius: 8, fontSize: 14, cursor: "pointer" }}><Icone nom="modifier" taille={16} /></button>
                    <button onClick={() => supprimerProduit(p.id)} aria-label="Supprimer"
                      style={{ background: C.red + "22", color: C.red, border: `1px solid ${C.red}44`, padding: "8px 12px", borderRadius: 8, fontSize: 14, cursor: "pointer" }}><Icone nom="supprimer" taille={16} /></button>
                  </div>}
                </div>
              </div>
            )}
          </div>
        ))}

        {produitsFiltres.length > limite && (
          <button onClick={() => setLimite(l => l + PAR_PAGE)}
            style={{ width: "100%", marginTop: 12, padding: 12, minHeight: 44, background: "transparent",
              color: C.muted, border: `1px dashed ${C.border}`, borderRadius: 12, fontSize: 13, cursor: "pointer" }}>
            Afficher {Math.min(PAR_PAGE, produitsFiltres.length - limite)} de plus
            ({produitsFiltres.length - limite} restants)
          </button>
        )}
      </div>
    </div>
  );
}

/* L'état de départ du formulaire de création. Les clés sont celles de
   la fiche de modification : deux écrans qui nomment différemment la
   même colonne finissent par en écrire deux versions. */
const NOUVEAU_VIDE = {
  nom: "", marque: "", categorie: "", prixAchat: "", prixVente: "", stock: "",
  seuil: "", fournisseurId: "", codeBarre: "", refOem: "", compat: "",
  frais: "", carton: "", prixDemiGros: "", prixGros: "",
  seuilDemiGros: "", seuilGros: "", trancheId: "",
  photo: "", photo_min: "",
};

const inputStyle = {
  padding: "8px 10px",
  background: "var(--surface2)",
  border: "1px solid var(--border)",
  borderRadius: 12,
  color: "var(--text)",
  fontSize: 12,
  width: "100%",
  boxSizing: "border-box"
};
