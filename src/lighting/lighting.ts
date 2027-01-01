import { Box3, Color, DirectionalLight, Group, HemisphereLight, RedFormat, Sphere, Vector3, type Camera, type Object3D } from 'three';
import type { Atmosphere, LinearRGB } from '../atmosphere/atmosphere';
import type { StormSky } from '../atmosphere/storm-sky';
import { coverAlong } from '../atmosphere/storm-wall';
import { SURFACE_LIGHTING } from '../textures/surface-material';
import { ATMOSPHERE_UNIFORMS } from './atmosphere-glsl';
import { snapShadowCenter, stepShadowLight } from './shadow-frame';
import { Sky } from './sky';
import { SunRays } from './sun-rays';

/** Alcance das sombras além do navio, em metros: com o astro baixo, a do mastro cai longe na água. */
const SHADOW_REACH = 160;
/** Folga contra a sombra da superfície nela mesma, em texels do mapa. */
const SHADOW_BIAS = 2.2;
/** Margem em volta do navio no mapa, para o filtro da borda. */
const SHADOW_MARGIN = 0.5;
/** Parte da luz direta que chega ao que não tem normal. */
const FLAT_SHARE = 0.6;

const copy = (color: Color, [r, g, b]: LinearRGB, scale = 1): Color => color.setRGB(r * scale, g * scale, b * scale);

/** Peças que projetam sombra. O vidro deixa passar a luz, e os cabos são mais finos que um texel. */
const CASTERS = ['hull', 'sails', 'moving'];
const RECEIVERS = [...CASTERS, 'glass'];

/** Esfera, no espaço do navio, com tudo o que projeta sombra. */
export function boundsOf(ship: Object3D): Sphere {
  const box = new Box3();
  for (const name of CASTERS) {
    const { geometry } = ship.getObjectByName(name) as Object3D & { geometry: { boundingBox: Box3 | null; computeBoundingBox(): void } };
    geometry.computeBoundingBox();
    box.union(geometry.boundingBox!);
  }
  return box.getBoundingSphere(new Sphere());
}

/** Luzes e céu da cena, guiados pela atmosfera. Uma só luz direta serve ao sol e à lua. */
export class Lighting extends Group {
  readonly sun = new DirectionalLight();
  readonly ambient = new HemisphereLight();
  readonly sky = new Sky();
  readonly rays = new SunRays();
  /** Direção da luz e das sombras, em passos; o disco, o brilho e o céu seguem o astro sem degraus. */
  private readonly toSun = new Vector3(0, 1, 0);
  private ship: Object3D | null = null;
  private bounds = new Sphere(new Vector3(), 1);
  private shadowFocus: Readonly<{ x: number; y: number; z: number }> | null = null;

  constructor() {
    super();
    this.name = 'lighting';
    // A água renderiza partes da cena em outras camadas de visibilidade, com a mesma luz.
    this.sun.layers.enableAll();
    this.ambient.layers.enableAll();
    // Sem isto, o mapa feito durante o primeiro render da água só teria o casco.
    this.sun.shadow.camera.layers.enableAll();
    this.sun.shadow.radius = 1.5;
    this.add(this.sun, this.sun.target, this.ambient, this.sky, this.rays);
  }

  update(a: Atmosphere, storms: StormSky, t = 0): void {
    const { x, y, z } = a.lightDirection;
    this.toSun.copy(stepShadowLight(this.toSun, new Vector3(x, y, z)));
    this.placeSun();
    copy(this.sun.color, a.lightColor);
    this.sun.intensity = a.lightIntensity;
    copy(this.ambient.color, a.skyColor);
    copy(this.ambient.groundColor, a.groundColor);
    this.ambient.intensity = a.ambientIntensity;

    const u = ATMOSPHERE_UNIFORMS;
    copy(u.atmosphereZenith.value, a.zenith);
    copy(u.atmosphereHorizon.value, a.horizon);
    copy(u.atmosphereGlow.value, a.glow, a.glowStrength);
    u.atmosphereSun.value.set(x, y, z);
    copy(u.atmosphereSunLight.value, a.lightColor, a.lightIntensity);
    // O astro atrás de uma tempestade não brilha na água nem lança raios.
    u.atmosphereSunClear.value = (a.sunDisc + a.moonDisc) * (1 - coverAlong(storms.walls, a.lightDirection, storms.top));
    copy(u.atmosphereFlatLight.value, a.skyColor, a.ambientIntensity / Math.PI).add(copy(new Color(), a.lightColor, (FLAT_SHARE * a.lightIntensity) / Math.PI));
    u.atmosphereFog.value.set(a.fogDensity, a.fogHeight, a.fogStart, a.fogEnd);
    u.atmosphereStormCount.value = storms.walls.length;
    storms.walls.forEach((wall, i) => u.atmosphereStorms.value[i].set(wall.x, wall.y, wall.density, wall.glow));
    u.atmosphereStormTop.value = storms.top;
    copy(u.atmosphereStormLow.value, storms.low);
    copy(u.atmosphereStormHigh.value, storms.high);
    this.sky.update(a, storms, t);
  }

  /** Navio em foco, em volta do qual ficam as sombras. */
  follow(ship: Object3D): void {
    this.ship = ship;
    this.bounds = boundsOf(ship);
    for (const name of CASTERS) ship.getObjectByName(name)!.castShadow = true;
    for (const name of RECEIVERS) ship.getObjectByName(name)!.receiveShadow = true;
    this.rays.setShip(ship);
    this.fitShadow();
  }

  /**
   * Leva o mapa de sombras com `focus`, no mundo (`focusOf`), ou, com `null`, o deixa em volta do navio, que
   * é o que projeta sombra. Chamar antes de `update`.
   */
  centerShadows(focus: Readonly<{ x: number; y: number; z: number }> | null): void {
    this.shadowFocus = focus;
  }

  /** Lado do mapa de sombras, em texels; 0 desliga as sombras. */
  set shadowMap(size: number) {
    const { shadow } = this.sun;
    this.sun.castShadow = size > 0;
    // Sem mapa de sombras, a oclusão segura o sol fora dos cômodos.
    SURFACE_LIGHTING.surfaceSunOcclusion.value = size > 0 ? 0 : 1;
    if (size === 0 || shadow.mapSize.x !== size) {
      shadow.map?.dispose();
      shadow.map = null;
    }
    if (size === 0) return;
    shadow.mapSize.set(size, size);
    this.fitShadow();
  }

  /** Memória do mapa de sombras: 4 bytes de profundidade e 4 de cor, ou 1 no Ultra. */
  get shadowBytes(): number {
    return this.sun.castShadow ? this.sun.shadow.mapSize.x ** 2 * (this.sun.shadow.map?.texture.format === RedFormat ? 5 : 8) : 0;
  }

  /** Tamanho fixo por navio: o texel não muda com o balanço. */
  private fitShadow(): void {
    const { camera, mapSize } = this.sun.shadow;
    const half = this.bounds.radius + SHADOW_MARGIN;
    [camera.left, camera.right, camera.top, camera.bottom] = [-half, half, half, -half];
    camera.near = 0.1;
    camera.far = 2 * half + SHADOW_REACH;
    camera.updateProjectionMatrix();
    this.sun.shadow.bias = (-SHADOW_BIAS * ((2 * half) / mapSize.x)) / (camera.far - camera.near);
  }

  /** Põe a luz atrás do navio em foco, na direção do astro. */
  private placeSun(): void {
    const { target, position, shadow } = this.sun;
    const half = this.bounds.radius + SHADOW_MARGIN;
    if (this.ship) {
      this.ship.updateMatrixWorld();
      const center = this.ship.localToWorld(this.bounds.center.clone());
      if (this.shadowFocus) center.sub(this.ship.position).add(this.shadowFocus);
      target.position.copy(snapShadowCenter(center, this.toSun, half, shadow.mapSize.x));
    }
    position.copy(target.position).addScaledVector(this.toSun, half);
  }

  /** Chamar com a câmera já no lugar, antes do quadro. */
  setCamera(camera: Camera): void {
    camera.updateMatrixWorld();
    ATMOSPHERE_UNIFORMS.atmosphereEye.value = camera.matrixWorld.elements[13];
  }

  /** Roda `render` sem névoa: os renders auxiliares da água a recebem no quadro final. */
  withoutFog(render: () => void): void {
    const { atmosphereAmount } = ATMOSPHERE_UNIFORMS;
    atmosphereAmount.value = 0;
    try {
      render();
    } finally {
      atmosphereAmount.value = 1;
    }
  }
}
