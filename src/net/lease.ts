import { isHeld, LEASE_RENEWAL, LEASE_TIME, type Lease, type NodeRef } from './schema';
import { DeniedError, SERVER_TIME, type Transport } from './transport';

/** Entre um candidato e o seguinte, e antes de tentar de novo, em milissegundos. */
const TURN_TIME = 500;
const RETRY_TIME = 1000;
/** O responsável para de agir antes do fim do prazo: a estimativa da hora do servidor pode errar. */
const MARGIN = 1000;

/**
 * A concessão de responsável pelo navio. As regras do banco garantem que nunca há dois; aqui se tenta na vez certa, se
 * renova e se para a tempo. Horas do servidor, em milissegundos.
 */
export class LeaseKeeper {
  /** O que o banco diz. */
  lease: Lease | null = null;
  /** Desde quando este jogador é o responsável, ou `null`. */
  heldSince: number | null = null;
  /** Última hora em que a concessão com certeza foi dada. */
  private confirmedAt = 0;
  private vacantSince: number;
  private retryAt = 0;
  private busy = false;
  private readonly stop: () => void;

  constructor(
    private readonly transport: Transport,
    private readonly ref: NodeRef<Lease>,
    private readonly seat: number,
    private readonly serverNow: () => number,
  ) {
    this.vacantSince = serverNow();
    this.stop = transport.watch(ref.path, (raw) => this.hear(ref.read(raw)));
  }

  /** Se este jogador é o responsável agora. */
  get held(): boolean {
    return this.heldSince !== null && this.serverNow() < this.confirmedAt + LEASE_TIME - MARGIN;
  }

  /** `turn`: a vez deste jogador entre os que podem assumir, por ordem de entrada, ou `null` se ele não pode. */
  update(turn: number | null): void {
    const now = this.serverNow();
    if (this.heldSince !== null && !this.held) this.heldSince = null;
    if (this.busy) return;
    if (this.heldSince !== null) {
      if (now >= this.confirmedAt + LEASE_RENEWAL) void this.renew(now);
    } else if (turn !== null && now >= this.retryAt && now >= this.openAt() + turn * TURN_TIME) void this.claim();
  }

  /** Deixa o lugar para outro, na hora. */
  release(): void {
    if (this.heldSince === null) return;
    this.lose();
    void this.transport.write({ [this.ref.path]: null }).catch(() => undefined);
    void this.transport.cancelDisconnect([this.ref.path]).catch(() => undefined);
  }

  /** A conexão caiu: quem volta pede de novo. */
  lose(): void {
    this.heldSince = null;
  }

  close(): void {
    this.stop();
    this.lose();
  }

  /** Quando o lugar fica ou ficou vago. O que ainda está no próprio nome, por uma queda curta, já está. */
  private openAt(): number {
    const { lease } = this;
    if (!lease) return this.vacantSince;
    return lease.seat === this.seat ? 0 : lease.at + LEASE_TIME;
  }

  private hear(lease: Lease | null): void {
    if (!lease && this.lease) this.vacantSince = this.serverNow();
    this.lease = lease;
    // Outro assumiu, ou a queda de uma conexão antiga apagou a concessão.
    if (lease?.seat !== this.seat) this.lose();
  }

  private async claim(): Promise<void> {
    this.busy = true;
    this.retryAt = this.serverNow() + RETRY_TIME;
    const { path, read, write } = this.ref;
    try {
      // Antes de assumir: se a conexão cair logo depois, o lugar já fica vago. As regras só apagam o que é de quem caiu.
      void this.transport.onDisconnect({ [path]: null }).catch(() => undefined);
      const mine = { ...(write({ seat: this.seat, at: 0 }) as object), t: SERVER_TIME };
      const { committed, value } = await this.transport.transact(path, (raw) => {
        const lease = read(raw);
        return isHeld(lease, this.serverNow()) && lease.seat !== this.seat ? undefined : mine;
      });
      const lease = read(value);
      if (committed && lease && this.transport.status === 'online') {
        this.confirmedAt = lease.at;
        this.heldSince = this.serverNow();
      }
    } catch {
      // Outro chegou antes, ou a conexão caiu: tenta-se de novo na próxima vez.
    } finally {
      this.busy = false;
    }
  }

  private async renew(sentAt: number): Promise<void> {
    this.busy = true;
    const { path, write } = this.ref;
    try {
      await this.transport.write({ [path]: { ...(write({ seat: this.seat, at: 0 }) as object), t: SERVER_TIME } });
      this.confirmedAt = sentAt;
    } catch (error) {
      if (error instanceof DeniedError) this.lose();
    } finally {
      this.busy = false;
    }
  }
}
