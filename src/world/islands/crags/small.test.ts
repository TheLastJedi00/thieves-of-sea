import { describeContent } from '../../content-suite';
import { ISLANDS } from '../../islands';

describeContent('Pequenas dos Rochedos', ISLANDS.filter(({ kind, region }) => kind === 'small' && region === 'crags'), 13);
