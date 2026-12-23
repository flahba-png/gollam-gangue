import { useState, useMemo, useRef, useEffect } from "react";
import { C, fmt } from "../theme";
import { Icone } from "../icones";
import MicroRecherche from "./MicroRecherche";
import { meilleursNoms } from "../vocal";
import { grouperProduits, filtrerGroupes, vignetteDeGroupe, famillesDe, garderFamille, marquesDe, garderMarque } from "../catalogue";
import { useEcoute } from "../useEcoute";
import { useCouche } from "../couches";

/* LE GRAND ÉCRAN POUR CHOISIR SES ARTICLES.

   Avant, on choisissait dans un petit menu sous le champ de recherche. Ce
   menu est bridé en hauteur : pour y montrer plus de trois articles, il
   fallait serrer les photos — environ 94 px de côté. Or ces photos
   existent POUR LE COMMERÇANT QUI NE LIT PAS : à cette taille il
   reconnaît un casque d'un pneu, mais pas deux pneus de tailles
   différentes. C'est précisément là qu'il a besoin d'aide.

   En plein écran, la contrainte disparaît : les photos passent à environ
   160 px et on en voit quand même quatre d'un coup. On n'arbitre plus
   entre « grandes photos » et « beaucoup d'articles ».

   LE PANIER RESTE EN BAS parce qu'une vente fait rarement un seul
   article. On touche trois articles de suite, la barre compte au fur et à
   mesure, et on ne ferme qu'une fois — au lieu d'un aller-retour par
   article. Choix du patron le 18 décembre 2026.

   Cet écran N'ENREGISTRE RIEN et ne connaît ni prix de vente négocié, ni
   remise, ni crédit : il ne fait que désigner des articles. Tout le reste
   — quantité, prix, paiement — se règle dans le panier de l'écran de
   saisie, qui est seul à savoir enregistrer une vente. */
export default function CatalogueArticles({
  produits = [], vignettes = {}, avecVoix, chargerVoix, panier = [], onAjouter, onFermer,
}) {
  /* AGRANDIR LA PHOTO — 23 déc. 2026.

     La vignette est passée à 52 px pour raccourcir la carte. Le patron a
     posé la bonne question : « comme ça, on doit pouvoir visualiser
     l'article ou bien ». Oui — sinon on a échangé une liste trop longue
     contre une liste où l'on n'identifie plus rien.

     ON AGRANDIT LA VIGNETTE, ON NE VA PAS CHERCHER LA PHOTO PLEINE.
     La vignette fait 320 px (VIGNETTE_PX dans Stock.jsx) : affichée à
     300 px sur un téléphone, elle est nette. Aller chercher la photo
     d'origine coûterait une requête et quelques centaines de kilo-octets
     à chaque hésitation — sur une connexion qui se paie au mégaoctet,
     et qui tombe. Comme ça, l'agrandissement marche HORS LIGNE.

     TOUCHER LA PHOTO N'AJOUTE PAS AU PANIER. C'est un geste séparé, comme
     le haut-parleur juste à côté : hésiter sur un article ne doit pas
     l'acheter. */
  const [agrandi, setAgrandi] = useState(null);

  /* LE HAUT-PARLEUR RESTE. Cet écran est fait pour qui ne lit pas : lui
     retirer la possibilité d'entendre le nom de l'article serait exactement
     le mauvais échange. */
  const { aUneVoix, ecouter, joue } = useEcoute(avecVoix, chargerVoix);
  const [q, setQ] = useState("");
  const [famille, setFamille] = useState(""); // "" = toutes
  /* LA MARQUE — 23 déc. 2026, demandé par le patron.

     Dans une boutique de pièces, le client dit « un patin pour CD110 »
     avant de dire « un patin ». La marque et la catégorie SE CUMULENT :
     si choisir une marque effaçait la catégorie, le commerçant
     repartirait de zéro à chaque fois. */
  const [marque, setMarque] = useState(""); // "" = toutes
  const [dit, setDit] = useState("");
  const [nomsVocaux, setNomsVocaux] = useState([]);
  const [msgVocal, setMsgVocal] = useState("");
  const champ = useRef(null);

  /* Le clavier s'ouvre tout seul : celui qui sait taper a déjà commencé,
     et celui qui ne sait pas le referme d'un geste pour voir les photos. */
  useEffect(() => { champ.current && champ.current.focus(); }, []);

  /* FERMER AVEC LE BOUTON RETOUR DU TÉLÉPHONE : PAS NOUS, L'APPLICATION.

     Première version : cet écran empilait lui-même une entrée d'historique
     et reculait d'un cran pour se fermer. C'était faux, et le patron l'a vu
     tout de suite sur son téléphone le 19 déc. 2026 : « on clique sur
     terminer et puis c'est fini, ça revient dans l'accueil » — la vente
     entière disparaissait, panier compris.

     La raison. Gollam gère déjà le geste de retour, dans retour.js : un
     compteur suit exactement le nombre de panneaux ouverts et pose ou retire
     les entrées d'historique lui-même. En empilant une entrée dans son dos,
     puis en reculant, on déclenchait son gestionnaire avec un cran qu'il
     n'attendait pas. Il voyait alors la couche « onglet » comme la plus
     haute ouverte, et faisait ce qu'on lui demande dans ce cas : revenir à
     l'écran précédent, c'est-à-dire l'accueil.

     On ne touche donc plus du tout à l'historique ici. Le catalogue
     s'annonce comme une couche auprès de l'application (voir la prop
     onCouche dans SaisieForm), exactement comme Réglages ou la Recherche,
     et c'est le compteur unique qui s'occupe du retour. Une seule autorité
     sur l'historique : c'est la seule façon qu'il reste juste. */
  /* Il s'inscrit depuis ici, et non chez ceux qui l'ouvrent : la vente et
     la réception de stock s'en trouvent couvertes d'un coup, et un
     troisième écran le serait aussi. Le composant n'existe que lorsqu'il
     est à l'image, d'où le `true`. */
  useCouche("catalogue", true, () => onFermer && onFermer());

  const fermer = () => { onFermer && onFermer(); };

  const groupes = useMemo(() => grouperProduits(produits), [produits]);

  /* LES FAMILLES, POUR TROUVER SANS ÉCRIRE UN MOT.

     C'est le point pour celui qui lit mal : un seul toucher réduit le
     catalogue, sans clavier. Elles viennent de la catégorie déjà
     enregistrée sur les articles — rien de nouveau à saisir. Chez un
     commerçant qui ne l'a jamais remplie, la liste est vide et la rangée
     ne s'affiche pas du tout, plutôt qu'une barre morte. */
  const familles = useMemo(() => famillesDe(groupes), [groupes]);

  /* LES MARQUES PROPOSÉES SUIVENT LA CATÉGORIE CHOISIE.

     Sinon la barre afficherait des marques qui ne donnent plus aucun
     article une fois la catégorie appliquée : on touche, et la grille
     se vide. Un filtre qui mène au vide se lit comme une panne. */
  const marques = useMemo(() => marquesDe(garderFamille(groupes, famille)),
    [groupes, famille]);

  /* UN FILTRE ACTIF NE DOIT JAMAIS DEVENIR INVISIBLE.

     Le piège, trouvé en écrivant le test : on choisit « CD110 », puis
     une catégorie qui ne contient que du CD110. La barre des marques
     n'a plus qu'une entrée, donc elle se cache — et le filtre reste
     actif, sans rien à l'écran pour le dire. Pire : si la catégorie ne
     contient PAS la marque choisie, la grille se vide sans cause
     visible, et le commerçant part chercher l'article dans le magasin.

     Deux réponses, pas une :
     - la marque choisie se remet à « toutes » dès qu'elle n'existe plus
       dans la catégorie ;
     - la barre reste affichée tant qu'une marque est choisie, même
       seule, pour qu'on puisse toujours revenir en arrière. */
  useEffect(() => {
    if (marque && !marques.some(m => m.nom === marque)) setMarque("");
  }, [marque, marques]);

  const retenus = useMemo(
    () => garderMarque(garderFamille(groupes, famille), marque),
    [groupes, famille, marque]);

  /* 200 au lieu des 30 du petit menu : ici on fait défiler, et les images
     ne se chargent qu'en arrivant à l'écran (loading="lazy"). */
  const filtres = useMemo(
    () => filtrerGroupes(retenus, q, nomsVocaux, 200),
    [retenus, q, nomsVocaux]);

  const entendu = (dites) => {
    const noms = groupes.map(g => g.nom || "");
    let meilleur = { dite: dites[0] || "", trouves: [] };
    for (const d of dites) {
      const trouves = meilleursNoms(d, noms);
      if (trouves.length > meilleur.trouves.length ||
         (trouves.length && !meilleur.trouves.length)) meilleur = { dite: d, trouves };
      if (meilleur.trouves.length) break;
    }
    setDit(meilleur.dite);
    setNomsVocaux(meilleur.trouves);
    setQ(""); // parler est l'action la plus récente : elle remplace la frappe
    /* ET ON ROUVRE TOUT LE CATALOGUE. Celui qui dit le nom d'un article
       le veut, où qu'il soit rangé : le laisser dans une famille ouverte
       lui répondrait « rien trouvé » alors que l'article existe. */
    setFamille("");
    setMsgVocal(meilleur.trouves.length ? "" : `Rien trouvé pour « ${meilleur.dite} ».`);
  };

  // Combien de fois cet article est déjà dans le panier.
  const dejaPris = (g) => {
    const ids = g.ids || [g.id];
    return (panier || []).filter(l => ids.includes(l.produitId))
      .reduce((s, l) => s + (l.qte || 0), 0);
  };

  const nbPanier = (panier || []).reduce((s, l) => s + (l.qte || 0), 0);
  const totalPanier = (panier || []).reduce((s, l) => s + (l.qte || 0) * (l.pu || 0), 0);

  return (
    <div style={{
      position: "fixed", inset: 0, zIndex: 900, background: C.bg,
      display: "flex", flexDirection: "column",
    }}>
      {/* BARRE DU HAUT : revenir, chercher, parler. */}
      <div style={{
        /* SOUS L'HEURE ET LA BATTERIE, PAS DEDANS.

           L'app est dessinée bord à bord. Un écran posé en `fixed inset: 0`
           commence donc tout en haut du téléphone — c'est-à-dire derrière la
           barre de statut. Signalé par le patron le 19 déc. 2026 : « la
           recherche se coince en haut à la barre des heures et les batteries
           les réseaux ». Tout le reste de l'app passe déjà par
           --marge-haut / --marge-bas (voir index.css) ; ce nouvel écran avait
           été écrit sans. Même variable, pour que les deux bougent ensemble. */
        display: "flex", alignItems: "center", gap: 9,
        padding: "11px 12px", paddingTop: "calc(11px + var(--marge-haut))",
        borderBottom: `1px solid ${C.border}`, flexShrink: 0,
      }}>
        <button type="button" onClick={fermer} aria-label="Revenir à la saisie"
          style={{ background: "none", border: "none", color: C.muted, cursor: "pointer", padding: "6px 4px" }}>
          <Icone nom="retour" taille={20} />
        </button>
        <input ref={champ} value={q} onChange={e => { setQ(e.target.value); setNomsVocaux([]); setDit(""); setMsgVocal(""); }}
          placeholder="Rechercher un article…" aria-label="Rechercher un article"
          style={{
            flex: 1, minWidth: 0, background: C.surface, border: `1px solid ${C.border}`,
            borderRadius: 9, padding: "10px 11px", color: C.text, fontSize: 14,
          }} />
        <MicroRecherche onTexte={entendu} onStatut={setMsgVocal} />
      </div>

      {familles.length > 0 && (
        <div style={{
          display: "flex", gap: 7, padding: "9px 12px 3px", flexShrink: 0,
          overflowX: "auto", whiteSpace: "nowrap", WebkitOverflowScrolling: "touch",
        }}>
          {[{ nom: "", libelle: "Tous", nb: groupes.length }, ...familles.map(f => ({ ...f, libelle: f.nom }))]
            .map(f => {
              const actif = famille === f.nom;
              return (
                <button key={f.nom || "_tous"} type="button" onClick={() => setFamille(f.nom)}
                  aria-pressed={actif}
                  style={{
                    flexShrink: 0, cursor: "pointer", borderRadius: 999, padding: "7px 13px",
                    fontSize: 12.5, background: actif ? C.green + "22" : C.surface,
                    border: `1px solid ${actif ? C.green : C.border}`,
                    color: actif ? C.green : C.muted,
                  }}>
                  {f.libelle} <b style={{ fontSize: 11, marginLeft: 3, opacity: 0.75 }}>{f.nb}</b>
                </button>
              );
            })}
        </div>
      )}

      {/* LA BARRE DES MARQUES, SOUS CELLE DES CATÉGORIES.

          Elle ne s'affiche que s'il y a au moins DEUX marques : avec une
          seule, le filtre ne filtre rien et ne fait que prendre une
          ligne de l'écran. */}
      {(marques.length > 1 || marque) && (
        <div style={{
          display: "flex", gap: 7, padding: "4px 12px 3px", flexShrink: 0,
          overflowX: "auto", whiteSpace: "nowrap", WebkitOverflowScrolling: "touch",
        }} aria-label="Filtrer par marque">
          {[{ nom: "", libelle: "Toutes marques", nb: null }, ...marques.map(m => ({ ...m, libelle: m.nom }))]
            .map(m => {
              const actif = marque === m.nom;
              return (
                <button key={m.nom || "_toutes"} type="button" onClick={() => setMarque(m.nom)}
                  aria-pressed={actif}
                  style={{
                    flexShrink: 0, cursor: "pointer", borderRadius: 999, padding: "6px 12px",
                    fontSize: 12, background: actif ? C.green + "22" : "transparent",
                    border: `1px dashed ${actif ? C.green : C.border}`,
                    color: actif ? C.green : C.muted,
                  }}>
                  {m.libelle}
                  {m.nb !== null && <b style={{ fontSize: 11, marginLeft: 3, opacity: 0.75 }}>{m.nb}</b>}
                </button>
              );
            })}
        </div>
      )}

      {(dit || msgVocal) && (
        <div style={{ padding: "6px 13px", fontSize: 12, color: msgVocal ? C.yellow : C.muted, flexShrink: 0 }}>
          {msgVocal || `Entendu : « ${dit} »`}
        </div>
      )}

      {/* LES ARTICLES. */}
      {/* Quand le panier est vide il n'y a pas de barre en bas : c'est la
          grille elle-même qui doit s'arrêter avant les boutons du téléphone,
          sinon le dernier rang d'articles est inatteignable. */}
      <div style={{
        flex: 1, overflowY: "auto", WebkitOverflowScrolling: "touch",
        padding: 9, paddingBottom: `calc(9px + ${nbPanier > 0 ? "0px" : "var(--marge-bas)"})`,
      }}>
        {filtres.length === 0 ? (
          <div style={{ color: C.muted, fontSize: 13, fontStyle: "italic", padding: "18px 4px", textAlign: "center" }}>
            {/* LE MESSAGE NOMME CE QUI FILTRE, sinon le commerçant croit
                que son article a disparu du stock. */}
            {marque && famille ? `Aucun article « ${marque} » dans « ${famille} ».`
              : marque ? `Aucun article de la marque « ${marque} » ne correspond.`
              : famille ? `Aucun article dans « ${famille} » ne correspond.`
              : "Aucun article ne correspond."}
          </div>
        ) : (
          /* LA GRILLE S'ADAPTE À LA LARGEUR — 22 déc. 2026.

             Elle était figée à deux colonnes. Sur un téléphone, c'est
             juste. Sur l'écran d'un ordinateur, chaque carte faisait la
             moitié de la fenêtre — et la photo, carrée, suivait.

             `auto-fill` avec un minimum de 160 px donne deux colonnes sur
             un téléphone et une rangée pleine sur un écran large.

             LA LARGEUR NE BOUGE PLUS, C'EST LA HAUTEUR QU'ON COUPE. On a
             d'abord voulu resserrer à trois colonnes de 105 px ; le patron
             a corrigé : « je parle des cartes plus petites, mais pas plus
             petites au niveau que tu crois ». Il avait raison. Rétrécir la
             carte rétrécit le NOM, et ses articles s'appellent « BATTERIE
             PLAQUE CONAR 12V » — sur une colonne étroite, deux voisins
             deviennent indistinguables, et on vend le mauvais.

             C'est la PHOTO qui était trop grosse : pleine largeur, carrée,
             elle faisait à elle seule les deux tiers de la carte. Elle
             passe en vignette à côté du nom. Même largeur, même texte,
             carte trois fois plus courte.

             Cela vaut pour les trois écrans qui partagent ce choix
             d'articles : la vente, le bon de vente, le bon de commande. */
          <div style={{ display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))", gap: 8 }}>
            {filtres.map(g => {
              const img = vignetteDeGroupe(g, vignettes);
              const rupture = (g.stockTotal || 0) <= 0;
              const pris = dejaPris(g);
              return (
                <button key={g.ids ? g.ids[0] : g.id} type="button"
                  onClick={() => onAjouter && onAjouter(g)}
                  aria-label={`Ajouter ${g.nom}`}
                  style={{
                    position: "relative", textAlign: "left", cursor: "pointer",
                    background: C.surface, borderRadius: 10, padding: 7,
                    border: `1px solid ${pris ? C.green : C.border}`,
                  }}>
                  {/* LA VIGNETTE, À CÔTÉ DU NOM ET NON PLUS AU-DESSUS.

                      52 px : assez pour reconnaître un article d'un coup
                      d'œil — ce qui compte pour un vendeur qui lit mal —
                      sans manger la carte. `flexShrink: 0` l'empêche de
                      s'écraser quand le nom est long. */}
                  <div style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
                    {img
                      ? <span role="button" tabIndex={0}
                          aria-label={`Agrandir la photo de ${g.nom}`}
                          onClick={e => { e.stopPropagation(); setAgrandi(g); }}
                          onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); setAgrandi(g); } }}
                          style={{ display: "block", flexShrink: 0, cursor: "zoom-in", position: "relative" }}>
                          <img src={img} alt="" loading="lazy"
                            style={{ width: 52, height: 52, objectFit: "cover", borderRadius: 7,
                              display: "block", flexShrink: 0 }} />
                        </span>
                      : <div style={{
                          width: 52, height: 52, borderRadius: 7, background: C.surface2, flexShrink: 0,
                          display: "flex", alignItems: "center", justifyContent: "center", color: C.muted,
                        }}><Icone nom="photo" taille={20} /></div>}

                  {/* ÉCOUTER LE NOM, sans ajouter l'article au panier. */}
                  {aUneVoix(g) && (
                    <span role="button" tabIndex={0}
                      aria-label={`Écouter le nom de ${g.nom}`}
                      onClick={e => { e.stopPropagation(); ecouter(g); }}
                      onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); ecouter(g); } }}
                      style={{
                        position: "absolute", bottom: 7, left: 7, width: 24, height: 24,
                        borderRadius: 12, background: "#000000AA",
                        color: joue ? C.green : C.text,
                        display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer",
                      }}><Icone nom="ecouter" taille={15} /></span>
                  )}

                  {/* COMBIEN DÉJÀ PRIS. Sans ça, en touchant plusieurs
                      articles de suite, on perd le compte de ce qu'on a mis. */}
                  {pris > 0 && (
                    <span style={{
                      position: "absolute", top: 7, right: 7, minWidth: 20, height: 20,
                      borderRadius: 10, background: C.green, color: "#06240F",
                      fontSize: 12, fontWeight: "bold", display: "flex",
                      alignItems: "center", justifyContent: "center", padding: "0 5px",
                    }}>{pris}</span>
                  )}

                    <div style={{ minWidth: 0, flex: 1 }}>
                      {/* LE NOM GARDE SA TAILLE (13 px) ET SES TROIS
                          LIGNES. C'est lui qui évite de vendre le mauvais
                          article ; la photo ne fait que confirmer. */}
                      <div style={{
                        color: C.text, fontSize: 13, lineHeight: 1.22,
                        overflow: "hidden", display: "-webkit-box",
                        WebkitLineClamp: 3, WebkitBoxOrient: "vertical",
                      }}>{g.nom}</div>
                      <div style={{ fontSize: 14, fontWeight: "bold", color: C.green, marginTop: 3 }}>
                        {fmt(g.prix_vente || 0)}
                      </div>
                      <div style={{ fontSize: 11, fontWeight: "bold", color: rupture ? C.red : C.muted }}>
                        {rupture ? "rupture" : `stock ${g.stockTotal}`}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* LE PANIER, EN BAS, TOUJOURS VISIBLE. */}
      {nbPanier > 0 && (
        <div style={{
          /* Et en bas, au-dessus des trois boutons d'Android, sinon
             « Valider » se retrouve sous le bouton retour du téléphone. */
          display: "flex", alignItems: "center", gap: 10,
          padding: "11px 13px", paddingBottom: "calc(11px + var(--marge-bas))",
          background: C.surface, borderTop: `1px solid ${C.green}55`, flexShrink: 0,
        }}>
          <div style={{ flex: 1, minWidth: 0, fontSize: 12, color: C.muted }}>
            {nbPanier} article{nbPanier > 1 ? "s" : ""} choisi{nbPanier > 1 ? "s" : ""}
            <b style={{ display: "block", color: C.text, fontSize: 15 }}>{fmt(totalPanier)}</b>
          </div>
          <button type="button" onClick={fermer}
            style={{
              background: C.green, color: "#FFFFFF", fontWeight: "bold", fontSize: 14,
              border: "none", borderRadius: 9, padding: "11px 20px", cursor: "pointer",
            }}>{/* « Terminé » se lisait comme « j'ai fini, je m'en vais ». Pour
                   quelqu'un qui lit mal, sortir peut vouloir dire annuler —
                   le patron a eu le doute lui-même le 19 déc. 2026, donc les
                   commerçants l'auront. « Valider » dit ce que la personne
                   croit faire : je confirme mon choix. */}Valider</button>
        </div>
      )}

      {/* LA PHOTO EN GRAND.

          Le geste qui rend la petite vignette acceptable : on hésite, on
          touche, on voit. L'article est nommé, chiffré, et on peut
          l'ajouter de là — sinon il faudrait fermer, retrouver la carte
          dans la grille, et toucher à nouveau. */}
      {agrandi && (
        <div role="dialog" aria-label={`Photo de ${agrandi.nom}`}
          onClick={() => setAgrandi(null)}
          style={{
            position: "fixed", inset: 0, zIndex: 60, background: "#000000E6",
            display: "flex", flexDirection: "column", alignItems: "center",
            justifyContent: "center", padding: 20, gap: 14,
          }}>
          <img src={vignetteDeGroupe(agrandi, vignettes)} alt={`Photo de ${agrandi.nom}`}
            style={{ width: "100%", maxWidth: 320, aspectRatio: "1 / 1",
              objectFit: "cover", borderRadius: 12, display: "block" }} />

          <div style={{ textAlign: "center", maxWidth: 320 }}>
            <div style={{ color: "#FFFFFF", fontSize: 16, fontWeight: 600, lineHeight: 1.3 }}>
              {agrandi.nom}
            </div>
            <div style={{ color: C.green, fontSize: 20, fontWeight: "bold", marginTop: 5 }}>
              {fmt(agrandi.prix_vente || 0)}
            </div>
            <div style={{ fontSize: 12, fontWeight: "bold", marginTop: 2,
              color: (agrandi.stockTotal || 0) <= 0 ? C.red : "#FFFFFF99" }}>
              {(agrandi.stockTotal || 0) <= 0 ? "rupture" : `stock ${agrandi.stockTotal}`}
            </div>
          </div>

          <div style={{ display: "flex", gap: 10, width: "100%", maxWidth: 320 }}>
            {/* FERMER EST À GAUCHE ET AJOUTER À DROITE, comme partout
                ailleurs dans l'application : le geste qui engage est
                toujours du même côté, sinon on l'apprend par l'erreur. */}
            <button type="button" onClick={e => { e.stopPropagation(); setAgrandi(null); }}
              style={{ flex: 1, padding: "12px 10px", borderRadius: 9, fontSize: 14,
                border: `1px solid #FFFFFF44`, background: "transparent",
                color: "#FFFFFF", cursor: "pointer" }}>
              Fermer
            </button>
            <button type="button"
              onClick={e => { e.stopPropagation(); onAjouter && onAjouter(agrandi); setAgrandi(null); }}
              aria-label={`Ajouter ${agrandi.nom}`}
              style={{ flex: 1, padding: "12px 10px", borderRadius: 9, fontSize: 14,
                border: "none", background: C.green, color: "#FFFFFF",
                fontWeight: "bold", cursor: "pointer" }}>
              Ajouter
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
