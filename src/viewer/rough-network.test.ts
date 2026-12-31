import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { trafficLine } from './dev-panel';
import { RoughNetwork } from './rough-network';

/** Uma conexão de mentira, que o teste abre e usa pelos dois lados. */
class Wire {
  static readonly all: Wire[] = [];
  readyState = 0;
  onopen: ((event: unknown) => void) | null = null;
  onmessage: ((event: unknown) => void) | null = null;
  onclose: ((event: unknown) => void) | null = null;
  readonly sent: string[] = [];
  constructor(readonly url: string) {
    Wire.all.push(this);
  }
  open(): void {
    this.readyState = 1;
    this.onopen?.({});
  }
  send(data: string): void {
    this.sent.push(data);
  }
  close(): void {
    this.readyState = 3;
  }
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('CloseEvent', class {});
  Wire.all.length = 0;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function rough(random: () => number = () => 0.5) {
  const network = new RoughNetwork(random);
  const scope = { WebSocket: Wire as unknown as typeof WebSocket };
  network.install(scope);
  const got: string[] = [];
  const dial = () => {
    const socket = new scope.WebSocket('ws://mar');
    socket.onopen = () => got.push('aberta');
    socket.onmessage = ({ data }) => got.push(data);
    socket.onclose = () => got.push('fechada');
    return socket;
  };
  return { network, got, dial };
}

it('com a rede boa, tudo passa na hora', () => {
  const { got, dial } = rough();
  const socket = dial();
  Wire.all[0].open();
  socket.send('a');
  Wire.all[0].onmessage!({ data: 'b' });
  expect([got, Wire.all[0].sent, socket.readyState]).toEqual([['aberta', 'b'], ['a'], 1]);
});

it('atrasa cada sentido, e a mensagem retida segura as seguintes, sem trocar a ordem', () => {
  // Por mensagem, um sorteio para a variação e outro para a retenção. O primeiro par é o da abertura.
  const draws = [0, 0.9, 0, 0.9, 0, 0.01, 0, 0.9];
  const { network, got, dial } = rough(() => draws.shift() ?? 0.9);
  const socket = dial();
  Wire.all[0].open();
  network.weather = { delay: 300, jitter: 100, loss: 0.05 };
  for (const data of ['1', '2', '3']) socket.send(data);
  vi.advanceTimersByTime(299);
  expect(Wire.all[0].sent).toEqual([]);
  vi.advanceTimersByTime(2);
  expect(Wire.all[0].sent).toEqual(['1']);
  vi.advanceTimersByTime(990);
  expect(Wire.all[0].sent).toEqual(['1']);
  vi.advanceTimersByTime(20);
  expect(Wire.all[0].sent).toEqual(['1', '2', '3']);
  Wire.all[0].onmessage!({ data: 'volta' });
  vi.advanceTimersByTime(200);
  expect(got).toEqual(['aberta']);
  vi.advanceTimersByTime(300);
  expect(got).toEqual(['aberta', 'volta']);
});

it('a queda fecha as conexões, e as novas só saem quando a rede volta', () => {
  const { network, got, dial } = rough();
  dial();
  Wire.all[0].open();
  network.down = true;
  expect([got, Wire.all[0].readyState]).toEqual([['aberta', 'fechada'], 3]);
  Wire.all[0].onmessage!({ data: 'tarde' });
  const again = dial();
  expect([Wire.all.length, again.readyState]).toEqual([1, 0]);
  network.down = false;
  Wire.all[1].open();
  expect(got).toEqual(['aberta', 'fechada', 'aberta']);
});

it('a linha do painel resume o tráfego da sessão', () => {
  expect(trafficLine(null)).toBe('Rede: sozinho');
  expect(trafficLine({ bytes: 123_400, perHour: 7.25, messages: { rota: 3, posição: 90 } })).toBe('Rede 123 kB · 7.3 MB/h · posição 90 · rota 3');
});
