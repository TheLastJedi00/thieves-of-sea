import { describe, expect, it } from 'vitest';
import { describeIslands, digProblems, findProblems, harborProblems } from './island-suite';
import { ISLANDS, type Island } from './islands';
import { landWith } from './land';
import { digSpotsOf, findSpotsOf, harborOf } from './places';
import { SAMPLE } from './sample-island';

const land = landWith([SAMPLE]);

describeIslands('todo o mapa', ISLANDS);
describeIslands('ilha de exemplo', [SAMPLE], { land, complete: true, finds: 3 });

describe('porto', () => {
  it('sai do ponto de atracação e da esplanada, no mundo e em radianos', () => {
    const harbor = harborOf(SAMPLE)!;
    expect(harbor.island).toBe(SAMPLE.id);
    expect(harbor.berth).toEqual({ x: SAMPLE.x, z: SAMPLE.z + 105, heading: 0 });
    expect(harbor.plaza).toEqual({ x: SAMPLE.x, y: 2.5, z: SAMPLE.z + 14, heading: Math.PI, width: 64, depth: 40 });
    // O cais fica na costa à proa, olhando para o navio; o canal começa à popa, além do baixio.
    expect(harbor.quay.x).toBeCloseTo(SAMPLE.x);
    expect(harbor.quay.z).toBeCloseTo(SAMPLE.z + 50);
    expect(harbor.quay.heading).toBeCloseTo(Math.PI);
    expect(harbor.approach).toEqual({ x: SAMPLE.x, z: SAMPLE.z + 230, heading: 0 });
  });

  it('usa o cais e a entrada dos dados, quando há', () => {
    const { quay, approach } = harborOf({ ...SAMPLE, quay: { x: 10, z: 50, heading: 180 }, approach: { x: 0, z: 260, heading: -10 } })!;
    expect(quay).toEqual({ x: SAMPLE.x + 10, z: SAMPLE.z + 50, heading: Math.PI });
    expect(approach.z).toBe(SAMPLE.z + 260);
    expect(approach.heading).toBeCloseTo((350 * Math.PI) / 180);
  });

  it('não existe fora dos postos nem antes de a esplanada ser escrita', () => {
    expect(harborOf({ ...SAMPLE, plaza: undefined })).toBeNull();
    expect(harborOf({ ...SAMPLE, berth: undefined })).toBeNull();
  });
});

describe('suíte de verificação', () => {
  const problems = (changes: Partial<Island>): string => {
    const island = { ...SAMPLE, ...changes };
    const own = landWith([island]);
    const harbor = harborOf(island);
    return [...(harbor ? harborProblems(island, harbor, own) : []), ...findProblems(island, own), ...digProblems(island, own)].join('; ');
  };

  it('acusa cada medida de porto que falta', () => {
    expect(problems({})).toBe('');
    expect(problems({ channels: [] })).toMatch(/à frente do cais.*em volta do navio.*no canal/);
    expect(problems({ channels: SAMPLE.channels!.filter((_, i) => i !== 1) })).toMatch(/^[\d.]+ m de água no canal$/);
    expect(problems({ plaza: { ...SAMPLE.plaza!, width: 50 } })).toContain('esplanada de 50 × 40 m');
    expect(problems({ plaza: { ...SAMPLE.plaza!, height: 5 } })).toContain('5.00 m de altura');
    expect(problems({ plaza: { ...SAMPLE.plaza!, z: -60 } })).toContain('do cais à esplanada');
    expect(problems({ berth: { x: 0, z: 125, heading: 0 } })).toContain('75 m do navio ao cais');
    expect(problems({ quay: { x: 0, z: 35, heading: 180 } })).toContain('fora da linha da água');
    expect(problems({ approach: { x: 0, z: 150, heading: 0 } })).toContain('não chega ao mar aberto');
  });

  it('acusa achado e lugar de cavar mal postos', () => {
    const beach = { kind: 'beach', x: 90, z: 125, heading: 0 } as const;
    expect(problems({ finds: [{ ...beach, id: 'Praia' }] })).toContain('fora do padrão');
    expect(problems({ finds: [{ ...beach, id: 'praia.1', y: 9 }] })).toContain('do chão');
    expect(problems({ finds: [{ ...beach, id: 'praia.1', x: 0 }] })).toContain("debaixo d'água");
    expect(problems({ finds: [{ ...beach, id: 'praia.1', x: 300 }] })).toContain('fora da ilha');
    expect(problems({ digs: [[100, 60]] })).toBe('1 lugares de cavar');
    const digs = SAMPLE.digs!.slice(1);
    expect(problems({ digs: [...digs, [20, -45]] })).toContain('inclinação');
    expect(problems({ digs: [...digs, [-110, -40]] })).toMatch(/do mar.*em mud/);
  });
});

describe('achados e lugares de cavar', () => {
  it('ficam no mundo, com o id da ilha e a altura do terreno ou a dos dados', () => {
    const [beach, , grotto] = findSpotsOf(SAMPLE, land);
    expect(beach).toMatchObject({ id: 'ilha-de-exemplo.praia.1', island: 'ilha-de-exemplo', kind: 'beach', x: SAMPLE.x + 90, z: SAMPLE.z + 125 });
    expect(beach.y).toBe(land.terrainAt(beach.x, beach.z));
    expect(beach.heading).toBeCloseTo((150 * Math.PI) / 180);
    expect(grotto.y).toBe(3);
    const [dig] = digSpotsOf(SAMPLE, land);
    expect(dig).toEqual({ id: 'ilha-de-exemplo.cavar.1', x: SAMPLE.x + 100, y: land.terrainAt(SAMPLE.x + 100, SAMPLE.z + 60), z: SAMPLE.z + 60 });
  });
});
