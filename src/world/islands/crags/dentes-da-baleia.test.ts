import { describeContent } from '../../content-suite';
import { ISLANDS } from '../../islands';

describeContent('Dentes da Baleia', ISLANDS.filter(({ id }) => id === 'dentes-da-baleia'), 6);
