import { BufferGeometry, Color, type BufferAttribute, type Material, type Mesh, type Object3D } from 'three';
import { paintRunsOf } from '../core/mesh-builder';
import type { Livery } from '../economy/livery';
import { emblemSpot } from '../textures/emblem-art';
import type { EmblemUniforms } from '../textures/surface-material';
import { EMBLEMS, SWATCHES } from './livery-looks';
import { rungTint, type LiveryPaint } from './paints';

/** As malhas pintadas de um navio, nos três níveis de distância. */
const PAINTED = ['hull', 'sails', 'moving', 'mid', 'far'] as const;

/**
 * A malha com cor própria deste navio. O resto continua a ser o do tipo dele, o mesmo na GPU: a cor é um atributo à parte.
 * Nasce na primeira troca: quem usa as cores de graça segue com a malha de todos.
 */
function ownGeometry(mesh: Mesh): BufferGeometry {
  const { geometry: plain } = mesh;
  if (plain.userData.plain) return plain;
  const own = new BufferGeometry();
  for (const [name, attribute] of Object.entries(plain.attributes)) own.setAttribute(name, name === 'color' ? attribute.clone() : attribute);
  own.boundingBox = plain.boundingBox;
  own.boundingSphere = plain.boundingSphere;
  own.userData = { plain, paintRuns: paintRunsOf(plain) };
  // O Three.js apaga da GPU tudo o que a malha liberada usa: antes disso, ela larga o que é dos outros navios.
  own.addEventListener('dispose', () => {
    for (const name of Object.keys(own.attributes)) if (name !== 'color') own.deleteAttribute(name);
  });
  return (mesh.geometry = own);
}

/** A tinta de cada parte, ou `null` na cor com que o navio foi feito. */
export type Tints = Readonly<Record<LiveryPaint, Color | null>>;

function tintsOf(livery: Livery): Tints {
  const tint = (part: keyof typeof SWATCHES): Color | null => (livery[part] ? new Color(SWATCHES[part][livery[part] - 1].color) : null);
  const trim = tint('trim');
  return { hull: tint('hull'), trim, rungs: trim && rungTint(trim), sails: tint('sails'), flag: tint('flag') };
}

/** Pinta as partes de um navio, nos três níveis. Reescreve só as cores: nenhuma malha se refaz. */
export function paintShip(ship: Object3D, tints: Tints): void {
  for (const name of PAINTED) {
    const mesh = ship.getObjectByName(name) as Mesh | undefined;
    if (mesh) paintMesh(mesh, tints);
  }
}

/** Veste um navio com as cores e o emblema de uma aparência. */
export function applyLivery(ship: Object3D, livery: Livery): void {
  paintShip(ship, tintsOf(livery));
  const crest = livery.emblem ? EMBLEMS[livery.emblem - 1] : null;
  // No vulto, ele seria um borrão.
  for (const name of ['sails', 'mid']) {
    const material = (ship.getObjectByName(name) as Mesh | undefined)?.material as Material | undefined;
    if (!material) continue;
    const { sailEmblem, sailEmblemInk } = material.userData.surfaceUniforms as EmblemUniforms;
    if (crest) {
      sailEmblem.value.set(...emblemSpot(crest.drawing), 1);
      sailEmblemInk.value.set(crest.color);
    } else sailEmblem.value.setZ(0);
  }
}

function paintMesh(mesh: Mesh, tints: Tints): void {
  const runs = paintRunsOf(mesh.geometry);
  if (!mesh.geometry.userData.plain && !runs.some(({ part }) => tints[part as LiveryPaint])) return;
  const own = ownGeometry(mesh);
  const color = own.getAttribute('color') as BufferAttribute;
  const colors = color.array as Float32Array;
  const made = (own.userData.plain as BufferGeometry).getAttribute('color').array as Float32Array;
  for (const { part, start, count } of runs) {
    const [from, to] = [3 * start, 3 * (start + count)];
    const tint = tints[part as LiveryPaint];
    if (!tint) colors.set(made.subarray(from, to), from);
    else for (let i = from; i < to; i += 3) tint.toArray(colors, i);
  }
  color.needsUpdate = true;
}
