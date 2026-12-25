import { brigantine } from './configs/brigantine';
import { galleon } from './configs/galleon';
import { sloop } from './configs/sloop';
import type { ShipConfig } from './types';

export { buildShip } from './build-ship';
export type { ShipConfig } from './types';

/** Navios disponíveis, na ordem do seletor. */
export const SHIPS: readonly ShipConfig[] = [sloop, brigantine, galleon];
