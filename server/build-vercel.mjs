// Monta em `.vercel/output` a API como a Vercel a publica (Build Output API v3): uma função só, já empacotada.
// A Vercel não empacota o código nem acharia a entrada sozinha, porque a API usa arquivos de fora desta pasta.
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const output = process.argv[2] ?? join(import.meta.dirname, '.vercel/output');
const api = join(output, 'functions/index.func');
const write = (path, content) => writeFileSync(path, JSON.stringify(content, null, 2));

rmSync(output, { recursive: true, force: true });
execFileSync(process.execPath, [join(import.meta.dirname, 'build.mjs'), api], { stdio: 'inherit' });
mkdirSync(join(output, 'static'), { recursive: true });
write(join(api, 'package.json'), { type: 'module' });
write(join(api, '.vc-config.json'), {
  // A mesma versão de quem empacota, que vem de `engines`, no package.json.
  runtime: `nodejs${process.versions.node.split('.')[0]}.x`,
  handler: 'index.js',
  launcherType: 'Nodejs',
  // O Express lê o corpo por conta própria.
  shouldAddHelpers: false,
  // Ohio: das regiões da Vercel, a mais perto do banco, em Iowa.
  regions: ['cle1'],
  maxDuration: 30,
});
// Todo endereço vai para a função, que ainda vê o caminho pedido.
write(join(output, 'config.json'), { version: 3, routes: [{ src: '/(.*)', dest: '/' }] });
