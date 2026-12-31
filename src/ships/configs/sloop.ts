import type { ShipConfig } from '../types';

/**
 * Chalupa: casco pequeno e rápido, um mastro com vela de carangueja e bujarrona, e uma tolda
 * baixa sobre a sala do capitão (de piso rebaixado). 1–2 jogadores.
 */
export const sloop: ShipConfig = {
  id: 'sloop',
  name: 'Chalupa',
  hull: {
    length: 12,
    beam: 4,
    draft: 1.4,
    freeboard: 1.3,
    bulwark: 0.8,
    sheerBow: 0.7,
    sheerStern: 0.3,
    transom: 0.8,
    tumblehome: 0.95,
    bow: { fullness: 0.6, rake: 22, flare: 0.06, beak: 0.45, headRails: 0 },
    stations: 18,
  },
  castles: [{ from: 0, to: 0.28, height: 1.1 }],
  masts: [
    {
      s: 0.62,
      height: 13,
      radius: 0.2,
      swing: (60 * Math.PI) / 180,
      shrouds: -0.4,
      sails: [{ type: 'gaff', bottom: 3.65, top: 9.8, length: 7, peakRise: 2.8 }],
    },
  ],
  bowsprit: { length: 4, angle: 12 },
  jib: { head: 11 },
  cannons: { perSide: 2, from: 0.465, to: 0.556, style: 'deck', traverse: (15 * Math.PI) / 180 },
  helm: { s: 0.12 },
  ladder: { s: 0.39, width: 0.4 },
  cargo: [
    { on: 'hold', s: 0.7875, x: -0.55 },
    { on: 'hold', s: 0.4542, x: -0.45 },
    { on: 'cabin', s: 0.2292, x: -1.35 },
    { on: 'deck', s: 0.7542, x: -1.25 },
    { on: 'deck', s: 0.6542, x: -1.4 },
    { on: 'deck', s: 0.2458, x: -1.15 },
  ],
  anchors: 1,
  interior: {
    cabin: { castle: 0, floor: -1.0, windows: { stern: { count: 2, width: 0.75, height: 0.75 } } },
    hold: { from: 0.42, to: 0.82, depth: 2.0 },
  },
  motion: { lag: 0.25, speed: 7 },
  handling: { turn: (12 * Math.PI) / 180, sail: { time: 4, slots: 2 }, brace: { time: 4, slots: 2 }, anchor: { time: 6, slots: 2 } },
  stores: { meat: 2, ball: 12, bomb: 4, plank: 10, bucket: 2 },
  colors: { paint: '#29565c', trim: '#cfa968' },
};
