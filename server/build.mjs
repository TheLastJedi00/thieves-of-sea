// Junta a API e o código dividido com o jogo em `dist/`: a Vercel não empacota. O que cada rota carrega sob demanda
// fica em arquivos à parte, para a função acordar depressa.
import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const outdir = process.argv[2] ?? at('./dist');
rmSync(outdir, { recursive: true, force: true });
await build({
  entryPoints: [at('./src/index.ts')],
  outdir,
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  splitting: true,
  minify: true,
  chunkNames: 'parts/[name]-[hash]',
  // As dependências em CommonJS chamam `require`.
  banner: { js: "import{createRequire}from'node:module';const require=createRequire(import.meta.url);" },
  logLevel: 'warning',
});
