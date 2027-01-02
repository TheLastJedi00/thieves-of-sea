import './scope.css';
import type { PerspectiveCamera } from 'three';
import type { Lens } from '../atmosphere/sight';
import { clamp, lerp, smoothstep } from '../core/math';
import type { Look } from '../input/actions';
import { scopePixels, SCOPE_SIZE } from '../textures/scope-art';
import { FIRST_PERSON_FOV } from './first-person';

/** Quantas vezes a luneta aproxima, e os segundos até abrir. */
export const SCOPE_ZOOM = 5;
export const SCOPE_TIME = 0.2;
const half = (fov: number): number => Math.tan((fov * Math.PI) / 360);
/** Campo de visão vertical pela luneta, em graus. */
export const SCOPE_FOV = (Math.atan(half(FIRST_PERSON_FOV) / SCOPE_ZOOM) * 360) / Math.PI;
/** Daqui em diante, o que se vê é o vidro. */
const THROUGH = 0.6;

/** O que a luneta põe na tela. */
export interface ScopeGlass {
  show(open: boolean): void;
}

/** O vidro desenhado uma vez só, esticado sem filtro: a rachadura fica sempre no mesmo lugar. */
export function createGlass(container: HTMLElement): ScopeGlass {
  const canvas = document.createElement('canvas');
  canvas.className = 'scope';
  canvas.width = canvas.height = SCOPE_SIZE;
  canvas.hidden = true;
  canvas.setAttribute('aria-hidden', 'true');
  const context = canvas.getContext('2d')!;
  const image = context.createImageData(SCOPE_SIZE, SCOPE_SIZE);
  image.data.set(scopePixels());
  context.putImageData(image, 0, 0);
  // Atrás dos avisos e dos botões.
  container.prepend(canvas);
  return {
    show: (open) => {
      if (canvas.hidden === !open) return;
      canvas.hidden = !open;
      container.classList.toggle('scoped', open);
    },
  };
}

/** A luneta do rifle: aproxima a câmera, que já está nos olhos, e torna o giro mais lento na mesma medida. */
export class Scope {
  private progress = 0;

  constructor(private readonly camera: PerspectiveCamera, private readonly glass: ScopeGlass) {}

  /** Se o que se vê é pelo vidro: o tiro não se desvia, e a arma some da tela. */
  get open(): boolean {
    return this.progress > THROUGH;
  }

  get lens(): Lens | null {
    if (!this.open) return null;
    const { x, y, z } = this.camera.getWorldDirection(this.camera.position.clone());
    return { zoom: SCOPE_ZOOM, look: { x, y, z } };
  }

  steer({ yaw, pitch }: Look): Look {
    if (this.progress === 0) return { yaw, pitch };
    const zoom = half(FIRST_PERSON_FOV) / half(this.fov);
    return { yaw: yaw / zoom, pitch: pitch / zoom };
  }

  update(wanted: boolean, dt: number): void {
    if (!wanted && this.progress === 0) return;
    this.progress = clamp(this.progress + ((wanted ? 1 : -1) * dt) / SCOPE_TIME, 0, 1);
    this.apply();
  }

  /** Fecha já: um posto, a morte ou outro navio. */
  close(): void {
    if (this.progress === 0) return;
    this.progress = 0;
    this.apply();
  }

  private get fov(): number {
    return lerp(FIRST_PERSON_FOV, SCOPE_FOV, smoothstep(0, 1, this.progress));
  }

  private apply(): void {
    this.camera.fov = this.fov;
    this.camera.updateProjectionMatrix();
    this.glass.show(this.open);
  }
}
