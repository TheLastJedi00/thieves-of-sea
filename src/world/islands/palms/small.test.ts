import { describeContent } from '../../content-suite';
import { ISLANDS } from '../../islands';

describeContent('Pequenas das Palmeiras', ISLANDS.filter(({ kind, region }) => kind === 'small' && region === 'palms'), 13);
