import { CustomToneMapping, LinearToneMapping, NoBlending, type Camera, type Object3D, type WebGLRenderer, type WebGLRenderTarget } from 'three';
import { describe, expect, it, vi, type Mock } from 'vitest';
import { QUALITY } from '../atmosphere/quality';
import { QualityControl } from '../viewer/quality-control';
import { UltraFrame } from './frame';
import { UltraSwitch } from './switch';

interface Call {
  readonly object: Object3D;
  readonly target: WebGLRenderTarget | null;
  readonly toneMapping: number;
  readonly exposure: number;
}

/** Um renderer que só anota o que lhe pedem. */
function fakeRenderer(width = 1920, height = 1080) {
  const calls: Call[] = [];
  let target: WebGLRenderTarget | null = null;
  const renderer = {
    toneMapping: CustomToneMapping as number,
    toneMappingExposure: 1.6,
    getDrawingBufferSize: (out: { set(x: number, y: number): unknown }) => out.set(width, height),
    setRenderTarget: (next: WebGLRenderTarget | null) => (target = next),
    render: (object: Object3D) => calls.push({ object, target, toneMapping: renderer.toneMapping, exposure: renderer.toneMappingExposure }),
  };
  return { renderer: renderer as unknown as WebGLRenderer, calls, size: (w: number, h: number) => ([width, height] = [w, h]) };
}

const scene = {} as Object3D;
const camera = {} as Camera;

describe('quadro do Ultra', () => {
  it('desenha a cena no alvo, só com a exposição, e fecha na tela com a curva do jogo', () => {
    const { renderer, calls } = fakeRenderer();
    new UltraFrame().render(renderer, scene, camera);
    expect(calls).toHaveLength(2);
    expect(calls[0]).toMatchObject({ object: scene, toneMapping: LinearToneMapping, exposure: 1.6 });
    expect(calls[0].target).toMatchObject({ width: 1920, height: 1080, samples: 4 });
    expect(calls[1]).toMatchObject({ target: null, toneMapping: CustomToneMapping, exposure: 1 });
    expect((calls[1].object as unknown as { material: { blending: number } }).material.blending).toBe(NoBlending);
  });

  it('deixa o renderer como estava, mesmo que a cena falhe', () => {
    const { renderer } = fakeRenderer();
    const frame = new UltraFrame();
    frame.render(renderer, scene, camera);
    expect([renderer.toneMapping, renderer.toneMappingExposure]).toEqual([CustomToneMapping, 1.6]);
    renderer.render = () => {
      throw new Error('sem contexto');
    };
    expect(() => frame.render(renderer, scene, camera)).toThrow();
    expect([renderer.toneMapping, renderer.toneMappingExposure]).toEqual([CustomToneMapping, 1.6]);
  });

  it('segue a resolução e cabe na memória: até 120 MiB em 1080p', () => {
    const { renderer, calls, size } = fakeRenderer();
    const frame = new UltraFrame();
    frame.render(renderer, scene, camera);
    expect(frame.bytes / 2 ** 20).toBeLessThanOrEqual(120);
    size(960, 540);
    frame.render(renderer, scene, camera);
    expect(calls[2].target).toMatchObject({ width: 960, height: 540 });
  });

  it('solta tudo ao ser desfeito', () => {
    const { renderer, calls } = fakeRenderer();
    const frame = new UltraFrame();
    frame.render(renderer, scene, camera);
    const gone = vi.fn();
    const closing = calls[1].object as unknown as { geometry: { addEventListener(type: string, fn: () => void): void }; material: { addEventListener(type: string, fn: () => void): void } };
    calls[0].target!.addEventListener('dispose', gone);
    closing.geometry.addEventListener('dispose', gone);
    closing.material.addEventListener('dispose', gone);
    frame.dispose();
    expect(gone).toHaveBeenCalledTimes(3);
  });
});

describe('troca de perfil', () => {
  const setup = (load: () => Promise<{ dispose(): void }>) => {
    const host = { output: null as { dispose(): void } | null };
    const failed = vi.fn();
    const ultra = new UltraSwitch(host as never, load as never, failed);
    return { host, failed, control: new QualityControl('high', (settings) => (ultra.on = settings.ultra)) };
  };
  const settle = () => new Promise((done) => setTimeout(done));

  it('só baixa o pedaço quando alguém o escolhe, e não desce sozinho', async () => {
    const load = vi.fn(async () => ({ dispose: vi.fn() }));
    const { host, control } = setup(load);
    for (const choice of ['low', 'medium', 'high', 'auto'] as const) control.select(choice);
    expect(load).not.toHaveBeenCalled();
    control.select('ultra');
    await settle();
    expect(host.output).not.toBeNull();
    for (let i = 0; i < 20 * 20; i++) control.frame(1 / 20);
    expect(control.label).toBe(QUALITY.ultra.label);
  });

  it('dez trocas não deixam nenhum quadro para trás', async () => {
    const made: { dispose: Mock<() => void> }[] = [];
    const { host, control } = setup(async () => {
      made.push({ dispose: vi.fn<() => void>() });
      return made.at(-1)!;
    });
    for (let i = 0; i < 10; i++) {
      control.select('ultra');
      if (i % 2) await settle(); // Nas outras, sai antes de o pedaço chegar.
      control.select('low');
    }
    await settle();
    expect(host.output).toBeNull();
    expect(made).toHaveLength(10);
    for (const { dispose } of made) expect(dispose).toHaveBeenCalledTimes(1);
  });

  it('avisa se o pedaço não baixa, a não ser que já se tenha desistido dele', async () => {
    const { host, failed, control } = setup(() => Promise.reject(new Error('sem rede')));
    control.select('ultra');
    control.select('high');
    await settle();
    expect(failed).not.toHaveBeenCalled();
    control.select('ultra');
    await settle();
    expect(failed).toHaveBeenCalledTimes(1);
    expect(host.output).toBeNull();
  });
});
