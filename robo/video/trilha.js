// Trilha de fundo própria, sintetizada aqui mesmo (sem samples nem música de terceiros, então não há
// direito autoral a pagar nem risco de o vídeo ser bloqueado). Pop leve a 112 BPM: acordes, arpejo,
// baixo, bumbo e chimbal. Cada produto ganha uma tonalidade diferente pelo slug, para os vídeos não
// soarem todos iguais. Devolve um WAV 44,1 kHz estéreo.
const SR = 44100;
const PROGS = [[0, 7, 9, 5], [9, 5, 0, 7], [0, 9, 5, 7], [5, 7, 9, 0]]; // graus em semitons: I V vi IV e variações
const menor = g => g === 9 || g === 2 || g === 4;

export function trilha(duracao, semente = '') {
  let h = 0; for (const c of semente) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const tom = [0, 2, -3, 5, -2][h % 5], prog = PROGS[(h >>> 3) % PROGS.length];
  const bpm = 112, beat = 60 / bpm, compasso = beat * 4;
  const n = Math.round(duracao * SR), L = new Float32Array(n), R = new Float32Array(n);
  const hz = semi => 261.63 * 2 ** ((semi + tom) / 12);
  const nota = (ini, dur, f, vol, tipo, pan = 0) => {
    const a = Math.floor(ini * SR), b = Math.min(n, Math.floor((ini + dur) * SR));
    for (let i = a; i < b; i++) {
      const t = (i - a) / SR, fase = 2 * Math.PI * f * t;
      let v = tipo === 'pluck' ? Math.sin(fase) + 0.3 * Math.sin(2 * fase) : tipo === 'pad' ? Math.sin(fase) + 0.15 * Math.sin(3 * fase) : Math.sin(fase);
      const env = tipo === 'pluck' ? Math.exp(-t * 7) : tipo === 'pad' ? Math.min(1, t / 0.25) * Math.min(1, (dur - t) / 0.3) : Math.exp(-t * 3) * Math.min(1, (dur - t) / 0.05);
      v *= env * vol; L[i] += v * (1 - pan) ; R[i] += v * (1 + pan);
    }
  };
  let rnd = h || 1; const ruido = () => ((rnd = (rnd * 1103515245 + 12345) >>> 0) / 2 ** 31) - 1;
  for (let c = 0; c * compasso < duracao; c++) {
    const g = prog[c % 4], t0 = c * compasso, acorde = [g, g + (menor(g) ? 3 : 4), g + 7];
    for (const s of acorde) nota(t0, compasso, hz(s - 12), 0.045, 'pad', 0);
    nota(t0, beat * 1.8, hz(g - 24), 0.16, 'baixo'); nota(t0 + beat * 2, beat * 1.8, hz(g - 24), 0.14, 'baixo');
    const arp = [acorde[0], acorde[1], acorde[2], acorde[0] + 12, acorde[2], acorde[1], acorde[2], acorde[0] + 12];
    arp.forEach((s, k) => nota(t0 + k * beat / 2, beat / 2, hz(s), 0.07, 'pluck', k % 2 ? 0.35 : -0.35));
    for (let k = 0; k < 4; k++) {
      const tb = t0 + k * beat, a = Math.floor(tb * SR);
      for (let i = 0; i < SR * 0.18 && a + i < n; i++) { const t = i / SR; const v = Math.sin(2 * Math.PI * (50 + 90 * Math.exp(-t * 30)) * t) * Math.exp(-t * 18) * 0.35; L[a + i] += v; R[a + i] += v; }
      const ah = Math.floor((tb + beat / 2) * SR);
      for (let i = 0; i < SR * 0.04 && ah + i < n; i++) { const v = ruido() * Math.exp(-i / SR * 120) * 0.05; L[ah + i] += v * 0.8; R[ah + i] += v; }
    }
  }
  // Entrada e saída suaves, limitador simples e conversão para 16 bits.
  const buf = Buffer.alloc(44 + n * 4);
  for (let i = 0; i < n; i++) {
    const t = i / SR, f = Math.min(1, t / 0.4, (duracao - t) / 1.6);
    buf.writeInt16LE(Math.round(Math.tanh(L[i] * f) * 30000), 44 + i * 4);
    buf.writeInt16LE(Math.round(Math.tanh(R[i] * f) * 30000), 46 + i * 4);
  }
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 4, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22); buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28);
  buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 4, 40);
  return buf;
}
