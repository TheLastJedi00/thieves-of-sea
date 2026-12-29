import type { PerspectiveCamera } from 'three';
import type { InputActions } from '../input/actions';
import { clamp } from '../core/math';

/** Velocidade ao começar, os limites dela e quanto muda a cada volta da roda, em m/s. */
const SPEED = { start: 20, slowest: 2, fastest: 400, turn: 1.3 } as const;
/** Menor altura acima do chão, em metros. */
const CLEARANCE = 0.3;
const STEEPEST = Math.PI / 2 - 0.02;

/** Câmera livre do painel de desenvolvimento: WASD voa para onde se olha, `E` sobe, `Q` desce, e a roda muda a velocidade. */
export class FreeCamera {
  speed: number = SPEED.start;
  private yaw = 0;
  private pitch = 0;

  constructor(private readonly camera: PerspectiveCamera) {}

  /** Parte de onde a câmera está, sem a inclinação do navio. */
  start(): void {
    const { rotation } = this.camera;
    const { x, y } = rotation.clone().reorder('YXZ');
    this.aim(y, x);
  }

  /** Vira a câmera: `yaw` 0 olha para o norte e cresce para oeste. */
  aim(yaw: number, pitch: number): void {
    [this.yaw, this.pitch] = [yaw, clamp(pitch, -STEEPEST, STEEPEST)];
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  /** `floorAt` dá a altura do chão: a câmera não entra nele. */
  update(dt: number, { move, look, actions, choice }: InputActions, floorAt: (x: number, z: number) => number): void {
    this.aim(this.yaw + look.yaw, this.pitch + look.pitch);
    // A roda para a frente acelera.
    this.speed = clamp(this.speed * SPEED.turn ** -choice.scroll, SPEED.slowest, SPEED.fastest);
    const climb = Number(actions.interact.held) - Number(actions.interactAlt.held);
    const reach = this.speed * dt;
    const { position } = this.camera;
    const [sin, cos, level] = [Math.sin(this.yaw), Math.cos(this.yaw), Math.cos(this.pitch)];
    position.x += reach * (move.x * cos - move.y * sin * level);
    position.z += reach * (-move.x * sin - move.y * cos * level);
    position.y += reach * (move.y * Math.sin(this.pitch) + climb);
    position.y = Math.max(position.y, floorAt(position.x, position.z) + CLEARANCE);
  }
}
