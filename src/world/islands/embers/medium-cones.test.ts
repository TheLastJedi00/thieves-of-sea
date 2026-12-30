import { describeContent } from '../../content-suite';
import { ISLANDS } from '../../islands';

const CONES = ['cinzeiro', 'obsidiana', 'pico-rubro'];

describeContent('Médias das Brasas, cones', ISLANDS.filter(({ id }) => CONES.includes(id)), 9);
