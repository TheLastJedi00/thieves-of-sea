import { expect, it } from 'vitest';
import { stepBody, type Surroundings } from '../player/body';
import { createBody, type Body } from '../player/frames';
import { EYE_HEIGHT, STEP_TIME } from '../player/player';
import { steadySea } from '../sea/sea-state';
import { waterHeight } from '../sea/waves';
import { nearestBeach } from './dev-places';
import { ISLANDS } from './islands';
import { landSpace } from './land-space';

const NOW = 31_400_000;

it('de 20 m da praia de cada ilha, só nadando e andando em frente, chega-se à areia seca', () => {
  const sea = steadySea('coast');
  const around: Surroundings = { land: landSpace(), waterAt: (x, z, t) => waterHeight(sea, x, z, t) };
  const stuck: string[] = [];
  let tried = 0;
  for (const island of ISLANDS) {
    const beach = nearestBeach(island);
    if (!beach || Math.hypot(beach.at.x - island.x, beach.at.z - island.z) > island.radius + island.shoal) continue;
    const { at, seaward } = beach;
    const [x, z] = [at.x + Math.sin(seaward) * 20, at.z - Math.cos(seaward) * 20];
    tried++;
    let body: Body = { ...createBody('world', x, 0.25 - EYE_HEIGHT, z, -seaward + Math.PI), mode: 'swim', grounded: false };
    // Metade do caminho, com folga de sobra: 40 s para 20 m.
    for (let i = 0; i < 40 * 60 && !(body.grounded && body.y > 0.2); i++) ({ body } = stepBody(body, { moveX: 0, moveY: 1 }, around, NOW + i * STEP_TIME));
    if (!body.grounded || body.y <= 0.2) stuck.push(`${island.name}: ${body.mode} em ${body.x.toFixed(1)}, ${body.y.toFixed(2)}, ${body.z.toFixed(1)}`);
  }
  expect(tried).toBeGreaterThan(40);
  expect(stuck).toEqual([]);
}, 60_000);
