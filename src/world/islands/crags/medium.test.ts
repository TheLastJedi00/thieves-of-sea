import { describeContent } from '../../content-suite';
import { ISLANDS } from '../../islands';

const GROUP = ['corvo', 'penhasco-gemeo'];

describeContent('Médias dos Rochedos, leste', ISLANDS.filter(({ id }) => GROUP.includes(id)), 6);
