import { type PerspectiveCamera, Vector3 } from 'three';
import { AudioEngine, type Volumes } from '../audio/engine';
import { ArmsSounds } from './sounds/arms-sounds';
import { BattleSounds } from './sounds/battle-sounds';
import { BodySounds } from './sounds/body-sounds';
import { DamageSounds } from './sounds/damage-sounds';
import { HandSounds } from './sounds/hand-sounds';
import { HelmSounds } from './sounds/helm-sounds';
import { HullSounds } from './sounds/hull-sounds';
import { IslandSounds } from './sounds/island-sounds';
import { RigSounds } from './sounds/rig-sounds';
import { Voice, type SoundPart, type SoundScene } from './sounds/scene';
import { SeaSounds } from './sounds/sea-sounds';

// `no-inline`: sem ele, o Vite põe os arquivos pequenos dentro do código, e a CSP do jogo publicado os bloqueia.
const FILES = import.meta.glob<string>('../audio/samples/*.mp3', { query: '?url&no-inline', import: 'default', eager: true });
const SHELF = 'thieves.sound';
const DEFAULTS: Volumes = { on: true, master: 0.8, ambience: 1, effects: 1 };
const STEPS = [0, 20, 40, 60, 80, 100];

/** Sem dados do navegador (aba anônima bloqueada, por exemplo), o volume só não é lembrado. */
function remembered(): Volumes {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(SHELF) ?? '{}');
    return { ...DEFAULTS, ...(typeof saved === 'object' ? saved : null) };
  } catch {
    return DEFAULTS;
  }
}

/** O som do jogo inteiro. Baixa-se depois do começo; sem ele, o jogo segue mudo. */
export class Soundscape {
  readonly engine = new AudioEngine(async (name) => {
    const answer = await fetch(FILES[`../audio/samples/${name}.mp3`]);
    if (!answer.ok) throw new Error(name);
    return answer.arrayBuffer();
  });
  readonly voice = new Voice(this.engine);
  private volumes = remembered();
  private readonly ahead = new Vector3();
  /** Os assuntos. Assunto novo: um arquivo em `sounds/` e uma linha aqui. */
  private readonly parts: readonly SoundPart[] = [new SeaSounds(), new HelmSounds(), new RigSounds(), new HullSounds(), new DamageSounds(), new BattleSounds(), new ArmsSounds(), new BodySounds(), new HandSounds(), new IslandSounds()];

  constructor() {
    this.engine.setVolumes(this.volumes);
    // O navegador só deixa o som começar num gesto. Chamar de novo não faz mal.
    for (const gesture of ['pointerup', 'keydown', 'touchend'] as const) window.addEventListener(gesture, () => this.engine.unlock(), { passive: true });
    document.addEventListener('visibilitychange', () => this.engine.hide(document.hidden));
    document.addEventListener('click', ({ target }) => {
      if (target instanceof Element && target.closest('.lobby button') && !target.closest('.selector')) this.voice.here('botao');
    });
    void this.engine.fetch();
  }

  /** Limite de sons curtos ao mesmo tempo, conforme o nível gráfico. */
  set most(count: number) {
    this.engine.most = count;
  }

  /** Uma vez por quadro, no fim dele. */
  update(scene: Omit<SoundScene, 'heading'>, camera: PerspectiveCamera): void {
    const { x, z } = camera.getWorldDirection(this.ahead);
    const full: SoundScene = { ...scene, heading: Math.atan2(x, -z) };
    this.voice.listen(full);
    for (const part of this.parts) part.update(full, this.voice);
    this.engine.frame(scene.t);
  }

  /** Os seletores da seção Som do menu de pausa. */
  get settings(): { label: string; options: { id: string; label: string }[]; now: string; pick(id: string): void }[] {
    const percent = (label: string, key: 'master' | 'ambience' | 'effects') => ({
      label,
      options: STEPS.map((it) => ({ id: String(it), label: `${it}%` })),
      now: String(Math.round(this.volumes[key] * 100)),
      pick: (id: string) => this.change({ [key]: Number(id) / 100 }),
    });
    return [
      { label: 'Som', options: [{ id: 'on', label: 'Ligado' }, { id: 'off', label: 'Desligado' }], now: this.volumes.on ? 'on' : 'off', pick: (id) => this.change({ on: id === 'on' }) },
      percent('Volume geral', 'master'),
      percent('Volume do mar, do tempo e das ilhas', 'ambience'),
      percent('Volume do navio, do combate e das pessoas', 'effects'),
    ];
  }

  private change(change: Partial<Volumes>): void {
    this.volumes = { ...this.volumes, ...change };
    this.engine.setVolumes(this.volumes);
    this.voice.here('botao');
    try {
      localStorage.setItem(SHELF, JSON.stringify(this.volumes));
    } catch {
      // Fica só até fechar a página.
    }
  }
}
