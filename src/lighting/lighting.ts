import { Color, DirectionalLight, Group, HemisphereLight, type Camera } from 'three';
import type { Atmosphere, LinearRGB } from '../atmosphere/atmosphere';
import { ATMOSPHERE_UNIFORMS } from './atmosphere-glsl';
import { Sky } from './sky';

/** Distância do alvo em que a luz direta fica: só a direção importa. */
const LIGHT_DISTANCE = 100;
/** Parte da luz direta que chega ao que não tem normal. */
const FLAT_SHARE = 0.6;

const copy = (color: Color, [r, g, b]: LinearRGB, scale = 1): Color => color.setRGB(r * scale, g * scale, b * scale);

/** Luzes e céu da cena, guiados pela atmosfera. Uma só luz direta serve ao sol e à lua. */
export class Lighting extends Group {
  readonly sun = new DirectionalLight();
  readonly ambient = new HemisphereLight();
  readonly sky = new Sky();

  constructor() {
    super();
    this.name = 'lighting';
    // A água renderiza partes da cena em outras camadas de visibilidade, com a mesma luz.
    this.sun.layers.enableAll();
    this.ambient.layers.enableAll();
    this.add(this.sun, this.sun.target, this.ambient, this.sky);
  }

  update(a: Atmosphere): void {
    const { x, y, z } = a.lightDirection;
    this.sun.position.set(x, y, z).multiplyScalar(LIGHT_DISTANCE).add(this.sun.target.position);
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
    u.atmosphereSunClear.value = a.sunDisc + a.moonDisc;
    copy(u.atmosphereFlatLight.value, a.skyColor, a.ambientIntensity / Math.PI).add(copy(new Color(), a.lightColor, (FLAT_SHARE * a.lightIntensity) / Math.PI));
    u.atmosphereFog.value.set(a.fogDensity, a.fogHeight, a.fogStart, a.fogEnd);
    this.sky.update(a);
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
