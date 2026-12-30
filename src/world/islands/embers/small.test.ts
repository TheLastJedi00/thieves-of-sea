import { describeContent } from '../../content-suite';
import { ISLANDS } from '../../islands';

describeContent('Pequenas das Brasas', ISLANDS.filter(({ kind, region }) => kind === 'small' && region === 'embers'), 13);
