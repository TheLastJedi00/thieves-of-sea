import type { Storm } from '../climate/storms';
import type { InputActions } from '../input/actions';
import type { ShipPlace } from '../sea/ship-motion';
import { centerOn, pan, restView, spanOf, zoomBy, zoomTo, type ChartView } from './chart';
import { aimInfo, aimTitle } from './chart-info';
import { markerUnderAim, toggleMarker, type Marker, type MarkerOutcome } from './chart-markers';
import type { Operator, Prompt } from './operator';

/** O mapa na mesa de um navio, igual para toda a tripulação. Serializável. */
export interface Chart {
  /** Vista de quem lê o mapa, ou `null` sem ninguém na mesa. */
  readonly view: ChartView | null;
  readonly markers: readonly Marker[];
}

export const EMPTY_CHART: Chart = { view: null, markers: [] };

/** A vista a desenhar: a de quem lê ou, sem ninguém, uma que acompanha o navio. */
export const viewOf = ({ view }: Chart, ship: ShipPlace): ChartView => view ?? restView(ship);

/** O que chega às mãos de quem está na mesa. */
export interface ChartHands extends Omit<InputActions, 'motion'> {
  /** Pessoas na mesa, contando o jogador. */
  readonly people: number;
}

/** Giro do olhar, em radianos, que corre a altura toda do desenho. */
export const DRAG_SPAN = 3.6;
/** Alturas do desenho por segundo, com as teclas ou o joystick. */
const PAN_SPEED = 0.4;

/** Arrastar leva o mapa junto, e as teclas levam a mira. Depois vêm os números e a roda. */
function moveView(view: ChartView, { look, move, choice }: ChartHands, dt: number): ChartView {
  const span = spanOf(view);
  const dragged = pan(view, (look.yaw / DRAG_SPAN + move.x * PAN_SPEED * dt) * span, (look.pitch / DRAG_SPAN - move.y * PAN_SPEED * dt) * span);
  return zoomBy(choice.pick === null ? dragged : zoomTo(dragged, choice.pick), -choice.scroll);
}

/** O que quem assumiu a mesa faz ao mapa: a vista de agora, e se marca ou desmarca o ponto na mira. Quem acaba de abrir a centra no navio. */
export function askChart(view: Chart['view'], hands: ChartHands, ship: ShipPlace, dt: number): { readonly view: ChartView; readonly marks: boolean } {
  return view ? { view: moveView(view, hands, dt), marks: hands.actions.interactAlt.pressed } : { view: centerOn(ship), marks: false };
}

/**
 * Passa ao mapa de um navio que só este cliente muda o que as mãos fazem. `was` e `operator` são o operador antes e depois de `operate()`
 * neste quadro: quem abre centra o navio, a não ser que já haja alguém lendo, e o último a sair larga a vista.
 */
export function handleChart(chart: Chart, was: Operator, operator: Operator, hands: ChartHands, ship: ShipPlace, dt: number): { readonly chart: Chart; readonly outcome: MarkerOutcome | null } {
  if (!operator.reading) return { chart: was.reading && hands.people <= 1 ? { ...chart, view: null } : chart, outcome: null };
  if (!was.reading || !chart.view) return { chart: chart.view ? chart : { ...chart, view: centerOn(ship) }, outcome: null };
  const { view, marks } = askChart(chart.view, hands, ship, dt);
  if (marks) {
    const { markers, outcome } = toggleMarker(chart.markers, view);
    return { chart: { view, markers }, outcome };
  }
  return { chart: view === chart.view ? chart : { ...chart, view }, outcome: null };
}

/** Aviso de quem lê o mapa: o que está na mira e o que se pode fazer. */
export function chartPrompt(chart: Chart, ship: ShipPlace, storms: readonly Storm[] = []): Prompt {
  const view = viewOf(chart, ship);
  return {
    title: aimTitle(aimInfo(view, ship, storms)),
    interact: { label: 'Sair', hold: false },
    interactAlt: { label: markerUnderAim(chart.markers, view) ? 'Desmarcar' : 'Marcar', hold: false },
  };
}
