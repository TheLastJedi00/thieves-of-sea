import { ShaderLib, Vector3, type MeshLambertMaterial, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { v3, type MeshBuilder } from '../core/mesh-builder';
import { IslandTextures } from '../textures/island-textures';
import { ISLANDS } from '../world/islands';
import { finish } from '../world/work-queue';
import { PULSE_SLOTS, PULSE_UNIFORMS, pulseSlot, setPulse } from './heat-glow';
import { islandPaint, type IslandPiece } from './pieces/piece';
import { createPieceMaterial, createPieceUniforms } from './pieces/piece-material';
import { packPiece } from './pieces/packed-mesh';
import { createTerrainMaterial, createTerrainUniforms } from './terrain-material';

const islandOf = (id: string) => ISLANDS.find((island) => island.id === id)!;

const compiled = (material: MeshLambertMaterial) => {
  const { vertexShader, fragmentShader } = ShaderLib.lambert;
  const shader = { uniforms: {} as Record<string, unknown>, vertexShader, fragmentShader };
  material.onBeforeCompile(shader as unknown as WebGLProgramParametersWithUniforms, null as unknown as WebGLRenderer);
  return shader;
};

describe('pulso dos vulcões', () => {
  afterEach(() => PULSE_UNIFORMS.islandPulses.value.fill(1));

  it('cada vulcão tem o próprio lugar, e as outras ilhas ficam em 1', () => {
    const volcanoes = ['monte-trovao', 'garganta-do-diabo', 'boca-quente', 'brasa'] as const;
    const slots = volcanoes.map((id) => pulseSlot(islandOf(id)));
    expect(new Set(slots).size).toBe(volcanoes.length);
    for (const slot of slots) expect(slot > 0 && slot < PULSE_SLOTS).toBe(true);
    expect(pulseSlot(islandOf('forja-velha'))).toBe(0);
    setPulse('brasa', 1.3);
    expect(PULSE_UNIFORMS.islandPulses.value.filter((pulse) => pulse !== 1)).toEqual([1.3]);
    expect(PULSE_UNIFORMS.islandPulses.value[0]).toBe(1);
  });

  it('chega ao terreno e às peças pelo mesmo uniform', () => {
    const { uniforms } = new IslandTextures();
    for (const material of [createTerrainMaterial(createTerrainUniforms(), uniforms), createPieceMaterial(createPieceUniforms(), uniforms)]) {
      expect(compiled(material).uniforms.islandPulses).toBe(PULSE_UNIFORMS.islandPulses);
    }
  });
});

describe('calor nos materiais', () => {
  it('sem calor, nada se soma à cor de antes', () => {
    const { uniforms } = new IslandTextures();
    for (const [material, heat] of [
      [createTerrainMaterial(createTerrainUniforms(), uniforms), 'heat'],
      [createPieceMaterial(createPieceUniforms(), uniforms), 'vPieceHeat'],
    ] as const) {
      const added = compiled(material).fragmentShader.split('\n').filter((line) => line.includes('totalEmissiveRadiance +='));
      expect(added).toHaveLength(1);
      expect(added[0].startsWith(`if (${heat} > 0.0) `)).toBe(true);
    }
  });

  it('o calor da peça vai no vértice, e a fria guarda zero', () => {
    const build = (b: MeshBuilder): void => b.tri(v3(0, 0, 0), v3(0, 0, 4), v3(4, 0, 0), islandPaint('lavaFlow', '#2e282b'));
    const piece = { id: 'brasa.fenda', island: 'brasa', kind: 'rock', x: 0, y: 0, z: 0, heading: 1, nav: {}, obstacles: [], holes: [], build } as unknown as IslandPiece;
    const heats = (one: IslandPiece): number[] => Array.from(finish(packPiece(one)).tint.filter((_, i) => i % 4 === 3));
    expect(heats(piece).every((heat) => heat === 0)).toBe(true);
    // No espaço da peça, antes do rumo.
    expect(heats({ ...piece, heat: ({ x }: Vector3) => x / 4 })).toEqual([0, 0, 255]);
  });
});
