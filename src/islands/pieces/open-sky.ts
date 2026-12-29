import type { Vector3 } from 'three';
import type { Island } from '../../world/islands';
import type { Land } from '../../world/land';
import { archPieces } from '../../world/pieces/arch';
import { smoothstep } from '../../core/math';
import { BOUNCE } from '../terrain-material';

/** Quanto céu se vê de um ponto do mundo, de 0 a 1, para quem olha na direção `n`. */
export type SkyAt = (x: number, y: number, z: number, n: Readonly<Vector3>) => number;

/** Rumos e distâncias em que se procura o que tapa o céu, em metros. */
const AZIMUTHS = 8;
const FAR = [2.5, 6, 14, 32] as const;
/** Lado das casas em que os pontos dividem o mesmo horizonte, e das que dividem a mesma altura do terreno. */
const CELL = 2;
const GROUND = 4;
const keyOf = (i: number, j: number): number => (i + 0x8000) * 0x10000 + (j + 0x8000);
/** Céu de um teto, que só recebe a luz devolvida pelo chão. */
const BELOW = 0.55;
/** Luz que sobra no canto entre a parede e o chão, e até que altura ele escurece. */
const CORNER = { least: 0.7, height: 3.5 } as const;

const DIRECTIONS = Array.from({ length: AZIMUTHS }, (_, k): readonly [number, number] => [Math.sin((2 * Math.PI * k) / AZIMUTHS), Math.cos((2 * Math.PI * k) / AZIMUTHS)]);

/** O que há em volta de uma casa, por rumo e distância. */
interface Around {
  readonly ground: Float32Array;
  /** Vão e topo do arco por cima do ponto; sem arco, infinito e zero. */
  readonly soffit: Float32Array;
  readonly top: Float32Array;
}

/** Luz que chega de um rumo entre a elevação `from` e o alto, para uma face com `a` de frente para ele e `up` para cima. */
const lightAbove = (a: number, up: number, from: number): number => Math.max(0, a * ((Math.PI / 2 - from) / 2 - Math.sin(2 * from) / 4) + (up * Math.cos(from) ** 2) / 2);

/**
 * Céu a descoberto no relevo rochoso de uma ilha, do terreno e dos arcos: o fundo de um desfiladeiro, o vão de um
 * arco e o pé de uma parede escurecem sem sombra projetada. As camadas da própria face ficam para a pintura.
 */
export function openSky(island: Island, { terrainAt }: Pick<Land, 'terrainAt'>): SkyAt {
  const arches = archPieces(island).map(({ x, z, heading, rock }) => ({ x, z, sin: Math.sin(heading), cos: Math.cos(heading), rock }));
  const known = new Map<number, Around>();
  const heights = new Map<number, number>();
  /** Altura da casa do ponto. Sem a folha da ilha na memória, cada leitura refaz a conta do relevo. */
  const heightAt = (x: number, z: number, side: number): number => {
    const [i, j] = [(Math.round(x / side) * side) / 2, (Math.round(z / side) * side) / 2];
    const key = keyOf(i, j);
    let height = heights.get(key);
    if (height === undefined) heights.set(key, (height = terrainAt(2 * i, 2 * j)));
    return height;
  };
  const around = (x: number, z: number): Around => {
    const [i, j] = [Math.round(x / CELL), Math.round(z / CELL)];
    const key = keyOf(i, j);
    let found = known.get(key);
    if (found) return found;
    const size = AZIMUTHS * FAR.length;
    found = { ground: new Float32Array(size), soffit: new Float32Array(size).fill(Infinity), top: new Float32Array(size) };
    for (let k = 0; k < size; k++) {
      const [dx, dz] = DIRECTIONS[Math.floor(k / FAR.length)];
      const far = FAR[k % FAR.length];
      const [px, pz] = [i * CELL + dx * far, j * CELL + dz * far];
      found.ground[k] = heightAt(px, pz, far < 2 * GROUND ? GROUND / 2 : GROUND);
      for (const { x: ax, z: az, sin, cos, rock } of arches) {
        const [across, u] = [(px - ax) * cos + (pz - az) * sin, (px - ax) * sin - (pz - az) * cos];
        if (Math.abs(across) > rock.depth / 2 || Math.abs(u) > rock.length / 2) continue;
        found.soffit[k] = rock.soffit(u);
        found.top[k] = rock.top;
      }
    }
    known.set(key, found);
    return found;
  };

  return (x, y, z, n) => {
    const { ground, soffit, top } = around(x, z);
    const ceiling = n.y < -0.5;
    let [seen, all] = [0, 0];
    let floor = -Infinity;
    for (let k = 0; k < AZIMUTHS; k++) {
      const [dx, dz] = DIRECTIONS[k];
      const a = ceiling ? 1 : dx * n.x + dz * n.z;
      const up = ceiling ? 0 : Math.max(0, n.y);
      const whole = lightAbove(a, up, 0);
      if (a > 0.5) floor = Math.max(floor, ground[k * FAR.length]);
      if (whole === 0) continue;
      // Tangentes das elevações: o terreno mais alto, e de onde a onde o arco tapa.
      let [horizon, low, high] = [0, Infinity, 0];
      for (let m = 0; m < FAR.length; m++) {
        const at = k * FAR.length + m;
        horizon = Math.max(horizon, (ground[at] - y) / FAR[m]);
        if (y >= soffit[at]) continue;
        low = Math.min(low, (soffit[at] - y) / FAR[m]);
        high = Math.max(high, (top[at] - y) / FAR[m]);
      }
      all += whole;
      let light = horizon === 0 ? whole : lightAbove(a, up, Math.atan(horizon));
      if (high > horizon && low < high) light -= Math.max(0, lightAbove(a, up, Math.atan(Math.max(horizon, low))) - lightAbove(a, up, Math.atan(high)));
      seen += Math.max(0, light);
    }
    const open = all > 0 ? BOUNCE + ((1 - BOUNCE) * seen) / all : 1;
    if (ceiling) return BELOW * open;
    return Math.abs(n.y) > 0.6 ? open : open * (CORNER.least + (1 - CORNER.least) * smoothstep(0, CORNER.height, y - floor));
  };
}
