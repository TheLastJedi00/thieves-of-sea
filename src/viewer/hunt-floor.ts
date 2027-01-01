import { Hunt, type HuntPort, type HuntSession } from './hunt';
import { TreasureMap } from './treasure-map';

/** Abre a caça ao tesouro desta viagem. O mapa entra em `container`. */
export const openHunt = ({ container, ...port }: Omit<HuntPort, 'map'> & { readonly container: HTMLElement }, session: HuntSession): Hunt =>
  new Hunt({ ...port, map: (events) => new TreasureMap(container, events) }, session);
