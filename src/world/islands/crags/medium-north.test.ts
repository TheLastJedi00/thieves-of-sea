import { describeContent } from '../../content-suite';
import { ISLANDS } from '../../islands';

const GROUP = ['eco', 'arco-do-vento'];

describeContent('Médias dos Rochedos, norte', ISLANDS.filter(({ id }) => GROUP.includes(id)), 6);
