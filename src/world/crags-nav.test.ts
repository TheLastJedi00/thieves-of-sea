import { describeCliffs } from './cliff-suite';
import { landWith } from './land';
import { describeLandNav, summitOf } from './land-suite';
import { CRAG_ISLE } from './sample-crags';
import { solidsOf } from './solids';
import { reliefOf } from './terrain';

const land = landWith([CRAG_ISLE]);
const solids = solidsOf(reliefOf([CRAG_ISLE]), land);
describeCliffs('ilha de exemplo', [CRAG_ISLE], { land, solids });
describeLandNav('paredões de exemplo', [CRAG_ISLE], { land, solids, goals: (island) => [summitOf(island, land)] });
