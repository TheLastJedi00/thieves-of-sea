import { Euler, MathUtils, Object3D, PerspectiveCamera, Quaternion, Vector3 } from 'three';

/** Altura dos olhos do capitão acima do convés, em metros. */
export const EYE_HEIGHT = 1.7;
/** Campo de visão vertical em primeira pessoa, em graus. */
export const CAPTAIN_FOV = 75;
/** Limite do olhar para cima e para baixo. */
export const MAX_PITCH = MathUtils.degToRad(80);

const _eye = new Vector3();
const _shipQuaternion = new Quaternion();
const _look = new Quaternion();
const _euler = new Euler(0, 0, 0, 'YXZ');

/**
 * Câmera em primeira pessoa no timão (anchor `helm`), presa ao navio: acompanha a posição
 * e o balanço (rolagem e arfagem) dele. O olhar (yaw e pitch) é relativo à proa do navio.
 */
export class CaptainCamera {
  yaw = 0;
  pitch = 0;
  private ship: Object3D | null = null;

  constructor(private readonly camera: PerspectiveCamera) {}

  /** Coloca o capitão no timão do navio, olhando para a proa. */
  attach(ship: Object3D): void {
    this.ship = ship;
    this.yaw = 0;
    this.pitch = 0;
  }

  /** Posição dos olhos no espaço do navio, ou `null` se o navio não tiver timão. */
  eyeLocal(target = new Vector3()): Vector3 | null {
    const helm = this.ship?.getObjectByName('helm');
    if (!helm) return null;
    // Os anchors ficam em um grupo sem transformação, então a posição já está no espaço do navio.
    return target.copy(helm.position).add(new Vector3(0, EYE_HEIGHT, 0));
  }

  update(): void {
    const ship = this.ship;
    if (!ship || !this.eyeLocal(_eye)) return;
    ship.updateMatrixWorld(true);
    ship.localToWorld(_eye);
    this.camera.position.copy(_eye);
    ship.getWorldQuaternion(_shipQuaternion);
    _euler.set(this.pitch, this.yaw, 0);
    // A proa do navio fica em -Z, como a direção da câmera sem rotação.
    this.camera.quaternion.copy(_shipQuaternion).multiply(_look.setFromEuler(_euler));
  }
}
