import { describeContent } from '../../content-suite';
import { ISLANDS } from '../../islands';

// As outras três estão em `medium-cones.test.ts`, para rodarem ao mesmo tempo.
const FIELDS = ['brasa', 'enxofre', 'boca-quente', 'costa-negra'];

describeContent('Médias das Brasas, com campos de lava', ISLANDS.filter(({ id }) => FIELDS.includes(id)), 12);
