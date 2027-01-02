/** Mede as gravações, para quem não pode ouvi-las: duração, pico, volume, instante do pico e centro do espectro. */
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = join(dirname(fileURLToPath(import.meta.url)), '../../../src/audio/samples');
const rows = {};
for (const file of readdirSync(dir).filter((f) => f.endsWith('.mp3'))) {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', join(dir, file), '-f', 'f32le', '-'], { maxBuffer: 1e9 });
  const a = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
  let peak = 0, at = 0, sum = 0, slope = 0;
  a.forEach((v, i) => { if (Math.abs(v) > peak) [peak, at] = [Math.abs(v), i]; sum += v * v; if (i) slope += (v - a[i - 1]) ** 2; });
  // Frequência média, pela energia da derivada.
  const hz = (32000 / Math.PI) * Math.asin(Math.min(1, Math.sqrt(slope / sum) / 2));
  (rows[file.replace(/-\d+\.mp3$/, '')] ??= []).push([a.length / 32000, peak, Math.sqrt(sum / a.length), at / 32000, hz]);
}
for (const [id, all] of Object.entries(rows)) console.log(id.padEnd(20), all.map(([s, p, r, at, hz]) => `${s.toFixed(2)}s p${p.toFixed(2)} r${r.toFixed(2)} @${at.toFixed(2)} ${hz.toFixed(0)}Hz`).join(' | '));
