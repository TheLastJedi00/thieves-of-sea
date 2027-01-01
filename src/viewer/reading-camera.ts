import { Matrix4, Quaternion, Vector3, type Object3D, type PerspectiveCamera } from 'three';
import { DRAG_SPAN } from '../controls/chart-table';
import { clamp, lerp, smoothstep } from '../core/math';
import { DRAG_LOOK_SPEED, type Look } from '../input/actions';
import { CHART_SIZE } from '../controls/chart';
import { FIRST_PERSON_FOV } from './first-person';

/** Tempo para se inclinar sobre a mesa, e para se erguer dela, em segundos. */
export const READING_TIME = 0.4;
/** Distância dos olhos ao mapa, em metros: abaixo das luminárias e do teto mais baixo. */
const DISTANCE = 0.85;
/** Inclinação do olhar, em radianos: quem lê está do lado da proa. */
const LEAN = 0.14;
/** Parte da tela que o mapa ocupa. */
const FILL = 0.95;

/** Olhos sobre a mesa, a partir do meio do tampo, no espaço do navio. */
const EYE = new Vector3(0, Math.cos(LEAN), -Math.sin(LEAN)).multiplyScalar(DISTANCE);
/** O alto da tela é a popa, que é o norte do mapa. */
const LOOK = new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(EYE, new Vector3(), new Vector3(0, 0, 1)));
/** Cantos do mapa no espaço da câmera, como tangentes na largura e na altura. */
const CORNERS = [-1, 1].flatMap((x) =>
  [-1, 1].map((z) => {
    const p = new Vector3((x * CHART_SIZE.x) / 2, 0, (z * CHART_SIZE.z) / 2).sub(EYE).applyQuaternion(LOOK.clone().invert());
    return { x: Math.abs(p.x / p.z), y: Math.abs(p.y / p.z) };
  }),
);

/** Campo de visão vertical, em graus, em que o mapa inteiro cabe na tela. */
const fieldOfView = (aspect: number): number => (Math.atan(Math.max(...CORNERS.map(({ x, y }) => Math.max(y, x / aspect))) / FILL) * 360) / Math.PI;

const _eye = new Vector3();
const _look = new Quaternion();

/**
 * Inclina a câmera sobre a mesa enquanto alguém lê o mapa. Parte da câmera em primeira pessoa já
 * posta no quadro, e volta a ela. O mapa é plano: o campo de visão aberto do retrato não o entorta.
 */
export class ReadingCamera {
  private progress = 0;

  constructor(private readonly camera: PerspectiveCamera) {}

  /** Quanto já se inclinou, de 0 a 1. */
  get amount(): number {
    return smoothstep(0, 1, this.progress);
  }

  /** Ajusta o giro de um arrasto para o mapa seguir o dedo, seja qual for a tela, de `height` pixels de altura. */
  drag({ yaw, pitch }: Look, height: number): Look {
    const chartHeight = (height * CHART_SIZE.z) / (2 * DISTANCE * Math.tan((this.camera.fov * Math.PI) / 360));
    const scale = DRAG_SPAN / (DRAG_LOOK_SPEED * chartHeight);
    return { yaw: yaw * scale, pitch: pitch * scale };
  }

  /** `table`: meio do tampo, no espaço do navio. */
  update(dt: number, reading: boolean, ship: Object3D, table: Vector3): void {
    if (!reading && this.progress === 0) return;
    this.progress = clamp(this.progress + ((reading ? 1 : -1) * dt) / READING_TIME, 0, 1);
    const { camera, amount } = this;
    camera.position.lerp(ship.localToWorld(_eye.copy(table).add(EYE)), amount);
    camera.quaternion.slerp(ship.getWorldQuaternion(_look).multiply(LOOK), amount);
    this.setFov(lerp(FIRST_PERSON_FOV, fieldOfView(camera.aspect), amount));
  }

  /** Volta já aos olhos do jogador (troca de navio). */
  reset(): void {
    if (this.progress === 0) return;
    this.progress = 0;
    this.setFov(FIRST_PERSON_FOV);
  }

  private setFov(fov: number): void {
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }
}
