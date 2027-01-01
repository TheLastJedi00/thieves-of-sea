import { outfitName } from '../crew/outfits';
import { LIVERY_PARTS, mostOf, PLAIN_LIVERY, wear, writeLivery, type Livery, type LiveryPart } from '../economy/livery';
import { LOOKS, type Look } from '../economy/prices';
import type { MateState } from '../net/session';
import { lookName } from '../ships/livery-looks';
import type { Vessel } from './vessel';

/** Veste de graça os navios e a gente simulada, para olhar. Só para o painel de desenvolvimento. */
export class DevWardrobe {
  private livery: Livery | null = null;
  private outfit: number | 'each' = 0;

  /** Uma lista por categoria. A de conjuntos troca as outras. */
  lists(): HTMLElement[] {
    const lists = new Map<Look, HTMLSelectElement>();
    const list = (look: Look, options: readonly string[], onChange: (option: number) => void) => {
      const element = document.createElement('select');
      element.setAttribute('aria-label', LOOKS[look].name);
      options.forEach((name, option) => element.append(new Option(`${LOOKS[look].name}: ${name}`, String(option))));
      element.addEventListener('change', () => onChange(Number(element.value)));
      lists.set(look, element);
    };
    const names = (most: number, name: (option: number) => string) => Array.from({ length: most + 1 }, (_, option) => name(option));
    const dress = (look: LiveryPart | 'set', option: number) => {
      this.livery = wear(this.livery ?? PLAIN_LIVERY, look, option);
      for (const part of LIVERY_PARTS) lists.get(part)!.value = String(this.livery[part]);
    };
    list('set', names(LOOKS.set.options, (option) => lookName('set', option)), (option) => dress('set', option));
    for (const part of LIVERY_PARTS) list(part, names(mostOf(part), (option) => lookName(part, option)), (option) => dress(part, option));
    list('outfit', [...names(LOOKS.outfit.options, outfitName), 'Uma de cada'], (option) => (this.outfit = option > LOOKS.outfit.options ? 'each' : option));
    return [...lists.values()];
  }

  /** Prova a aparência em todos os navios do mapa. Sem escolha alguma, não mexe em nada. */
  fit(ships: readonly Vessel[]): void {
    if (this.livery) for (const ship of ships) ship.trying = writeLivery(this.livery);
  }

  dressed(mates: MateState[]): MateState[] {
    const { outfit } = this;
    return outfit ? mates.map((mate) => ({ ...mate, outfit: outfit === 'each' ? mate.seat % (LOOKS.outfit.options + 1) : outfit })) : mates;
  }
}
