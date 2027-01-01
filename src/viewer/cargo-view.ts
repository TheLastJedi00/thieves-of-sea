import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, Vector3, type Matrix4 } from 'three';
import { smoothstep } from '../core/math';
import type { Vec3 } from '../player/nav';
import { cargoGeometry, FAR_TRIANGLES, NEAR_TRIANGLES, type CargoDetail } from '../ships/cargo-models';
import { PART_ATTRIBUTE, PartPoses } from '../ships/part-poses';
import { createCrowdMaterial } from '../textures/crowd-material';

/** Volumes por inteiro e caixas simples num quadro. */
export const MOST_NEAR = 16;
export const MOST_FAR = 32;
const ROWS = MOST_NEAR + MOST_FAR;
/** Até onde um volume tem todos os detalhes, em metros, e a folga para trocar de volta. */
export const NEAR_REACH = 30;
const NEAR_SLACK = 1.1;
/** Onde um volume, já com poucos pixels, some. */
export const CARGO_REACH = 260;
const FADE = [200, CARGO_REACH] as const;
/** Quanto do céu some num cômodo. */
const INDOOR_SHADE = 0.95;

/** Um volume a mostrar: a pose da base no mundo e a luz das luminárias que chega a ele. */
export interface Load {
  readonly id: string;
  readonly kind: string;
  readonly matrix: Matrix4;
  readonly lamp: Vector3;
  /** Num cômodo: de longe, o casco o esconde. */
  readonly covered: boolean;
}

interface Row {
  readonly id: string;
  readonly kind: string;
  readonly detail: CargoDetail;
}

/**
 * Toda a carga à vista, em 1 draw call. A malha acompanha os olhos da câmera, para a GPU só ver coordenadas pequenas, e
 * cada volume é uma linha da textura de poses. Só se refaz quando muda o conjunto à vista.
 */
export class CargoView extends Mesh<BufferGeometry> {
  near = 0;
  far = 0;
  private readonly poses = new PartPoses(Array.from({ length: ROWS }, (_, row) => String(row)));
  private rows: readonly Row[] = [];
  private readonly origin = new Vector3();

  constructor() {
    super(new BufferGeometry());
    this.material = createCrowdMaterial(this.poses.texture);
    this.name = 'cargo';
    this.frustumCulled = false;
    this.receiveShadow = true;
    this.visible = false;
  }

  show(loads: readonly Load[], eye: Readonly<Vec3>): void {
    this.position.set(eye.x, eye.y, eye.z);
    const seen = loads
      .map((load) => ({ load, distance: this.origin.setFromMatrixPosition(load.matrix).distanceTo(this.position) }))
      .filter(({ distance }) => distance < CARGO_REACH)
      .sort((a, b) => a.distance - b.distance);
    const [close, away] = [[] as typeof seen, [] as typeof seen];
    for (const one of seen) {
      const { load, distance } = one;
      const was = this.rows.some(({ id, detail }) => id === load.id && detail === 'near');
      const inReach = distance <= NEAR_REACH * (was ? NEAR_SLACK : 1);
      if (inReach && close.length < MOST_NEAR) close.push(one);
      else if ((inReach || !load.covered) && away.length < MOST_FAR) away.push(one);
    }
    [this.near, this.far] = [close.length, away.length];
    this.visible = close.length + away.length > 0;
    if (!this.visible) {
      this.rows = [];
      return;
    }
    this.compose([...close.map(({ load }) => ({ id: load.id, kind: load.kind, detail: 'near' as const })), ...away.map(({ load }) => ({ id: load.id, kind: load.kind, detail: 'far' as const }))]);
    for (const { load, distance } of [...close, ...away]) {
      const name = String(this.rows.findIndex(({ id }) => id === load.id));
      const local = load.matrix.clone();
      local.elements[12] -= eye.x;
      local.elements[13] -= eye.y;
      local.elements[14] -= eye.z;
      this.poses.move(name, local);
      this.poses.set(name, 'shade', load.covered ? INDOOR_SHADE : 0);
      this.poses.shine(name, load.lamp, 1 - smoothstep(...FADE, distance));
    }
  }

  /** A pose com que um volume se desenha, a partir dos olhos, ou `null` se não está à vista. */
  poseOf(id: string): Matrix4 | null {
    const row = this.rows.findIndex((one) => one.id === id);
    return row < 0 ? null : this.poses.matrix(String(row));
  }

  /** Junta as malhas. Quem já estava à vista guarda a linha, em qualquer ordem de distância. */
  private compose(wanted: readonly Row[]): void {
    const same = (a: Row, b: Row): boolean => a.id === b.id && a.kind === b.kind && a.detail === b.detail;
    if (wanted.length === this.rows.length && wanted.every((row) => this.rows.some((old) => same(old, row)))) return;
    this.rows = wanted;
    const { geometry } = this;
    const sources = wanted.map(({ kind, detail }) => cargoGeometry(kind, detail));
    for (const [name, { itemSize }] of [...Object.entries(sources[0].attributes), [PART_ATTRIBUTE, { itemSize: 1 }] as const]) {
      if (!geometry.hasAttribute(name)) geometry.setAttribute(name, new BufferAttribute(new Float32Array((MOST_NEAR * NEAR_TRIANGLES + MOST_FAR * FAR_TRIANGLES) * 3 * itemSize), itemSize).setUsage(DynamicDrawUsage));
      const target = geometry.getAttribute(name) as BufferAttribute;
      let next = 0;
      sources.forEach((source, row) => {
        const { count } = source.getAttribute('position');
        if (name === PART_ATTRIBUTE) target.array.fill(row, next, next + count);
        else target.array.set(source.getAttribute(name).array, next);
        next += count * itemSize;
      });
      target.clearUpdateRanges();
      target.addUpdateRange(0, next);
      target.needsUpdate = true;
    }
    geometry.setDrawRange(0, sources.reduce((sum, source) => sum + source.getAttribute('position').count, 0));
  }

  dispose(): void {
    this.geometry.dispose();
    (this.material as { dispose(): void }).dispose();
    this.poses.texture.dispose();
  }
}
