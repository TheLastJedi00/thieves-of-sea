import type { Company } from '../controls/alongside';
import type { Seabed } from '../controls/grounding';
import { createControls, moor, type Wounds } from '../controls/ship-controls';
import { startVoyage } from '../controls/voyage';
import type { SeaState } from '../sea/sea-state';
import type { ShipPlace } from '../sea/ship-motion';
import { openSession } from './live-session';
import { MemoryServer } from './memory-transport';
import { mapNodes, SCHEMA_VERSION, seaTime, type ShipId } from './schema';
import type { Session } from './session';
import { moorDepth } from './ship-link';
import type { ShipModel } from './ship-model';

/**
 * O banco do modo sozinho: o de memória, sem rede e com a hora do aparelho. O que se grava vale na hora, e toda resposta
 * chega antes do quadro seguinte.
 */
export class LocalServer extends MemoryServer {
  private awake = false;
  private again = false;

  constructor(private readonly deviceNow: () => number) {
    super(deviceNow());
  }

  override schedule(at: number, run: () => void): void {
    super.schedule(at, run);
    this.again = true;
    if (!this.awake) void this.serve();
  }

  private async serve(): Promise<void> {
    this.awake = true;
    while (this.again) {
      this.again = false;
      await this.advance(Math.max(this.deviceNow() - this.now, 0));
    }
    this.awake = false;
  }
}

export const MAP = 'local1';
const UID = 'eu';

export interface SoloOptions {
  readonly ship: ShipId;
  /** Onde o navio está. */
  readonly place: ShipPlace;
  /** Hora do aparelho, em milissegundos. */
  deviceNow(): number;
  modelOf(ship: ShipId): ShipModel;
  sea?(): SeaState;
  readonly seabed?: Seabed;
  /** Quando a água no porão apagou o fogão. */
  fireOutAt?(): number;
  /** Os outros navios que o próprio pode tocar: só os de mentira, do painel de desenvolvimento. */
  company?(): Company | undefined;
  /** O dano do navio, como a rota e as mãos o sentem. */
  wounds?(): Wounds | undefined;
}

/** O jogo sozinho: a mesma sessão, com um jogador e nenhuma conexão. `server`: o banco dela, para quem ainda vai mexer nele por fora. */
export function openSolo({ ship, place, ...options }: SoloOptions, server = new LocalServer(options.deviceNow)): Promise<Session> {
  const { deviceNow, modelOf } = options;
  const nodes = mapNodes(MAP);
  const [now, model] = [deviceNow(), modelOf(ship)];
  const { anchor } = moor(createControls(model, model.lamps), moorDepth(place));
  server.put({
    [nodes.info.path]: nodes.info.write({ version: SCHEMA_VERSION, seed: 0, createdAt: now }),
    [nodes.ship(0).path]: nodes.ship(0).write({ ship, crew: 'crew00000000', harbor: 'porto-do-meio' }),
    [nodes.player(UID).path]: nodes.player(UID).write({ ship: 0, seat: 0, nickname: 'Eu mesmo', joinedAt: now }),
    [nodes.voyage(0).path]: nodes.voyage(0).write(startVoyage(place, seaTime(now))),
    [nodes.anchor(0).path]: nodes.anchor(0).write(anchor),
  });
  return openSession({ ...options, transport: server.connect(UID), map: MAP, uid: UID, connection: UID, alone: true });
}
