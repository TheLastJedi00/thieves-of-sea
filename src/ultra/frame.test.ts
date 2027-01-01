import { Color, CustomToneMapping, MeshLambertMaterial, NoBlending, PerspectiveCamera, RedFormat, Scene, ShaderChunk, type Material, type Object3D, type WebGLRenderer, type WebGLRenderTarget } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { QUALITY } from '../atmosphere/quality';
import { applyAtmosphere, enrichMaterials } from '../lighting/atmosphere-material';
import { Lighting } from '../lighting/lighting';
import { createWaterMaterial } from '../ocean/water-material';
import { WaterPasses } from '../ocean/water-passes';
import { createSurfaceMaterial } from '../textures/surface-material';
import { SURFACES } from '../textures/surfaces';
import { QualityControl } from '../viewer/quality-control';
import { createEnrichment, softShadows } from './enrich';
import { tintOf } from './finish';
import { UltraFrame } from './frame';
import { surfaceRoughness } from './looks';
import { UltraSwitch } from './switch';

interface Call {
  readonly object: Object3D;
  readonly target: WebGLRenderTarget | null;
  readonly toneMapping: number;
  readonly exposure: number;
}

/** Um palco cujo renderer só anota o que lhe pedem. */
function fakeStage(width = 1920, height = 1080) {
  const calls: Call[] = [];
  let target: WebGLRenderTarget | null = null;
  const renderer = {
    autoClear: true,
    toneMapping: CustomToneMapping as number,
    toneMappingExposure: 1.6,
    getClearAlpha: () => 1,
    getClearColor: () => undefined,
    setClearColor: () => undefined,
    getDrawingBufferSize: (out: { set(x: number, y: number): unknown }) => out.set(width, height),
    setRenderTarget: (next: WebGLRenderTarget | null) => (target = next),
    compileAsync: async () => undefined,
    render: (object: Object3D) => calls.push({ object, target, toneMapping: renderer.toneMapping, exposure: renderer.toneMappingExposure }),
  };
  const scene = new Scene();
  const lighting = new Lighting();
  lighting.shadowMap = QUALITY.ultra.shadowMap;
  const stage = { renderer: renderer as unknown as WebGLRenderer, scene, camera: new PerspectiveCamera(), lighting };
  return { stage, scene, calls, target: () => target, size: (w: number, h: number) => ([width, height] = [w, h]) };
}

describe('quadro do Ultra', () => {
  it('desenha a cena no alvo com a curva do jogo, e a fecha na tela sem aplicá-la de novo', () => {
    const water = new WaterPasses();
    const { stage, scene, calls } = fakeStage();
    const frame = new UltraFrame(stage, water);
    frame.render();
    const drawn = calls.find(({ object }) => object === scene)!;
    expect(drawn).toMatchObject({ toneMapping: CustomToneMapping, exposure: 1.6 });
    expect(drawn.target).toMatchObject({ width: 1920, height: 1080, samples: 4 });
    const last = calls.at(-1)!;
    expect(last.target).toBeNull();
    expect((last.object as unknown as { material: object }).material).toMatchObject({ blending: NoBlending, toneMapped: false });
    expect(calls.filter(({ target }) => target === null)).toHaveLength(1);
    frame.dispose();
  });

  it('devolve a tela ao renderer, mesmo que a cena falhe', () => {
    const water = new WaterPasses();
    const { stage, target } = fakeStage();
    const frame = new UltraFrame(stage, water);
    stage.renderer.render = (object) => {
      if (object === stage.scene) throw new Error('sem contexto');
    };
    expect(() => frame.render()).toThrow();
    expect(target()).toBeNull();
    frame.dispose();
  });

  it('segue a resolução e cabe na memória: até 180 MiB em 1080p, com as sombras e o espelho da água', () => {
    const water = new WaterPasses();
    const { stage, scene, calls, size } = fakeStage();
    const frame = new UltraFrame(stage, water);
    frame.render();
    water.mirror.setSize(960, 540);
    water.submerged.setSize(640, 360);
    expect((frame.bytes + 640 * 360 * 12 + stage.lighting.shadowBytes) / 2 ** 20).toBeLessThanOrEqual(180);
    size(960, 540);
    frame.render();
    expect(calls.filter(({ object }) => object === scene).at(-1)!.target).toMatchObject({ width: 960, height: 540 });
    frame.dispose();
  });

  it('só toma a tela depois de se aprontar', async () => {
    const frame = new UltraFrame(fakeStage().stage, new WaterPasses());
    expect(frame.waiting).toBe(true);
    await frame.prepare();
    expect(frame.waiting).toBe(false);
    frame.dispose();
  });

  it('solta os alvos e devolve sombras e materiais ao ser desfeito', () => {
    const water = new WaterPasses();
    const { stage, calls } = fakeStage();
    const { shadow } = stage.lighting.sun;
    const radius = shadow.radius;
    const material = createSurfaceMaterial();
    const plain = material.customProgramCacheKey();
    const frame = new UltraFrame(stage, water);
    expect(material.customProgramCacheKey()).not.toBe(plain);
    expect(shadow.radius).toBeGreaterThan(radius);
    expect(shadow.map!.texture.format).toBe(RedFormat);
    frame.render();
    const targets = new Set(calls.flatMap(({ target }) => (target ? [target] : [])));
    expect(targets.size).toBe(8);
    const gone = vi.fn();
    for (const target of targets) target.addEventListener('dispose', gone);
    const { version } = material;
    frame.dispose();
    expect(gone).toHaveBeenCalledTimes(8);
    expect(shadow.radius).toBe(radius);
    expect(material.customProgramCacheKey()).toBe(plain);
    expect(material.version).toBe(version + 1);
  });
});

describe('materiais do Ultra', () => {
  const compiled = (material: Material): { fragmentShader: string; uniforms: Record<string, unknown> } => {
    const shader = { uniforms: {}, vertexShader: LAMBERT.vertex, fragmentShader: LAMBERT.fragment };
    enrichMaterials(createEnrichment(null as never));
    try {
      material.onBeforeCompile(shader as never, null as never);
    } finally {
      enrichMaterials(null);
    }
    return shader;
  };
  const LAMBERT = { vertex: ShaderChunk.meshlambert_vert, fragment: ShaderChunk.meshlambert_frag };

  it('toda superfície do catálogo tem rugosidade: pano não brilha, e o ferro é metal', () => {
    const looks = surfaceRoughness();
    const of = (name: string) => looks[SURFACES.findIndex((surface) => surface.name === name)];
    expect(looks).toHaveLength(SURFACES.length);
    for (const { x, y } of looks) expect(x > 0 && x <= 1 && (y === 0 || y === 1)).toBe(true);
    expect([of('canvas').x, of('cloth').x, of('iron').y]).toEqual([1, 1, 1]);
    expect(of('iron').x).toBeLessThan(of('deck').x);
  });

  it('a madeira do navio ganha o reflexo, com os lampiões só onde há lampião', () => {
    const lamps = { surfaceLamps: { value: [] }, surfaceLampZones: { value: [] } };
    expect(compiled(createSurfaceMaterial()).fragmentShader).toContain('ultraSkyAt(away');
    expect(compiled(createSurfaceMaterial()).fragmentShader).not.toContain('ultraZone');
    // O casco não tem peça que acenda: usar a variável delas não compila.
    expect(compiled(createSurfaceMaterial()).fragmentShader).not.toContain('vPartLit');
    expect(compiled(createSurfaceMaterial({ lamps } as never)).fragmentShader).toContain('ultraZone');
  });

  it('planta e gente ganham só a penumbra', () => {
    const { fragmentShader, uniforms } = compiled(applyAtmosphere(new MeshLambertMaterial()));
    expect(fragmentShader).toContain('vogelDiskSample( i, 16, 0.0 )');
    expect(fragmentShader).not.toContain('ultraSky');
    expect(uniforms).not.toHaveProperty('ultraSky');
  });

  it('no mar, alarga o caminho do astro, e só o centro dele ganha halo', () => {
    const { fragmentShader } = compiled(createWaterMaterial({}));
    expect(fragmentShader).toContain('float glint = core + 0.3 * path;');
    expect(fragmentShader).toContain('step(0.7, core)');
  });

  it('o tom da correção de cor não muda a claridade', () => {
    const out = tintOf(new Color(3, 1, 0.2), 0.05, new Color());
    expect(0.299 * out.r + 0.587 * out.g + 0.114 * out.b).toBeCloseTo(1, 6);
    expect(out.r).toBeGreaterThan(out.b);
  });

  it('acusa se o Three.js mudar o filtro das sombras', () => {
    expect(() => softShadows('void main() {}')).toThrow();
  });
});

describe('troca de perfil', () => {
  const made: { waiting: boolean; prepare: () => Promise<void>; dispose: () => void }[] = [];
  const setup = (load: () => Promise<unknown> = async () => null, prepare = async () => {}) => {
    made.length = 0;
    const host = { output: null as object | null };
    const failed = vi.fn();
    const create = () => {
      made.push({ waiting: false, prepare, dispose: vi.fn<() => void>() });
      return made.at(-1)!;
    };
    const ultra = new UltraSwitch(host as never, (() => load().then(() => create)) as never, failed);
    return { host, failed, ultra, control: new QualityControl('high', (settings) => (ultra.on = settings.ultra)) };
  };
  const settle = () => new Promise((done) => setTimeout(done));

  it('só baixa o pedaço quando alguém o escolhe, e não desce sozinho', async () => {
    const load = vi.fn(async () => null);
    const { host, control } = setup(load);
    for (const choice of ['low', 'medium', 'high', 'auto'] as const) control.select(choice);
    expect(load).not.toHaveBeenCalled();
    control.select('ultra');
    await settle();
    expect(host.output).toBe(made[0]);
    for (let i = 0; i < 20 * 20; i++) control.frame(1 / 20);
    expect(control.label).toBe(QUALITY.ultra.label);
  });

  it('leva a escolha do desfoque a cada quadro que nasce, e ele começa desligado', async () => {
    const { host, control, ultra } = setup();
    control.select('ultra');
    await settle();
    expect(host.output).toMatchObject({ blur: false });
    ultra.blur = true;
    expect(host.output).toMatchObject({ blur: true });
    control.select('high');
    control.select('ultra');
    await settle();
    expect(host.output).toMatchObject({ blur: true });
  });

  it('dez trocas não deixam nenhum quadro para trás', async () => {
    const { host, control } = setup();
    for (let i = 0; i < 10; i++) {
      control.select('ultra');
      if (i % 2) await settle(); // Nas outras, sai antes de o pedaço chegar.
      control.select('low');
    }
    await settle();
    expect(host.output).toBeNull();
    expect(made).toHaveLength(5);
    for (const { dispose } of made) expect(dispose).toHaveBeenCalledTimes(1);
  });

  it('se o pedaço não baixa ou não se apronta, desfaz e avisa, a não ser que já se tenha desistido dele', async () => {
    const broken = () => Promise.reject(new Error('sem rede'));
    for (const { host, failed, control } of [setup(broken), setup(undefined, broken)]) {
      control.select('ultra');
      control.select('high');
      await settle();
      expect(failed).not.toHaveBeenCalled();
      control.select('ultra');
      await settle();
      expect(failed).toHaveBeenCalledTimes(1);
      expect(host.output).toBeNull();
    }
    expect(made.at(-1)!.dispose).toHaveBeenCalledTimes(1);
  });
});
