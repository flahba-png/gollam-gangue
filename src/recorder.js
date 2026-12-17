// Enregistreur audio universel : produit un WAV 16 kHz mono (16-bit).
// Le WAV se lit sur Android ET iOS (contrairement au WebM de MediaRecorder).
let ctx, source, processor, stream, buffers = [], srcRate = 44100;

export async function demarrerEnregistrement() {
  stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === "suspended") { try { await ctx.resume(); } catch { /* ignore */ } }
  srcRate = ctx.sampleRate;
  source = ctx.createMediaStreamSource(stream);
  processor = ctx.createScriptProcessor(4096, 1, 1);
  buffers = [];
  processor.onaudioprocess = (e) => buffers.push(new Float32Array(e.inputBuffer.getChannelData(0)));
  source.connect(processor);
  processor.connect(ctx.destination);
}

/* Arrête et renvoie un Blob WAV (ou null si rien). Si `annuler`, ne renvoie rien.

   `options` permet de viser beaucoup plus petit que pour un message de chat.
   Une étiquette vocale d'article — deux secondes où le commerçant dit le nom
   de son produit — n'a pas besoin de fidélité : il doit seulement reconnaître
   sa propre voix. En 8 kHz / 8 bits elle pèse quatre fois moins qu'en
   16 kHz / 16 bits, et sur les réseaux de nos commerçants ce rapport décide
   si la fonction est utilisable ou pas. Les valeurs par défaut sont celles du
   chat : rien ne change pour les messages vocaux. */
export async function arreterEnregistrement(annuler, options = {}) {
  const cible = options.rate || 16000;
  const bits = options.bits === 8 ? 8 : 16;
  try { processor && processor.disconnect(); source && source.disconnect(); } catch { /* ignore */ }
  if (stream) stream.getTracks().forEach(t => t.stop());
  const ctxLocal = ctx; const bufs = buffers; const rate = srcRate;
  processor = null; source = null; ctx = null; buffers = [];
  try { ctxLocal && ctxLocal.close(); } catch { /* ignore */ }
  if (annuler || !bufs.length) return null;

  const total = bufs.reduce((s, b) => s + b.length, 0);
  const data = new Float32Array(total);
  let off = 0; for (const b of bufs) { data.set(b, off); off += b.length; }
  const down = sousEchantillon(data, rate, cible);
  return new Blob([encoderWav(down, cible, bits)], { type: "audio/wav" });
}

function sousEchantillon(buf, de, vers) {
  if (vers >= de) return buf;
  const ratio = de / vers;
  const lng = Math.round(buf.length / ratio);
  const res = new Float32Array(lng);
  let oi = 0, bi = 0;
  while (oi < lng) {
    const next = Math.round((oi + 1) * ratio);
    let sum = 0, c = 0;
    for (let i = bi; i < next && i < buf.length; i++) { sum += buf[i]; c++; }
    res[oi] = sum / (c || 1); oi++; bi = next;
  }
  return res;
}

// Exporté pour être vérifié par les tests : un en-tête WAV faux produit un
// fichier qui se lit quand même, en grésillant — une panne invisible.
export function encoderWav(samples, rate, bits = 16) {
  /* Le WAV 8 bits n'est pas du 16 bits tronqué : ses échantillons sont des
     entiers NON signés centrés sur 128, et l'en-tête change (blockAlign et
     byteRate valent la moitié). Se tromper là-dessus donne un fichier qui se
     lit quand même, mais saturé de grésillements. */
  const octets = bits === 8 ? 1 : 2;
  const taille = samples.length * octets;
  const buffer = new ArrayBuffer(44 + taille);
  const view = new DataView(buffer);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); view.setUint32(4, 36 + taille, true); w(8, "WAVE");
  w(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * octets, true);
  view.setUint16(32, octets, true); view.setUint16(34, bits, true);
  w(36, "data"); view.setUint32(40, taille, true);
  let o = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    if (bits === 8) { view.setUint8(o, Math.round(s * 127) + 128); o += 1; }
    else { view.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7FFF, true); o += 2; }
  }
  return view;
}
