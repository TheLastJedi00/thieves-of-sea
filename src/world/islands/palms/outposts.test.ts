import { describeContent } from '../../content-suite';
import { ISLANDS } from '../../islands';

describeContent('Postos do Mar do Meio e das Palmeiras', ISLANDS.filter(({ kind, region }) => kind === 'outpost' && (region === 'middle' || region === 'palms')), 4);
