/** Junta a prévia num arquivo só: `node oficina/montar.mjs`. */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
const here = dirname(fileURLToPath(import.meta.url));
const samples = join(here, '../../../src/audio/samples');
const { outputFiles } = await build({ entryPoints: [join(here, 'preview.ts')], bundle: true, minify: true, format: 'iife', target: 'es2022', write: false });
const sounds = Object.fromEntries(readdirSync(samples).filter((f) => f.endsWith('.mp3')).map((f) => [f.slice(0, -4), readFileSync(join(samples, f)).toString('base64')]));
writeFileSync(join(here, '../preview-audio.html'), `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sons do jogo: aprovação da spec 021</title>
<style>${readFileSync(join(here, 'preview.css'), 'utf8')}</style>
</head>
<body>
<div id="app"></div>
<script>const SAMPLES=${JSON.stringify(sounds)};</script>
<script>${outputFiles[0].text.replaceAll('</script', '<\\/script')}</script>
</body>
</html>
`);
