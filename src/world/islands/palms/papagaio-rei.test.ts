import { describeContent } from '../../content-suite';
import { ISLANDS } from '../../islands';

describeContent('Ilha do Papagaio-Rei', ISLANDS.filter(({ id }) => id === 'papagaio-rei'), 6);
