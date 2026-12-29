import { describeContent } from '../../content-suite';
import { ISLANDS } from '../../islands';

const SOUTH = ['areia-mansa', 'baia-da-tartaruga', 'rede'];

describeContent('Médias do sul das Palmeiras', ISLANDS.filter(({ id }) => SOUTH.includes(id)), 9);
