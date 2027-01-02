import { gzipSync } from 'node:zlib';
import { build, type Rollup } from 'vite';
import { beforeAll, describe, expect, it } from 'vitest';

/** O que o jogo publicado leva de verdade: o que só funcionasse no `npm run dev` não chegaria a ninguém. */

const mode = process.env.NODE_ENV;
let chunks: Rollup.OutputChunk[] = [];
beforeAll(async () => {
  process.env.NODE_ENV = 'production';
  try {
    const result = (await build({ mode: 'production', logLevel: 'silent', build: { write: false } })) as Rollup.RollupOutput;
    chunks = result.output.filter((it): it is Rollup.OutputChunk => it.type === 'chunk');
  } finally {
    process.env.NODE_ENV = mode;
  }
}, 120_000);

/** O pedaço em que um arquivo entrou, com código de verdade. */
const chunkOf = (file: string): Rollup.OutputChunk | undefined =>
  chunks.find(({ modules }) => Object.entries(modules).some(([id, { renderedLength }]) => id.replaceAll('\\', '/').endsWith(`/src/${file}`) && renderedLength > 0));
/** Um pedaço e tudo o que ele traz consigo. */
const withImports = (chunk: Rollup.OutputChunk): Set<string> => {
  const found = new Set([chunk.fileName]);
  for (const name of found) for (const next of chunks.find(({ fileName }) => fileName === name)?.imports ?? []) found.add(next);
  return found;
};

describe('dano, carga e naufrágio no jogo publicado', () => {
  const shared = ['viewer/aboard.ts', 'viewer/flooding.ts', 'viewer/repairs.ts', 'viewer/shipwreck.ts', 'viewer/freight.ts', 'viewer/bilge-gauge.ts', 'ocean/bilge-water.ts', 'damage/repair.ts', 'damage/sources.ts', 'damage/flood.ts'];
  const alone = ['viewer/alone.ts', 'viewer/solo-damage.ts', 'viewer/solo-bench.ts'];
  const session = ['net/damage-keeper.ts', 'net/cargo-keeper.ts', 'controls/alongside.ts', 'damage/ramming.ts'];

  it.each([...shared, ...alone, ...session])('%s está lá, fora do começo do jogo', (file) => {
    const chunk = chunkOf(file);
    expect(chunk).toBeDefined();
    expect(chunk!.isEntry).toBe(false);
  });

  it('o começo baixa os dois pedaços, e quem joga em rede não leva o de quem está sozinho', () => {
    const entry = chunks.find(({ isEntry }) => isEntry)!;
    const aboard = chunkOf('viewer/aboard.ts')!;
    expect(entry.dynamicImports).toEqual(expect.arrayContaining([aboard.fileName, chunkOf('viewer/alone.ts')!.fileName]));
    expect(withImports(aboard)).not.toContain(chunkOf('viewer/solo-damage.ts')!.fileName);
  });

  it.each(['viewer/vendors.ts', 'crew/vendor-body.ts', 'crew/vendor-looks.ts', 'outposts/gestures.ts', 'outposts/talk.ts', 'textures/vendor-art.ts'])('%s, dos vendedores, também está lá, fora do começo', (file) => {
    const entry = chunks.find(({ isEntry }) => isEntry)!;
    expect(withImports(chunkOf('viewer/vendors.ts')!)).toContain(chunkOf(file)!.fileName);
    expect(withImports(entry)).not.toContain(chunkOf(file)!.fileName);
    expect(entry.dynamicImports).toContain(chunkOf('viewer/vendors.ts')!.fileName);
  });

  it.each(['viewer/wardrobe.ts', 'ships/livery.ts', 'ships/livery-looks.ts', 'textures/emblem-art.ts'])('%s, da aparência comprada, está lá, fora do começo', (file) => {
    const entry = chunks.find(({ isEntry }) => isEntry)!;
    const wardrobe = chunkOf('viewer/wardrobe.ts')!;
    // Paletas e nomes são também do Ateliê: ficam num pedaço que os dois dividem.
    expect(withImports(wardrobe)).toContain(chunkOf(file)!.fileName);
    expect(withImports(entry)).not.toContain(chunkOf(file)!.fileName);
    expect(entry.dynamicImports).toContain(wardrobe.fileName);
    for (const clothes of ['crew/outfits.ts', 'textures/outfit-art.ts']) expect(withImports(entry)).not.toContain(chunkOf(clothes)!.fileName);
  });

  it.each(['viewer/armory.ts', 'viewer/arm-view.ts', 'combat/gunfire.ts', 'effects/arm-recipes.ts'])('%s, das armas, está lá, fora do começo', (file) => {
    const entry = chunks.find(({ isEntry }) => isEntry)!;
    const armory = chunkOf('viewer/armory.ts')!;
    expect(withImports(armory)).toContain(chunkOf(file)!.fileName);
    expect(withImports(entry)).not.toContain(chunkOf(file)!.fileName);
    expect(entry.dynamicImports).toEqual(expect.arrayContaining([armory.fileName, chunkOf('viewer/scope.ts')!.fileName]));
  });

  it.each(['viewer/shops.ts', 'viewer/shop-panel.ts', 'economy/counter.ts', 'net/teller.ts'])('%s, das lojas, está lá, fora do começo', (file) => {
    const entry = chunks.find(({ isEntry }) => isEntry)!;
    const floor = chunkOf('viewer/shop-floor.ts')!;
    expect(withImports(floor)).toContain(chunkOf(file)!.fileName);
    expect(withImports(entry)).not.toContain(chunkOf(file)!.fileName);
    expect(entry.dynamicImports).toContain(floor.fileName);
  });

  it.each(['menu/sheet.ts', 'viewer/stats.ts', 'viewer/gpu-timer.ts'])('%s, do menu de pausa, está lá, fora do começo', (file) => {
    const entry = chunks.find(({ isEntry }) => isEntry)!;
    const chunk = chunkOf(file)!;
    expect(withImports(entry)).not.toContain(chunk.fileName);
    expect(entry.dynamicImports).toContain(chunk.fileName);
  });

  it.each(['viewer/gun-camera.ts', 'combat/gun-guide.ts', 'viewer/hotbar.ts', 'ui/item-icons.ts'])('%s, dos canhões e da barra, está lá, fora do começo', (file) => {
    const entry = chunks.find(({ isEntry }) => isEntry)!;
    const chunk = chunkOf(file)!;
    expect(withImports(entry)).not.toContain(chunk.fileName);
    expect(entry.dynamicImports).toContain(chunk.fileName);
  });

  it('o desenho dos postos fica fora do começo, num pedaço de até 20 KiB', () => {
    const entry = chunks.find(({ isEntry }) => isEntry)!;
    const outposts = chunkOf('islands/outposts/outposts.ts')!;
    expect(outposts.isEntry).toBe(false);
    expect(entry.dynamicImports).toContain(outposts.fileName);
    for (const file of ['islands/outposts/kit-mesh.ts', 'islands/outposts/landmark-mesh.ts', 'textures/outpost-art.ts']) expect(chunkOf(file)!.fileName, file).toBe(outposts.fileName);
    expect(gzipSync(outposts.code).length).toBeLessThan(20 * 1024);
  });

  it('placas, mercadorias e tesouros se pintam com os postos ou com a carga, o que chegar antes', () => {
    const entry = chunks.find(({ isEntry }) => isEntry)!;
    for (const file of ['textures/wares-art.ts', 'textures/treasure-art.ts']) {
      const { fileName, code } = chunkOf(file)!;
      for (const user of ['islands/outposts/outposts.ts', 'viewer/aboard.ts']) expect(withImports(chunkOf(user)!)).toContain(fileName);
      expect(withImports(entry)).not.toContain(fileName);
      expect(gzipSync(code).length).toBeLessThan(5 * 1024);
    }
  });

  it.each(['viewer/soundscape.ts', 'viewer/sounds/scene.ts', 'audio/engine.ts', 'audio/loops.ts', 'audio/textures.ts'])('%s, do som, está lá, fora do começo', (file) => {
    const entry = chunks.find(({ isEntry }) => isEntry)!;
    const sound = chunkOf('viewer/soundscape.ts')!;
    expect(withImports(sound)).toContain(chunkOf(file)!.fileName);
    expect(withImports(entry)).not.toContain(chunkOf(file)!.fileName);
    expect(entry.dynamicImports).toContain(sound.fileName);
    expect(gzipSync(sound.code).length).toBeLessThan(20 * 1024);
    // Um arquivo embutido no código (data:) seria bloqueado pela CSP do jogo publicado.
    expect(sound.code).not.toContain('data:audio');
  });

  it('nada do painel de desenvolvimento vai junto', () => {
    for (const file of ['viewer/dev-panel.ts', 'viewer/dev-hooks.ts', 'viewer/dev-rival.ts', 'viewer/dev-cargo.ts', 'viewer/dev-wardrobe.ts']) expect(chunkOf(file)).toBeUndefined();
  });
});
