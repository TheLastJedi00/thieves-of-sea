import { LOOPS, SHOTS, type Bus, type LoopId, type ShotId, type SoundSpec } from './catalog';
import { LOOP_LAYERS, type Layer } from './loops';
import { roomFor, type Heard } from './mix';
import { makeTexture, TEXTURE_RATE, type TextureId } from './textures';

/** Apagar sem estalo, em segundos. */
const CUT = 0.05;
/** Entre um ajuste e outro dos sons contínuos, e o tempo de chegar ao novo valor. */
const TUNE = 0.05;
const GLIDE = 0.06;
/** Abaixo disto não se ouve: nem começa. */
const FAINT = 0.004;
/** As gravações são guardadas nesta taxa, para ocupar menos memória. */
const DECODE_RATE = 32000;

/** Volumes do menu, de 0 a 1. */
export interface Volumes {
  readonly on: boolean;
  readonly master: number;
  readonly ambience: number;
  readonly effects: number;
}

interface Channel {
  readonly input: GainNode;
  readonly filter: BiquadFilterNode;
  readonly pan: StereoPannerNode;
}
interface Playing extends Channel {
  readonly rank: number;
  readonly gain: number;
  readonly source: AudioBufferSourceNode;
}
interface Running extends Channel {
  readonly id: LoopId;
  readonly layers: readonly { readonly layer: Layer; readonly source: AudioBufferSourceNode; readonly filter: BiquadFilterNode; readonly gain: GainNode }[];
  /** Quadro em que foi pedido pela última vez. */
  asked: number;
}

/**
 * O desenho do som, sobre o Web Audio. Dois verbos bastam:
 * - `play(id, heard)`: toca uma vez.
 * - `sustain(key, id, x, y, heard)`: mantém um som contínuo. Chame a CADA quadro enquanto ele deve soar; no quadro em que
 *   não for chamado, ele se apaga sozinho.
 * No fim de cada quadro, chame `frame(t)`.
 */
export class AudioEngine {
  /** Sons curtos ao mesmo tempo. */
  most = 24;
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private buses!: Record<Bus, GainNode>;
  private echo!: { readonly send: GainNode; readonly delay: DelayNode };
  private volumes: Volumes = { on: true, master: 0.8, ambience: 1, effects: 1 };
  private readonly samples = new Map<string, AudioBuffer>();
  private readonly textures = new Map<TextureId, AudioBuffer>();
  private readonly lastPick = new Map<ShotId, number>();
  private voices: Playing[] = [];
  private readonly loops = new Map<string, Running>();
  private frames = 0;
  private tunedAt = -1;
  private tuning = false;
  private clock = 0;
  private hidden = false;

  /** `load` traz os bytes de `samples/<name>.mp3`. */
  constructor(private readonly load: (name: string) => Promise<ArrayBuffer>) {}

  /** Chame dentro de um gesto (toque, clique ou tecla). Pode chamar de novo: só a primeira vez conta. */
  unlock(): void {
    if (!this.ctx) this.build();
    if (!this.hidden && this.ctx!.state !== 'running') void this.ctx!.resume().catch(() => undefined);
  }

  get running(): boolean {
    return this.ctx?.state === 'running';
  }

  /** Quantos sons tocam agora. */
  get count(): { readonly shots: number; readonly loops: number } {
    return { shots: this.voices.length, loops: this.loops.size };
  }

  /** Aba escondida: tudo se cala em 0,3 s e volta com ela. */
  hide(hidden: boolean): void {
    this.hidden = hidden;
    const { ctx } = this;
    if (!ctx) return;
    if (!hidden) void ctx.resume().catch(() => undefined);
    this.setMaster();
    if (hidden) setTimeout(() => this.hidden && void ctx.suspend().catch(() => undefined), 300);
  }

  setVolumes(volumes: Volumes): void {
    this.volumes = volumes;
    if (!this.ctx) return;
    this.setMaster();
    for (const bus of ['ambience', 'effects'] as const) this.buses[bus].gain.setTargetAtTime(volumes[bus] ** 2, this.ctx.currentTime, 0.03);
  }

  /** Eco do lugar: `amount` de 0 (nenhum) a 1, com `time` segundos entre as repetições. */
  setEcho(amount: number, time = 0.16): void {
    if (!this.ctx) return;
    this.echo.send.gain.setTargetAtTime(amount * 0.6, this.ctx.currentTime, 0.1);
    this.echo.delay.delayTime.setTargetAtTime(time, this.ctx.currentTime, 0.2);
  }

  /** Baixa as gravações na ordem dada. A que falha fica muda, e as outras seguem. */
  async fetch(ids: readonly ShotId[] = Object.keys(SHOTS) as ShotId[]): Promise<void> {
    const names = ids.flatMap((id) => Array.from({ length: SHOTS[id].count }, (_, i) => `${id}-${i + 1}`)).filter((name) => !this.samples.has(name));
    const decoder = new OfflineAudioContext(1, 1, DECODE_RATE);
    const work = async (): Promise<void> => {
      for (let name = names.shift(); name; name = names.shift()) {
        const wanted = name;
        await this.load(wanted).then((bytes) => decoder.decodeAudioData(bytes)).then((buffer) => void this.samples.set(wanted, buffer), () => undefined);
      }
    };
    await Promise.all(Array.from({ length: 4 }, work));
  }

  /**
   * Toca `id` uma vez, numa variação sorteada, nunca a mesma duas vezes seguidas. `level`: força do acontecimento, de 0 a 1.
   * `pick`: força uma variação (a mesa de som do `?dev`).
   */
  play(id: ShotId, heard: Heard, { level = 1, pitch = 1, pick }: { readonly level?: number; readonly pitch?: number; readonly pick?: number } = {}): void {
    const { ctx } = this;
    if (!ctx || ctx.state !== 'running') return;
    const spec = SHOTS[id];
    const gain = heard.gain * spec.gain * level;
    if (gain < FAINT) return;
    const chosen = pick ?? this.choose(id, spec.count);
    const buffer = this.samples.get(`${id}-${chosen + 1}`);
    if (!buffer) return;
    const out = roomFor(this.voices, { rank: spec.rank, gain }, this.most);
    if (out === 'no') return;
    if (out !== null) this.silence(this.voices[out]);
    const source = new AudioBufferSourceNode(ctx, { buffer, playbackRate: pitch * (pick === undefined ? 0.95 + 0.1 * Math.random() : 1) });
    const channel = this.channel(spec, heard, gain * (pick === undefined ? 0.88 + 0.12 * Math.random() : 1));
    source.connect(channel.input);
    const voice: Playing = { ...channel, source, rank: spec.rank, gain };
    source.onended = () => {
      this.voices = this.voices.filter((it) => it !== voice);
      channel.pan.disconnect();
    };
    this.voices.push(voice);
    source.start(ctx.currentTime + heard.delay);
    if (spec.boom && gain > 0.25) this.duck(ctx.currentTime + heard.delay, gain);
  }

  /** Mantém o som contínuo `id`. `key` separa dois iguais ao mesmo tempo (ex.: `furo-ship-0-3`). `x` e `y`: ver `LOOP_KNOBS`. */
  sustain(key: string, id: LoopId, x: number, y: number, heard: Heard): void {
    const { ctx } = this;
    if (!ctx || ctx.state !== 'running') return;
    const gain = heard.gain * LOOPS[id].gain;
    let it = this.loops.get(key);
    if (!it) {
      if (gain < FAINT) return;
      it = this.launch(key, id, heard);
    }
    it.asked = this.frames;
    if (!this.tuning) return;
    const now = ctx.currentTime;
    it.input.gain.setTargetAtTime(gain, now, GLIDE);
    it.filter.frequency.setTargetAtTime(heard.cutoff, now, GLIDE);
    it.pan.pan.setTargetAtTime(heard.pan, now, GLIDE);
    for (const { layer, filter, gain } of it.layers) {
      gain.gain.setTargetAtTime(Math.max(0, layer.gain(x, y, this.clock)), now, GLIDE);
      filter.frequency.setTargetAtTime(Math.max(40, layer.freq(x, y, this.clock)), now, GLIDE);
    }
  }

  /** Fim do quadro, com o relógio do mar: apaga os contínuos que ninguém pediu. */
  frame(t: number): void {
    const { ctx } = this;
    if (!ctx) return;
    for (const [key, it] of this.loops) if (it.asked !== this.frames) this.stop(key, it);
    this.frames++;
    this.clock = t;
    this.tuning = ctx.currentTime - this.tunedAt >= TUNE;
    if (this.tuning) this.tunedAt = ctx.currentTime;
  }

  /** Cala tudo de uma vez: trocou-se de viagem. */
  reset(): void {
    for (const voice of this.voices) this.silence(voice);
    for (const [key, it] of this.loops) this.stop(key, it);
  }

  /** O mar e o vento se abaixam por um instante: é o que dá tamanho ao estouro. */
  private duck(at: number, gain: number): void {
    const bus = this.buses.ambience.gain;
    const full = this.volumes.ambience ** 2;
    bus.cancelScheduledValues(at);
    bus.setTargetAtTime(full * (1 - 0.7 * Math.min(1, gain)), at, 0.015);
    bus.setTargetAtTime(full, at + 0.35, 0.45);
  }

  private build(): void {
    const ctx = (this.ctx = new AudioContext({ latencyHint: 'interactive' }));
    const limiter = new DynamicsCompressorNode(ctx, { threshold: -5, knee: 4, ratio: 14, attack: 0.002, release: 0.18 });
    this.master = new GainNode(ctx, { gain: 0 });
    this.master.connect(limiter).connect(ctx.destination);
    this.buses = { ambience: new GainNode(ctx), effects: new GainNode(ctx) };
    const delay = new DelayNode(ctx, { maxDelayTime: 1, delayTime: 0.16 });
    const back = new GainNode(ctx, { gain: 0.45 });
    const dull = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 1900 });
    const send = new GainNode(ctx, { gain: 0 });
    this.echo = { send, delay };
    send.connect(delay).connect(dull).connect(back).connect(delay);
    dull.connect(this.master);
    for (const bus of Object.values(this.buses)) {
      bus.connect(this.master);
      bus.connect(send);
    }
    this.setVolumes(this.volumes);
  }

  private setMaster(): void {
    const { on, master } = this.volumes;
    this.master.gain.setTargetAtTime(on && !this.hidden ? master ** 2 * 2 : 0, this.ctx!.currentTime, 0.05);
  }

  private channel({ bus }: SoundSpec, { cutoff, pan }: Heard, gain: number): Channel {
    const ctx = this.ctx!;
    const input = new GainNode(ctx, { gain });
    const filter = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: cutoff, Q: 0.5 });
    const panner = new StereoPannerNode(ctx, { pan });
    input.connect(filter).connect(panner).connect(this.buses[bus]);
    return { input, filter, pan: panner };
  }

  private launch(key: string, id: LoopId, heard: Heard): Running {
    const ctx = this.ctx!;
    const channel = this.channel(LOOPS[id], heard, 0);
    const layers = LOOP_LAYERS[id].map((layer) => {
      const buffer = this.texture(layer.texture);
      const source = new AudioBufferSourceNode(ctx, { buffer, loop: true, playbackRate: layer.rate });
      const filter = new BiquadFilterNode(ctx, { type: layer.filter, Q: layer.q, frequency: 400 });
      const gain = new GainNode(ctx, { gain: 0 });
      source.connect(filter).connect(gain).connect(channel.input);
      source.start(0, Math.random() * buffer.duration);
      return { layer, source, filter, gain };
    });
    const it: Running = { ...channel, id, layers, asked: this.frames };
    this.loops.set(key, it);
    return it;
  }

  private texture(id: TextureId): AudioBuffer {
    let buffer = this.textures.get(id);
    if (!buffer) {
      const data = makeTexture(id);
      buffer = new AudioBuffer({ length: data.length, sampleRate: TEXTURE_RATE });
      buffer.getChannelData(0).set(data);
      this.textures.set(id, buffer);
    }
    return buffer;
  }

  private choose(id: ShotId, count: number): number {
    if (count === 1) return 0;
    const last = this.lastPick.get(id);
    let pick = Math.floor(Math.random() * (last === undefined ? count : count - 1));
    if (last !== undefined && pick >= last) pick++;
    this.lastPick.set(id, pick);
    return pick;
  }

  private silence(voice: Playing): void {
    const now = this.ctx!.currentTime;
    this.voices = this.voices.filter((it) => it !== voice);
    voice.input.gain.setTargetAtTime(0, now, CUT / 4);
    voice.source.stop(now + CUT);
  }

  private stop(key: string, { input, layers, pan }: Running): void {
    const now = this.ctx!.currentTime;
    this.loops.delete(key);
    input.gain.cancelScheduledValues(now);
    input.gain.setTargetAtTime(0, now, 0.07);
    for (const { source } of layers) source.stop(now + 0.4);
    layers[0].source.onended = () => pan.disconnect();
  }
}
