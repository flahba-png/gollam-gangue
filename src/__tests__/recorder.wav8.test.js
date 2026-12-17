/* L'étiquette vocale d'un article tient en 8 kHz / 8 bits : quatre fois plus
   légère qu'un message de chat. Le WAV 8 bits n'est pas du 16 bits tronqué —
   échantillons non signés centrés sur 128, en-tête différent. Se tromper
   donne un fichier qui se lit quand même, en grésillant : une panne qu'aucun
   message d'erreur ne signale. D'où ces tests sur les octets eux-mêmes. */
import { describe, it, expect } from "vitest";
import { encoderWav } from "../recorder";

const lire = (vue) => new DataView(vue.buffer);
const texte = (v, o, n) => String.fromCharCode(...Array.from({ length: n }, (_, i) => v.getUint8(o + i)));

describe("Encodage WAV", () => {
  it("écrit un en-tête RIFF/WAVE valide dans les deux formats", () => {
    for (const bits of [8, 16]) {
      const v = lire(encoderWav(new Float32Array(100), 8000, bits));
      expect(texte(v, 0, 4)).toBe("RIFF");
      expect(texte(v, 8, 4)).toBe("WAVE");
      expect(texte(v, 12, 4)).toBe("fmt ");
      expect(texte(v, 36, 4)).toBe("data");
      expect(v.getUint16(34, true)).toBe(bits);
    }
  });

  it("en 8 bits, blockAlign et byteRate sont bien de moitié", () => {
    const v = lire(encoderWav(new Float32Array(10), 8000, 8));
    expect(v.getUint16(32, true)).toBe(1);        // blockAlign
    expect(v.getUint32(28, true)).toBe(8000);     // byteRate = rate * 1
    const v16 = lire(encoderWav(new Float32Array(10), 8000, 16));
    expect(v16.getUint16(32, true)).toBe(2);
    expect(v16.getUint32(28, true)).toBe(16000);
  });

  it("en 8 bits, le silence vaut 128 et non 0", () => {
    const v = lire(encoderWav(new Float32Array([0, 0, 0]), 8000, 8));
    expect(v.getUint8(44)).toBe(128);
    // Les extrêmes restent dans la plage non signée.
    const w = lire(encoderWav(new Float32Array([1, -1]), 8000, 8));
    expect(w.getUint8(44)).toBe(255);
    expect(w.getUint8(45)).toBe(1);
  });

  it("la taille annoncée correspond aux octets réellement écrits", () => {
    for (const [bits, octets] of [[8, 1], [16, 2]]) {
      const n = 50;
      const vue = encoderWav(new Float32Array(n), 8000, bits);
      expect(vue.buffer.byteLength).toBe(44 + n * octets);
      expect(lire(vue).getUint32(40, true)).toBe(n * octets);
      expect(lire(vue).getUint32(4, true)).toBe(36 + n * octets);
    }
  });

  it("une étiquette de 2 secondes pèse quatre fois moins qu'un message de chat", () => {
    const etiquette = encoderWav(new Float32Array(8000 * 2), 8000, 8).buffer.byteLength;
    const chat = encoderWav(new Float32Array(16000 * 2), 16000, 16).buffer.byteLength;
    expect(etiquette).toBeLessThan(chat / 3.9);
    expect(etiquette).toBeLessThan(17000); // ~16 Ko : transportable en réseau faible
  });
});
