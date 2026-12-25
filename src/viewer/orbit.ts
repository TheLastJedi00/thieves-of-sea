import { Box3, MathUtils, Object3D, PerspectiveCamera, Sphere, Vector3 } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

const VIEW_DIRECTION = new Vector3(1, 0.42, 1).normalize();

/**
 * Câmera orbital: arrastar gira, roda/pinça aproxima, botão direito/dois dedos movem.
 * O OrbitControls já trata mouse e toque (um dedo gira, dois dedos fazem zoom e pan).
 */
export class OrbitCamera {
  readonly controls: OrbitControls;

  constructor(private readonly camera: PerspectiveCamera, domElement: HTMLElement) {
    this.controls = new OrbitControls(camera, domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.rotateSpeed = 0.7;
    // Não deixa a câmera ir para baixo da água.
    this.controls.maxPolarAngle = Math.PI / 2 - 0.04;
  }

  /** Enquadra o objeto inteiro, ajustando distância e limites de zoom ao seu tamanho. */
  frame(object: Object3D): void {
    const sphere = new Box3().setFromObject(object).getBoundingSphere(new Sphere());
    const radius = Math.max(sphere.radius, 1);
    const halfFov = MathUtils.degToRad(this.camera.fov / 2);
    const distance = (radius / Math.sin(halfFov)) * 0.85;

    const target = sphere.center.clone();
    target.y = Math.max(target.y * 0.6, 0.5);

    this.controls.target.copy(target);
    this.camera.position.copy(target).addScaledVector(VIEW_DIRECTION, distance);
    this.controls.minDistance = radius * 0.35;
    this.controls.maxDistance = radius * 4;
    this.camera.far = Math.max(1000, distance * 6);
    this.camera.updateProjectionMatrix();
    this.controls.update();
  }

  update(): void {
    this.controls.update();
  }
}
