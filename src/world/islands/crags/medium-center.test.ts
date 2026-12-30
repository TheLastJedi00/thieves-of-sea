import { describeContent } from '../../content-suite';
import { ISLANDS } from '../../islands';

const GROUP = ['escadaria', 'sentinela', 'lombo-de-pedra'];

describeContent('Médias dos Rochedos, meio e oeste', ISLANDS.filter(({ id }) => GROUP.includes(id)), 9);
