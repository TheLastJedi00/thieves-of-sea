import type { ShipConfig } from '../types';

/**
 * Bergantim: dois mastros, traquete com velas redondas e mastro grande com vela de carangueja,
 * pequena tolda na popa. 2–3 jogadores.
 */
export const brigantine: ShipConfig = {
  id: 'brigantine',
  name: 'Bergantim',
  hull: {
    length: 22,
    beam: 6,
    draft: 2.2,
    freeboard: 1.6,
    bulwark: 0.9,
    sheerBow: 1.0,
    sheerStern: 0.5,
    transom: 0.72,
    tumblehome: 0.92,
    bow: { fullness: 0.55, rake: 20, flare: 0.08, beak: 1.2, headRails: 1 },
    stations: 24,
  },
  castles: [{ from: 0, to: 0.22, height: 1.4 }],
  masts: [
    {
      s: 0.7,
      height: 17,
      radius: 0.3,
      swing: (45 * Math.PI) / 180,
      shrouds: 2.6,
      top: 7.6,
      sails: [
        { type: 'square', bottom: 2.6, top: 7.4, width: 8.5 },
        { type: 'square', bottom: 7.6, top: 11.8, width: 7 },
        { type: 'square', bottom: 12, top: 15.4, width: 5 },
      ],
    },
    {
      s: 0.38,
      height: 18,
      radius: 0.3,
      swing: (60 * Math.PI) / 180,
      shrouds: -1,
      sails: [{ type: 'gaff', bottom: 4.15, top: 13.2, length: 9, peakRise: 2.8 }],
    },
  ],
  bowsprit: { length: 6, angle: 15 },
  jib: { head: 14 },
  cannons: { perSide: 4, from: 0.35, to: 0.64, style: 'deck', traverse: (20 * Math.PI) / 180 },
  helm: { s: 0.1 },
  ladder: { s: 0.3, width: 0.45 },
  cargo: [
    { on: 'hold', s: 0.6386, x: -2.45 },
    { on: 'hold', s: 0.6386, x: 2.45 },
    { on: 'hold', s: 0.6886, x: -2.35 },
    { on: 'hold', s: 0.6886, x: 2.35 },
    { on: 'cabin', s: 0.1864, x: -1.95 },
    { on: 'cabin', s: 0.1864, x: 1.95 },
    { on: 'deck', s: 0.7, x: -2.2 },
    { on: 'deck', s: 0.7, x: 2.2 },
    { on: 'deck', s: 0.7568, x: -2.1 },
    { on: 'deck', s: 0.7568, x: 2.1 },
  ],
  anchors: 2,
  interior: {
    cabin: { castle: 0, floor: -0.8, windows: { stern: { count: 3, width: 0.75, height: 1 }, sides: [0.12] } },
    hold: { from: 0.3, to: 0.8, depth: 2.0 },
  },
  motion: { lag: 0.4, speed: 6 },
  handling: { turn: (9 * Math.PI) / 180, sail: { time: 9, slots: 2 }, brace: { time: 8, slots: 2 }, anchor: { time: 15, slots: 3 } },
  stores: { meat: 3, ball: 24, bomb: 8, plank: 16, bucket: 3 },
  colors: { paint: '#7d2828', trim: '#d4ae62' },
};
