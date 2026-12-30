import { describeContent } from '../../content-suite';
import { ISLANDS } from '../../islands';

describeContent('Postos das Brasas', ISLANDS.filter(({ kind, region }) => kind === 'outpost' && region === 'embers'), 0);
