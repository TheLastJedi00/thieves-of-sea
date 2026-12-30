import { describeContent } from '../../content-suite';
import { ISLANDS } from '../../islands';

describeContent('Monte Trovão', ISLANDS.filter(({ id }) => id === 'monte-trovao'), 5);
