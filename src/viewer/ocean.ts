import { BufferAttribute, Mesh, MeshLambertMaterial, PlaneGeometry } from 'three';

interface Wave {
  amplitude: number;
  /** Número de onda (2π / comprimento). */
  k: number;
  dirX: number;
  dirZ: number;
  speed: number;
}

const WAVES: Wave[] = [
  { amplitude: 0.4, k: 0.08, dirX: 0.8, dirZ: 0.6, speed: 0.9 },
  { amplitude: 0.25, k: 0.15, dirX: -0.3, dirZ: 0.95, speed: 1.3 },
  { amplitude: 0.12, k: 0.31, dirX: 0.7, dirZ: -0.7, speed: 2.1 },
];

/** Soma das amplitudes: altura máxima que a água pode atingir acima ou abaixo de y = 0. */
export const MAX_WAVE_HEIGHT = WAVES.reduce((sum, w) => sum + w.amplitude, 0);

/** Altura da superfície da água no ponto (x, z) no instante t. */
export function oceanHeight(x: number, z: number, t: number): number {
  let h = 0;
  for (const w of WAVES) h += w.amplitude * Math.sin(w.k * (x * w.dirX + z * w.dirZ) + t * w.speed);
  return h;
}

/** Plano de água low-poly cujos vértices seguem `oceanHeight`; as faces planas vêm do flat shading. */
export class Ocean extends Mesh<PlaneGeometry, MeshLambertMaterial> {
  constructor(size = 600, segments = 48) {
    const geometry = new PlaneGeometry(size, size, segments, segments);
    geometry.rotateX(-Math.PI / 2);
    super(geometry, new MeshLambertMaterial({ color: '#2f7896', flatShading: true }));
    this.name = 'ocean';
    this.update(0);
  }

  update(time: number): void {
    const position = this.geometry.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < position.count; i++) {
      position.setY(i, oceanHeight(position.getX(i), position.getZ(i), time));
    }
    position.needsUpdate = true;
  }
}
