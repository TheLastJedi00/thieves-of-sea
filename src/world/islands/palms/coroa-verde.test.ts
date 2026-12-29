import { describeContent } from '../../content-suite';
import { ISLANDS } from '../../islands';

describeContent('Coroa Verde', ISLANDS.filter(({ id }) => id === 'coroa-verde'), 6);
