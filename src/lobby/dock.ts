import { captainOf } from '../net/captaincy';
import { HIDDEN_TIME, IDLE_TIME, IDLE_WARNING, NOTICE_TIME } from '../net/live-session';
import { CREW_SIZE, mapNodes, ROOT, type Crew, type CrewMember, type Presences, type ShipId } from '../net/schema';
import { DeniedError, SERVER_TIME, type Changes, type Transport, type Unsubscribe } from '../net/transport';

/** Uma pessoa no cais. */
export interface Mate {
  readonly uid: string;
  readonly nickname: string;
  readonly self: boolean;
  readonly captain: boolean;
  readonly present: boolean;
}
export interface DockState {
  readonly code: string;
  readonly ship: ShipId;
  /** Do mais antigo ao mais novo. */
  readonly mates: readonly Mate[];
  readonly size: number;
  /** Se quem joga é quem manda agora. */
  readonly captain: boolean;
  readonly online: boolean;
  /** Vai sair em instantes por falta de comandos. */
  readonly drowsy: boolean;
}
/** `sailing`: o navio zarpou. `gone`: a tripulação acabou, ou o lugar nela. */
export type DockEnd = 'sailing' | 'gone' | 'elsewhere' | 'idle' | 'hidden';

export interface DockOptions {
  readonly transport: Transport;
  readonly crew: string;
  readonly uid: string;
  /** Nome desta aba, diferente do de qualquer outra. */
  readonly connection: string;
  /** Hora do aparelho, em milissegundos. */
  deviceNow(): number;
  onChange(state: DockState): void;
  onEnd(reason: DockEnd): void;
}

/** A espera antes do mapa: quem chegou, quem manda e a própria presença, que a queda apaga. Chame `update` a cada segundo. */
export class Dock {
  state: DockState | null = null;
  private crew: Crew | null = null;
  private presences: Presences = new Map();
  private readonly exits = new Map<number, number | null>();
  private readonly stops: Unsubscribe[] = [];
  private over = false;
  /** Conexões já registradas, o lugar e a hora da última, no servidor. */
  private dials = 0;
  private place: number | null = null;
  private joinedAt: number | null = null;
  private joining: Promise<void> = Promise.resolve();
  private offlineAt: number | null = null;
  private hiddenAt: number | null = null;
  private activeAt: number;

  constructor(private readonly options: DockOptions) {
    this.activeAt = options.deviceNow();
  }

  /** Espera pela tripulação e registra a presença. Falha se a rede não deixa. */
  async open(): Promise<void> {
    const { transport, crew } = this.options;
    const node = ROOT.crew(crew);
    const first = await transport.read(node.path).catch((error: unknown) => {
      if (error instanceof DeniedError) return null;
      throw error;
    });
    this.hearCrew(node.read(first));
    if (this.over) return;
    await this.joining;
    if (this.over) return;
    const { presences } = mapNodes(crew);
    this.stops.push(
      transport.onStatus((status) => {
        if (status === 'online') this.join();
        else if (status === 'offline') this.offlineAt ??= this.options.deviceNow();
      }),
      transport.watch(node.path, (raw) => this.hearCrew(node.read(raw))),
      transport.watch(presences.path, (raw) => {
        this.presences = presences.read(raw);
        this.watchOver();
      }),
      ...Array.from({ length: Math.max(...Object.values(CREW_SIZE)) }, (_, place) => {
        const exit = ROOT.leftAt(crew, place);
        return transport.watch(exit.path, (raw) => {
          this.exits.set(place, exit.read(raw));
          this.refresh();
        });
      }),
    );
  }

  /** Os prazos: queda, capitão ausente, falta de comandos e aba escondida. */
  update(): void {
    if (this.over) return;
    const now = this.options.deviceNow();
    if (this.hiddenAt !== null && now >= this.hiddenAt + HIDDEN_TIME) return this.end('hidden');
    if (now >= this.activeAt + IDLE_TIME) return this.end('idle');
    this.refresh();
  }

  /** Um comando de quem joga. */
  touch(): void {
    this.activeAt = this.options.deviceNow();
  }

  hide(hidden: boolean): void {
    if (hidden === (this.hiddenAt !== null)) return;
    this.hiddenAt = hidden ? this.options.deviceNow() : null;
    if (!hidden) this.touch();
  }

  /** Sai do cais. O lugar na tripulação continua guardado. */
  close(): void {
    if (this.over) return;
    this.over = true;
    for (const stop of this.stops) stop();
    this.options.transport.close();
  }

  private end(reason: DockEnd): void {
    if (this.over) return;
    this.close();
    this.options.onEnd(reason);
  }

  private hearCrew(crew: Crew | null): void {
    if (this.over) return;
    const member = crew?.members[this.options.uid];
    if (!crew || !member) return this.end('gone');
    if (crew.sailing) return this.end('sailing');
    this.crew = crew;
    // O navio trocado pode mudar o lugar, e a API apaga a presença do antigo.
    if (member.place !== this.place) this.join();
    this.refresh();
  }

  /** Registra a presença, uma vez por conexão e por lugar. */
  private join(): void {
    this.joining = this.joining.then(() => this.register()).catch(() => undefined);
  }

  private async register(): Promise<void> {
    const { transport, crew, uid, connection } = this.options;
    const place = this.crew?.members[uid]?.place;
    if (this.over || place === undefined || transport.status === 'closed') return;
    const { presences } = mapNodes(crew);
    const timesOf = async (): Promise<Readonly<Record<string, number>>> => presences.read({ [place]: await transport.read(`${presences.path}/${place}`) }).get(place) ?? {};
    if (this.offlineAt !== null && this.isElsewhere(await timesOf())) return this.end('elsewhere');
    const nameOf = (dial: number): string => `${connection}-${dial}`;
    const dial = ++this.dials;
    const old: Changes = place === this.place ? Object.fromEntries(Array.from({ length: dial - 1 }, (_, i) => [ROOT.presence(crew, place, nameOf(i + 1)).path, null])) : {};
    if (this.place !== null && this.place !== place) void transport.cancelDisconnect([ROOT.presence(crew, this.place, nameOf(dial - 1)).path, ROOT.leftAt(crew, this.place).path]).catch(() => undefined);
    const { path } = ROOT.presence(crew, place, nameOf(dial));
    await transport.onDisconnect({ ...old, [path]: null, [ROOT.leftAt(crew, place).path]: SERVER_TIME });
    await transport.write({ ...old, [path]: SERVER_TIME });
    this.joinedAt = (await timesOf())[nameOf(dial)] ?? this.joinedAt;
    this.place = place;
    this.offlineAt = null;
    this.watchOver();
  }

  /** A mesma conta em outra aba: vale a mais nova. */
  private isElsewhere(times: Readonly<Record<string, number>>): boolean {
    const { joinedAt, options: { connection } } = this;
    return joinedAt !== null && Object.entries(times).some(([name, at]) => !name.startsWith(`${connection}-`) && (at > joinedAt || (at === joinedAt && name > connection)));
  }

  private watchOver(): void {
    if (this.over) return;
    if (this.place !== null && this.offlineAt === null && this.isElsewhere(this.presences.get(this.place) ?? {})) return this.end('elsewhere');
    this.refresh();
  }

  private awaySince = ({ place, joinedAt }: CrewMember): number | null => (this.presences.has(place) ? null : Math.max(joinedAt, this.exits.get(place) ?? 0));

  private refresh(): void {
    const { crew, options: { uid, deviceNow, transport, onChange } } = this;
    if (this.over || !crew) return;
    const now = deviceNow();
    const captain = captainOf(crew, this.awaySince, uid, now + transport.serverOffset);
    const state: DockState = {
      code: crew.code, ship: crew.ship, size: CREW_SIZE[crew.ship], captain: captain === uid,
      online: this.offlineAt === null || now < this.offlineAt + NOTICE_TIME,
      drowsy: now >= this.activeAt + IDLE_TIME - IDLE_WARNING,
      mates: Object.entries(crew.members)
        .sort(([, a], [, b]) => a.joinedAt - b.joinedAt || a.place - b.place)
        .map(([who, { nickname, place }]) => ({ uid: who, nickname, self: who === uid, captain: who === captain, present: who === uid || this.presences.has(place) })),
    };
    if (JSON.stringify(state) === JSON.stringify(this.state)) return;
    this.state = state;
    onChange(state);
  }
}
