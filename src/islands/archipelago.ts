import type { PerspectiveCamera } from 'three';
import type { Atmosphere } from '../atmosphere/atmosphere';
import type { QualitySettings } from '../atmosphere/quality';
import { IslandTextures } from '../textures/island-textures';
import { ISLANDS, type Island } from '../world/islands';
import { LAND } from '../world/land';
import type { RegionId } from '../world/map';
import { SOLIDS, type Solids } from '../world/solids';
import { RANGES } from './levels';
import { FORMS, IslandLoader, type SheetStore } from './loader';
import { setCaves } from '../ocean/cave-shade';
import { Pieces } from './pieces/pieces';
import { Skyline } from './skyline';
import { Terrain } from './terrain';

/** Tempo da fila de carga em cada quadro, em milissegundos. */
const LOAD_BUDGET = 2;

/** As ilhas do mapa na cena: carrega o que está perto e desenha o que está à vista. */
export class Archipelago {
  readonly textures = new IslandTextures();
  readonly loader: IslandLoader;
  readonly terrain: Terrain;
  /** Grutas, ruínas e naufrágios. */
  readonly pieces: Pieces;
  private readonly skyline = new Skyline(LAND.terrainAt);
  /** Tempo do último quadro na fila de carga e no resto, em milissegundos. */
  readonly spent = { loading: 0, picking: 0 };
  private readonly near = new Set<RegionId>();
  private arriving = true;

  constructor(solids: Pick<Solids, 'piecesOf'> = SOLIDS) {
    const store: SheetStore = { put: (size, slot, sheet) => this.terrain.textures.put(size, slot, sheet) };
    this.loader = new IslandLoader(ISLANDS, LAND, store, () => performance.now());
    this.terrain = new Terrain(this.loader.seen, this.textures.uniforms);
    this.pieces = new Pieces(this.loader.seen, solids, this.textures.uniforms, () => performance.now());
    this.pieces.onHoles = (holes, caves) => {
      setCaves(caves);
      this.terrain.setHoles(holes.map(({ x, z, heading, width, depth, y0, y1 }) => ({ x, y: (y0 + y1) / 2, z, heading, width, length: depth, height: y1 - y0 })));
    };
    // As peças acompanham a origem do terreno, que segue o olho.
    this.terrain.add(this.pieces);
  }

  set quality({ terrainDetail, seabedReach, pieceTriangles }: QualitySettings) {
    this.terrain.detail = terrainDetail;
    this.terrain.bedReach = seabedReach;
    this.pieces.budget = pieceTriangles;
  }

  /** Linha do painel de estatísticas. */
  get summary(): string {
    const { loader, terrain, pieces, spent } = this;
    const [sheets, first, second] = FORMS.map((_, size) => loader.held(size));
    return `Ilhas ${terrain.count} · folhas ${sheets} · formas ${first} + ${second} · fila ${loader.pending + pieces.pending} · peças ${pieces.stats.count} (${pieces.stats.triangles} tri) · CPU ${spent.loading.toFixed(1)} + ${spent.picking.toFixed(1)} ms`;
  }

  /** Quanto do astro está atrás do relevo, visto do olho, de 0 a 1. */
  get sunCover(): number {
    return this.skyline.cover;
  }

  /** O olho saltou para outro lugar: a ilha mais próxima é montada de uma vez. */
  arrive(): void {
    this.arriving = true;
  }

  /** Chamar com a câmera já no lugar, antes do quadro. `t` é a hora do relógio do mar. */
  update(camera: PerspectiveCamera, atmosphere: Atmosphere, t: number, dt: number): void {
    const start = performance.now();
    const { loader, terrain, pieces } = this;
    loader.look(camera.position.x, camera.position.z);
    if (this.arriving) {
      loader.settle();
      terrain.jump();
      pieces.settle(camera.position);
      pieces.jump();
      this.arriving = false;
    }
    const looked = performance.now();
    loader.run(LOAD_BUDGET);
    // O terreno vem antes do que está sobre ele.
    if (loader.pending === 0) pieces.run(LOAD_BUDGET);
    const loaded = performance.now();
    this.near.clear();
    for (const { island, away } of loader.seen) if (away < RANGES.sheet) this.near.add(island.region);
    // Em mar aberto, ficam as da última região.
    if (this.near.size > 0) this.textures.setRegions(this.near);
    terrain.update(camera, atmosphere, t, dt);
    const view = { eye: camera.position, detail: terrain.detail, farthest: atmosphere.fogEnd, bedReach: terrain.bedReach, sightOf: (island: Island) => terrain.sightOf(island) };
    pieces.update(view, terrain.position, dt);
    this.skyline.update(camera.position, atmosphere.lightDirection, dt);
    this.spent.loading = loaded - looked;
    this.spent.picking = looked - start + performance.now() - loaded;
  }
}
