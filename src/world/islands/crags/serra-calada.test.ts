import { describeContent } from '../../content-suite';
import { ISLANDS } from '../../islands';

describeContent('Serra Calada', ISLANDS.filter(({ id }) => id === 'serra-calada'), 6);
