import { Box3, MathUtils, Object3D, PerspectiveCamera, Sphere, Vector3 } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

const VIEW_DIRECTION = new Vector3(1, 0.42, 1).normalize();
/** Altura mínima da câmera acima da água, em metros. */
export const WATER_CLEARANCE = 1;

/**
 * Câmera orbital: arrastar gira, roda/pinça aproxima, botão direito/dois dedos movem.
 * O OrbitControls já trata mouse e toque (um dedo gira, dois dedos fazem zoom e pan).
 * Acompanha o deslocamento do navio, mas não o balanço, e nunca entra na água.
 */
export class OrbitCamera {
  readonly controls: OrbitControls;
  /** Onde o navio estava no último quadro. */
  private readonly followed = new Vector3();
  /** Quanto a câmera foi erguida pela água no último quadro. */
  private lift = 0;

  constructor(private readonly camera: PerspectiveCamera, domElement: HTMLElement) {
    this.controls = new OrbitControls(camera, domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.rotateSpeed = 0.7;
    // Não deixa a câmera ir para baixo do nível do mar; as ondas são tratadas em `update`.
    this.controls.maxPolarAngle = Math.PI / 2 - 0.04;
  }

  /** Enquadra o objeto inteiro, ajustando distância e limites de zoom ao seu tamanho. */
  frame(object: Object3D): void {
    const sphere = new Box3().setFromObject(object).getBoundingSphere(new Sphere());
    const radius = Math.max(sphere.radius, 1);
    const halfFov = MathUtils.degToRad(this.camera.fov / 2);
    const distance = (radius / Math.sin(halfFov)) * 1.1;

    const target = sphere.center.clone();
    target.y = Math.max(target.y * 0.6, 0.5);

    this.followed.copy(object.position);
    this.lift = 0;
    this.controls.target.copy(target);
    this.camera.position.copy(target).addScaledVector(VIEW_DIRECTION, distance);
    this.controls.minDistance = radius * 0.35;
    this.controls.maxDistance = radius * 4;
    this.camera.far = Math.max(1000, distance * 6);
    this.camera.updateProjectionMatrix();
    this.controls.update();
  }

  /** Segue `object` na horizontal e mantém a câmera acima da água, dada por `waterAt`. */
  update(object: Object3D | null, waterAt: (x: number, z: number) => number): void {
    const { position } = this.camera;
    // Os controles partem da posição sem a ajuda da onda, para a câmera voltar quando ela passar.
    position.y -= this.lift;
    if (object) {
      const dx = object.position.x - this.followed.x;
      const dz = object.position.z - this.followed.z;
      this.followed.copy(object.position);
      position.x += dx;
      position.z += dz;
      this.controls.target.x += dx;
      this.controls.target.z += dz;
    }
    this.controls.update();
    this.lift = Math.max(waterAt(position.x, position.z) + WATER_CLEARANCE - position.y, 0);
    if (this.lift === 0) return;
    position.y += this.lift;
    this.camera.lookAt(this.controls.target);
  }
}
