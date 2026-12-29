import { describeContent } from '../../content-suite';
import { ISLANDS } from '../../islands';

describeContent('Ilha das Três Lagoas', ISLANDS.filter(({ id }) => id === 'tres-lagoas'), 6);
