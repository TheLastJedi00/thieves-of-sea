import { ConeGeometry, Group, Mesh, MeshLambertMaterial, Vector3, type Object3D } from 'three';
import { applyAtmosphere } from '../lighting/atmosphere-material';

/** Altura, raio e distância, em metros, e quanto cada uma fica para o lado da proa, em radianos. */
const SHAPES = [
  { height: 60, radius: 150, distance: 2000, aside: -0.1 },
  { height: 5, radius: 40, distance: 1000, aside: 0.1 },
];

/** Formas provisórias no lugar das ilhas, só no painel `?dev`, para conferir o alcance da visão. */
export class Silhouettes extends Group {
  constructor() {
    super();
    const material = applyAtmosphere(new MeshLambertMaterial({ color: '#4d6b3c' }));
    for (const { height, radius } of SHAPES) this.add(new Mesh(new ConeGeometry(radius, height, 24).translate(0, height / 2, 0), material));
    this.visible = false;
  }

  /** Põe as formas à frente da proa do navio, ou as tira com `null`. */
  show(ship: Object3D | null): void {
    this.visible = ship !== null;
    if (!ship) return;
    const bow = new Vector3(0, 0, -1).applyQuaternion(ship.quaternion);
    SHAPES.forEach(({ distance, aside }, i) => {
      const heading = Math.atan2(bow.x, -bow.z) + aside;
      this.children[i].position.set(ship.position.x + Math.sin(heading) * distance, 0, ship.position.z - Math.cos(heading) * distance);
    });
  }
}
