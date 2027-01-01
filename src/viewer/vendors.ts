import { BufferGeometry, Float32BufferAttribute, Matrix4, Mesh, Sphere, Vector3 } from 'three';
import { smoothstep } from '../core/math';
import { MeshBuilder } from '../core/mesh-builder';
import type { Prompt } from '../controls/operator';
import { createBones, solve } from '../crew/pose';
import { buildVendor, VENDOR_PARTS } from '../crew/vendor-body';
import { vendorLook, type VendorLook } from '../crew/vendor-looks';
import { OUTPOSTS } from '../outposts/data';
import { ALARM_REACH, freshAlarms, hiding, vendorPose, type Nearby } from '../outposts/gestures';
import { outpostAt, SHOPS, type Outpost, type Shop, type VendorSpot } from '../outposts/outposts';
import { Chatter, counterLabel, type Speaker } from '../outposts/talk';
import type { Vec3 } from '../player/nav';
import { EYE_HEIGHT } from '../player/player';
import type { Target } from '../player/targets';
import { PART_ATTRIBUTE, PartPoses } from '../ships/part-poses';
import { createCrowdMaterial } from '../textures/crowd-material';
import { paintFolk } from '../textures/folk-art';
import { ISLANDS } from '../world/islands';
import { LAND } from '../world/land';
import type { Battle } from './battle';
import type { InteractionHud } from './interaction-hud';
import type { Stage } from './stage';

/** Onde um vendedor começa a sumir e onde some, em metros, e a folga para as malhas do posto se montarem antes. */
const FADE = [220, 250] as const;
const PLAZA = 60;
/** Quanto do céu o telhado da loja tapa, e a força da luz pendurada nela, à noite. */
const SHADE = 0.8;
const LAMP = 0.9;
/** Segundos que uma fala fica na tela. */
const SPEECH_TIME = 5;
/** Altura dos olhos de um vendedor, e do peito, onde a luz bate. */
const EYES = 1.66;
const CHEST = 1.3;

/** Um vendedor no lugar dele. */
interface Keeper {
  readonly spot: VendorSpot;
  readonly look: VendorLook;
  readonly seed: number;
  /** Do corpo à malha, que fica no lugar do primeiro. */
  readonly root: Matrix4;
  readonly lamp: Vector3;
  alarms: readonly number[];
  soldAt: number | null;
}

export interface VendorFrame {
  /** Os pés do jogador, ou `null` com a câmera fora dele, e os dos outros, no mundo. */
  readonly feet: Readonly<Vec3> | null;
  readonly others: readonly { readonly feet: Readonly<Vec3> }[];
  readonly eye: Readonly<Vec3>;
  readonly night: number;
  /** Se o jogador tem ouvidos para conversa. */
  readonly listening: boolean;
  readonly t: number;
}

const POSTED = ISLANDS.filter((island) => OUTPOSTS.some(({ id }) => id === island.id));
const partOf = (keeper: number, part: string): string => `${keeper}:${part}`;
const isShop = (kind: string): kind is Shop => (SHOPS as readonly string[]).includes(kind);
const [_local, _skirt, _tilt] = Array.from({ length: 3 }, () => new Matrix4());

/**
 * Os três vendedores do posto mais perto, em 1 draw call, e o que eles dizem. Baixa-se depois do começo do jogo, em rede
 * ou sozinho. Não têm vida nem corpo sólido, e tudo o que fazem sai do relógio e do que o combate já mostra.
 */
export class Vendors extends Mesh<BufferGeometry> {
  private readonly poses: PartPoses;
  private readonly bones = createBones();
  private readonly chatter = new Chatter();
  private outpost: Outpost | null = null;
  private keepers: readonly Keeper[] = [];
  private ready = false;

  constructor({ scene, renderer, camera }: Pick<Stage, 'scene' | 'renderer' | 'camera'>, battle: Pick<Battle, 'onBang'>, private readonly hud: Pick<InteractionHud, 'announce' | 'busy'>) {
    const poses = new PartPoses(SHOPS.flatMap((_, n) => VENDOR_PARTS.map((part) => partOf(n, part))));
    super(new BufferGeometry(), createCrowdMaterial(poses.texture));
    this.poses = poses;
    this.name = 'vendors';
    this.receiveShadow = true;
    scene.add(this);
    battle.onBang = (position, t) => this.startle(position, t);
    // A textura e o programa entram já, e não ao se chegar ao primeiro posto.
    paintFolk();
    const begin = (): void => {
      this.ready = true;
    };
    renderer.compileAsync(this, camera, scene).then(begin, begin);
    this.visible = false;
  }

  /** Um tiro, o fim de um ou uma explosão. Chega também o que aconteceu há pouco, e o susto conta de lá. */
  startle({ x, y, z }: Readonly<Vec3>, t: number): void {
    for (const keeper of this.keepers) {
      const { spot } = keeper;
      if (Math.hypot(spot.x - x, spot.y - y, spot.z - z) <= ALARM_REACH) keeper.alarms = [...freshAlarms(keeper.alarms, t), t];
    }
  }

  /** O gesto de quem vendeu. */
  sold(shop: Shop, outpost: number, t: number): void {
    const keeper = this.keepers.find(({ spot }) => spot.shop === shop);
    if (keeper && this.outpost?.index === outpost) keeper.soldAt = t;
  }

  /** O nome de quem está no balcão da mira. */
  prompt(target: Pick<Target, 'kind' | 'index'> | null): Prompt | null {
    return target && isShop(target.kind) ? { title: counterLabel(target.kind, target.index) } : null;
  }

  update({ feet, others, eye, night, listening, t }: VendorFrame): void {
    this.settle(eye);
    const { outpost, keepers, poses } = this;
    this.visible = false;
    if (!outpost) return;
    const around = [...(feet ? [feet] : []), ...others.map(({ feet }) => feet)];
    keepers.forEach((keeper, n) => {
      const { spot, look, seed, root, lamp, soldAt } = keeper;
      keeper.alarms = freshAlarms(keeper.alarms, t);
      const sight = 1 - smoothstep(...FADE, Math.hypot(spot.x - eye.x, spot.y - eye.y, spot.z - eye.z));
      if (sight > 0) this.visible = this.ready;
      const [cos, sin] = [Math.cos(spot.heading), Math.sin(spot.heading)];
      const people = around.map((p): Nearby => {
        const [dx, dz] = [p.x - spot.x, p.z - spot.z];
        return { x: dx * cos + dz * sin, y: p.y + EYE_HEIGHT - spot.y - EYES * look.height, z: -dx * sin + dz * cos };
      });
      const { figure, prop } = vendorPose(spot.shop, { t, seed, people, alarms: keeper.alarms, soldAt });
      const bones = solve(figure, this.bones);
      const light = lamp.clone().multiplyScalar(night);
      for (const part of VENDOR_PARTS) {
        const name = partOf(n, part);
        poses.move(name, _local.multiplyMatrices(root, this.place(part, bones, figure.hip, prop)));
        poses.set(name, 'shade', SHADE);
        poses.shine(name, light, sight);
      }
    });
    if (!feet) return;
    const speakers = keepers.map(({ spot, alarms }): Speaker => ({ shop: spot.shop, distance: Math.hypot(spot.x - feet.x, 2 * (spot.y - feet.y), spot.z - feet.z), hidden: hiding(alarms, t) > 0 }));
    const line = this.chatter.hear(outpost.index, speakers, listening && !this.hud.busy, t);
    if (line) this.hud.announce(line, t, SPEECH_TIME);
  }

  /** O lugar de uma peça, no espaço do corpo. */
  private place(part: (typeof VENDOR_PARTS)[number], bones: ReturnType<typeof createBones>, hip: readonly [number, number, number], prop: ReturnType<typeof vendorPose>['prop']): Matrix4 {
    // A saia encurta com o corpo que se abaixa, e não atravessa o piso.
    if (part === 'skirt') return _skirt.makeScale(1, Math.min(hip[1] / 0.925, 1), 1).setPosition(...hip);
    if (part === 'prop') return _skirt.makeRotationZ(prop.roll).multiply(_tilt.makeRotationX(prop.tilt)).setPosition(...prop.at);
    if (part === 'tool') return _skirt.multiplyMatrices(bones.foreR, _tilt.makeTranslation(0, -0.33, -0.03));
    return bones[part];
  }

  /** Troca de posto quando a câmera chega perto de outro. */
  private settle(eye: Readonly<Vec3>): void {
    const reach = FADE[1] + PLAZA;
    const near = POSTED.find((island) => Math.hypot(island.x - eye.x, island.z - eye.z) < reach + island.radius + island.shoal) ?? null;
    const outpost = near && outpostAt(near, LAND);
    const close = outpost && Math.hypot(outpost.harbor.plaza.x - eye.x, outpost.harbor.plaza.z - eye.z) < reach ? outpost : null;
    if (close === this.outpost) return;
    this.outpost = close;
    this.geometry.dispose();
    this.keepers = close ? this.hire(close) : [];
  }

  /** As malhas dos três, num só desenho. As posições contam do primeiro: longe da origem do mapa, a GPU as perderia. */
  private hire({ vendors, lamps, index }: Outpost): Keeper[] {
    const [origin] = vendors;
    this.position.set(origin.x, origin.y, origin.z);
    const b = new MeshBuilder();
    const rows: number[] = [];
    const keepers = vendors.map((spot, n): Keeper => {
      const look = vendorLook(spot.shop, index);
      for (const row of buildVendor(b, look)) rows.push(n * VENDOR_PARTS.length + row);
      const root = new Matrix4().makeRotationY(-spot.heading).scale(new Vector3(look.girth, look.height, look.girth)).setPosition(spot.x - origin.x, spot.y - origin.y, spot.z - origin.z);
      const ways = lamps.map(([x, y, z]) => new Vector3(x - spot.x, y - spot.y - CHEST, z - spot.z)).sort((p, q) => p.lengthSq() - q.lengthSq());
      const [lamp] = ways;
      const d2 = lamp.lengthSq();
      return { spot, look, seed: 3 * index + n, root, lamp: lamp.normalize().multiplyScalar(LAMP / (1 + 0.3 * d2)), alarms: [], soldAt: null };
    });
    this.geometry = b.toGeometry().setAttribute(PART_ATTRIBUTE, new Float32BufferAttribute(rows, 1));
    // Cada corpo se constrói na origem; quem o espalha é a pose.
    this.geometry.boundingSphere = new Sphere(new Vector3(0, 1, 0), 3 + Math.max(...vendors.map(({ x, z }) => Math.hypot(x - origin.x, z - origin.z))));
    return keepers;
  }
}
