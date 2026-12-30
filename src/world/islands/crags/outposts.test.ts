import { describeContent } from '../../content-suite';
import { ISLANDS } from '../../islands';

describeContent('Postos dos Rochedos', ISLANDS.filter(({ kind, region }) => kind === 'outpost' && region === 'crags'), 3);
