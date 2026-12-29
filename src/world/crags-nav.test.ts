import { landWith } from './land';
import { describeLandNav } from './land-suite';
import { CRAG_ISLE } from './sample-crags';
import { solidsOf } from './solids';
import { reliefOf } from './terrain';

const land = landWith([CRAG_ISLE]);
const solids = solidsOf(reliefOf([CRAG_ISLE]), land);
describeLandNav('paredões de exemplo', [CRAG_ISLE], {
  land,
  solids,
  goals: (island) => [{ name: 'terraço', x: island.x - 95, y: 20, z: island.z - 50 }],
});
