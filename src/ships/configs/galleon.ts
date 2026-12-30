import type { ShipConfig } from '../types';

/**
 * Galeão: três mastros com velas redondas e mezena latina, castelos de proa e de popa altos
 * (popa em dois níveis) e bateria de canhões abaixo do convés. 3–4 jogadores.
 */
export const galleon: ShipConfig = {
  id: 'galleon',
  name: 'Galeão',
  hull: {
    length: 34,
    beam: 9,
    draft: 3.2,
    freeboard: 2.2,
    bulwark: 1.0,
    sheerBow: 1.4,
    sheerStern: 0.8,
    transom: 0.8,
    tumblehome: 0.85,
    bow: { fullness: 0.5, rake: 18, flare: 0.055, beak: 2.6, headRails: 2 },
    stations: 32,
  },
  castles: [
    { from: 0, to: 0.3, height: 2.4 },
    { from: 0, to: 0.14, height: 4.6 },
    { from: 0.84, to: 1, height: 2.2 },
  ],
  masts: [
    {
      s: 0.76,
      height: 24,
      radius: 0.42,
      swing: (45 * Math.PI) / 180,
      shrouds: 3.6,
      top: 10,
      sails: [
        { type: 'square', bottom: 4, top: 9.8, width: 12 },
        { type: 'square', bottom: 10.2, top: 16.8, width: 10 },
        { type: 'square', bottom: 17.2, top: 21.5, width: 7 },
      ],
    },
    {
      s: 0.46,
      height: 28,
      radius: 0.48,
      swing: (45 * Math.PI) / 180,
      shrouds: 3.6,
      top: 11,
      sails: [
        { type: 'square', bottom: 3.4, top: 10.8, width: 14 },
        { type: 'square', bottom: 11.2, top: 18.8, width: 11.5 },
        { type: 'square', bottom: 19.2, top: 24.5, width: 8 },
      ],
    },
    {
      s: 0.18,
      height: 18,
      radius: 0.32,
      swing: (50 * Math.PI) / 180,
      shrouds: -0.7,
      sails: [{ type: 'lateen', bottom: 6, top: 15, length: 10 }],
    },
  ],
  bowsprit: { length: 9, angle: 25 },
  jib: { head: 15 },
  cannons: { perSide: 6, from: 0.3, to: 0.76, style: 'port', traverse: (20 * Math.PI) / 180 },
  helm: { s: 0.26 },
  ladder: { s: 0.45, width: 0.5 },
  anchors: 2,
  quarterGalleries: true,
  interior: {
    cabin: { castle: 0, floor: 0, windows: { stern: { count: 4, width: 0.9, height: 1.25 }, front: true } },
    hold: { from: 0.195, to: 0.84, depth: 2.0 },
    forecastle: { castle: 2, windows: { sides: [0.925] } },
    upperCabin: { castle: 1, windows: { stern: { count: 3, width: 0.75, height: 1 } } },
  },
  motion: { lag: 0.6, speed: 5 },
  handling: { turn: (6 * Math.PI) / 180, sail: { time: 18, slots: 3 }, brace: { time: 15, slots: 3 }, anchor: { time: 32, slots: 4 } },
  stores: { meat: 5, ball: 48, bomb: 12 },
  colors: { paint: '#1c365c', trim: '#d9aa34' },
};
