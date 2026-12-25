import { Euler, MathUtils, Object3D, PerspectiveCamera, Quaternion, Vector3 } from 'three';

/** Altura dos olhos acima do piso do anchor, em metros. */
export const EYE_HEIGHT = 1.7;
/** Campo de visão vertical em primeira pessoa, em graus. */
export const FIRST_PERSON_FOV = 75;

/** Pontos de vista em primeira pessoa: anchor do navio e rótulo do seletor de câmera. */
export const FIRST_PERSON_VIEWS = [
  { id: 'captain', anchor: 'helm', label: 'Capitão' },
  { id: 'cabin', anchor: 'captain_cabin', label: 'Sala do capitão' },
  { id: 'hold', anchor: 'hold', label: 'Porão' },
] as const;
export type FirstPersonView = (typeof FIRST_PERSON_VIEWS)[number]['id'];
/** Limite do olhar para cima e para baixo. */
export const MAX_PITCH = MathUtils.degToRad(80);
/** Radianos de giro por pixel arrastado. */
const LOOK_SPEED = 0.0045;

const _eye = new Vector3();
const _shipQuaternion = new Quaternion();
const _look = new Quaternion();
const _euler = new Euler(0, 0, 0, 'YXZ');
const _forward = new Vector3();

/**
 * Câmera em primeira pessoa num anchor do navio (timão, sala do capitão, porão), presa a
 * ele: acompanha a posição e o balanço (rolagem e arfagem). O olhar começa na direção do
 * anchor (ou da proa, se ele não tiver direção); yaw e pitch mudam arrastando com o mouse ou
 * com um dedo, só enquanto `enabled`.
 */
export class FirstPersonCamera {
  yaw = 0;
  pitch = 0;
  enabled = false;
  private ship: Object3D | null = null;
  private anchorName = 'helm';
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

  /**
   * Põe a câmera no anchor `anchorName` do navio, olhando na direção dele (só a parte
   * horizontal) ou para a proa. Sem `anchorName`, mantém o anchor atual (troca de navio).
   */
  attach(ship: Object3D, anchorName = this.anchorName): void {
    this.ship = ship;
    this.anchorName = anchorName;
    const direction = ship.getObjectByName(anchorName)?.userData.direction as Vector3 | undefined;
    _forward.copy(direction ?? new Vector3(0, 0, -1));
    // A câmera sem rotação olha para -Z: o yaw leva -Z até a direção horizontal do anchor.
    this.yaw = Math.atan2(-_forward.x, -_forward.z) + 0; // + 0 normaliza -0
    this.pitch = 0;
  }

  /** Posição dos olhos no espaço do navio, ou `null` se o navio não tiver o anchor. */
  eyeLocal(target = new Vector3()): Vector3 | null {
    const anchor = this.ship?.getObjectByName(this.anchorName);
    if (!anchor) return null;
    // Os anchors ficam em um grupo sem transformação, então a posição já está no espaço do navio.
    return target.copy(anchor.position).add(new Vector3(0, EYE_HEIGHT, 0));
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
