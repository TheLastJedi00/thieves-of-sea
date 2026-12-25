import { Euler, MathUtils, Object3D, PerspectiveCamera, Quaternion, Vector3 } from 'three';

/** Altura dos olhos do capitão acima do convés, em metros. */
export const EYE_HEIGHT = 1.7;
/** Campo de visão vertical em primeira pessoa, em graus. */
export const CAPTAIN_FOV = 75;
/** Limite do olhar para cima e para baixo. */
export const MAX_PITCH = MathUtils.degToRad(80);
/** Radianos de giro por pixel arrastado. */
const LOOK_SPEED = 0.0045;

const _eye = new Vector3();
const _shipQuaternion = new Quaternion();
const _look = new Quaternion();
const _euler = new Euler(0, 0, 0, 'YXZ');

/**
 * Câmera em primeira pessoa no timão (anchor `helm`), presa ao navio: acompanha a posição
 * e o balanço (rolagem e arfagem) dele. O olhar (yaw e pitch) é relativo à proa do navio
 * e muda arrastando com o mouse ou com um dedo, só enquanto `enabled`.
 */
export class CaptainCamera {
  yaw = 0;
  pitch = 0;
  enabled = false;
  private ship: Object3D | null = null;
  private pointerId: number | null = null;
  private lastX = 0;
  private lastY = 0;

  constructor(
    private readonly camera: PerspectiveCamera,
    domElement: HTMLElement,
  ) {
    domElement.addEventListener('pointerdown', (event) => {
      if (!this.enabled || this.pointerId !== null) return;
      this.pointerId = event.pointerId;
      this.lastX = event.clientX;
      this.lastY = event.clientY;
      domElement.setPointerCapture(event.pointerId);
    });
    domElement.addEventListener('pointermove', (event) => {
      if (event.pointerId !== this.pointerId) return;
      this.look(event.clientX - this.lastX, event.clientY - this.lastY);
      this.lastX = event.clientX;
      this.lastY = event.clientY;
    });
    const release = (event: PointerEvent) => {
      if (event.pointerId !== this.pointerId) return;
      this.pointerId = null;
      if (domElement.hasPointerCapture(event.pointerId)) domElement.releasePointerCapture(event.pointerId);
    };
    domElement.addEventListener('pointerup', release);
    domElement.addEventListener('pointercancel', release);
  }

  /** Gira o olhar por um arrasto de `dx`, `dy` pixels (arrastar para a direita olha à direita). */
  look(dx: number, dy: number): void {
    this.yaw -= dx * LOOK_SPEED;
    this.pitch = MathUtils.clamp(this.pitch - dy * LOOK_SPEED, -MAX_PITCH, MAX_PITCH);
  }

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
