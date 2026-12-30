import { describeContent } from '../../content-suite';
import { ISLANDS } from '../../islands';

describeContent('Forja Velha', ISLANDS.filter(({ id }) => id === 'forja-velha'), 5);
