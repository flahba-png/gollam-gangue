/* L'OUVERTURE DE CAISSE ET L'ÉCART.

   Ce qui se joue : un écart de caisse peut faire accuser un vendeur. Il
   vaut donc mieux PAS d'écart qu'un écart faux.

   Deux pièges, tous les deux vus en écrivant le code :
     - traiter « champ vide » comme « zéro » → une caisse non comptée
       afficherait un écart énorme et l'on croirait à un vol ;
     - ne pas dire d'où vient le fond → un écart calculé sur un fond tapé
       de mémoire le soir a l'air aussi sûr qu'un fond compté le matin. */
import { describe, it, expect, vi, beforeEach } from "vitest";

const appels = [];
let reponse = { data: null, error: null };
let erreurInsert = null;

vi.mock("../supabase", () => {
  const b = {
    select: () => b, eq: () => b,
    maybeSingle: () => Promise.resolve(reponse),
    insert: (row) => { appels.push(row); return Promise.resolve({ error: erreurInsert }); },
  };
  return { supabase: { from: (t) => { appels.push({ table: t }); return b; } } };
});

import { lireOuverture, ouvrirCaisse, ecartCaisse, estIndisponible, CONFIANCE } from "../caisse";

beforeEach(() => { appels.length = 0; reponse = { data: null, error: null }; erreurInsert = null; });

describe("L'écart de caisse", () => {
  it("CHAMP VIDE N'EST PAS ZÉRO", () => {
    /* Le piège : une caisse non encore comptée afficherait « −45 000 » et
       l'on croirait à un vol alors que personne n'a compté. */
    const r = ecartCaisse({ fond: 20000, ventesEspeces: 25000, compte: "" });
    expect(r.attendu).toBe(45000);
    expect(r.compte).toBeNull();
    expect(r.ecart).toBeNull();
  });

  it("mais une caisse vraiment comptée à zéro donne bien un écart", () => {
    const r = ecartCaisse({ fond: 20000, ventesEspeces: 25000, compte: "0" });
    expect(r.compte).toBe(0);
    expect(r.ecart).toBe(-45000);
  });

  it("un manque est négatif, un surplus positif", () => {
    expect(ecartCaisse({ fond: 10000, ventesEspeces: 5000, compte: 14000 }).ecart).toBe(-1000);
    expect(ecartCaisse({ fond: 10000, ventesEspeces: 5000, compte: 16000 }).ecart).toBe(1000);
  });

  it("L'ÉCART DIT D'OÙ VIENT LE FOND", () => {
    /* Sans ça, un écart calculé sur un fond tapé de mémoire le soir a
       l'air aussi sûr qu'un fond compté le matin. Le patron doit savoir
       lequel il regarde AVANT d'accuser quelqu'un. */
    const matin = ecartCaisse({ fond: 20000, ventesEspeces: 0, compte: 20000, fondSur: "ouverture" });
    expect(matin.fiable).toBe(true);
    expect(matin.origine).toBe(CONFIANCE.ouverture);

    const soir = ecartCaisse({ fond: 20000, ventesEspeces: 0, compte: 20000, fondSur: "saisi" });
    expect(soir.fiable).toBe(false);
    expect(soir.origine).toMatch(/mémoire/);
  });

  it("un fond négatif est ramené à zéro, pas propagé", () => {
    expect(ecartCaisse({ fond: -5000, ventesEspeces: 1000, compte: 1000 }).attendu).toBe(1000);
  });
});

describe("Ouvrir la caisse", () => {
  it("enregistre le fond, la date, qui et à quelle heure", async () => {
    await ouvrirCaisse({ boutiqueId: "b1", dateISO: "2026-12-22", fond: "25000", parQui: "Awa" });
    const row = appels.find(a => a.fond !== undefined);
    expect(row.fond).toBe(25000);
    expect(row.boutique_id).toBe("b1");
    expect(row.date_iso).toBe("2026-12-22");
    expect(row.ouvert_par).toBe("Awa");
    expect(row.heure).toMatch(/^\d{2}:\d{2}$/);
  });

  it("UN FOND NÉGATIF NE PART PAS EN BASE", () => {
    // La base le refuse aussi (contrainte), mais on ne lui envoie pas
    // une valeur qu'on sait mauvaise.
    return ouvrirCaisse({ boutiqueId: "b1", dateISO: "2026-12-22", fond: "-900", parQui: "Awa" })
      .then(() => {
        const row = appels.find(a => a.fond !== undefined);
        expect(row.fond).toBe(0);
      });
  });

  it("une note vide devient null, pas une chaîne vide", async () => {
    await ouvrirCaisse({ boutiqueId: "b1", dateISO: "2026-12-22", fond: 1000, parQui: "A", note: "   " });
    const row = appels.find(a => a.fond !== undefined);
    expect(row.note).toBeNull();
  });
});

describe("Lire l'ouverture du jour", () => {
  it("rend null quand la caisse n'est pas encore ouverte", async () => {
    const { ouverture, error } = await lireOuverture("b1", "2026-12-22");
    expect(ouverture).toBeNull();
    expect(error).toBeNull();
  });

  it("et rend le fond quand elle l'est", async () => {
    reponse = { data: { fond: 30000, ouvert_par: "Awa", heure: "08:15" }, error: null };
    const { ouverture } = await lireOuverture("b1", "2026-12-22");
    expect(ouverture.fond).toBe(30000);
  });

  it("sans boutique, rien — pas une requête inutile", async () => {
    const { ouverture } = await lireOuverture(null, "2026-12-22");
    expect(ouverture).toBeNull();
    expect(appels.length).toBe(0);
  });
});

describe("La base pas encore migrée", () => {
  it("EST RECONNUE, pour pouvoir le dire au lieu d'afficher une panne", () => {
    expect(estIndisponible({ code: "42P01", message: 'relation "ouvertures_caisse" does not exist' })).toBe(true);
    expect(estIndisponible({ message: "Could not find the table in the schema cache" })).toBe(true);
    expect(estIndisponible({ message: "network error" })).toBe(false);
    expect(estIndisponible(null)).toBe(false);
  });
});
