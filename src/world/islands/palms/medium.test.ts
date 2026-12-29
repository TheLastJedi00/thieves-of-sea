import { describeContent } from '../../content-suite';
import { ISLANDS } from '../../islands';

// As outras três estão em `medium-south.test.ts`, para rodarem ao mesmo tempo.
const NORTH = ['coco-torto', 'mangue-fundo', 'ponta-do-caju', 'violeiro'];

describeContent('Médias do norte das Palmeiras', ISLANDS.filter(({ id }) => NORTH.includes(id)), 12);
