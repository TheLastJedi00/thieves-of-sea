import { describeContent } from '../../content-suite';
import { ISLANDS } from '../../islands';

describeContent('Caldeira Partida', ISLANDS.filter(({ id }) => id === 'caldeira-partida'), 5);
