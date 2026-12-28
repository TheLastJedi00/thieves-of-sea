/** O mínimo do DOM usado pelas fontes de entrada, para testá-las no Node com `EventTarget`. */

export interface InputElement extends EventTarget {
  getBoundingClientRect(): { readonly left: number; readonly width: number };
  setPointerCapture?(pointerId: number): void;
  /** Ausente em celulares; em navegadores antigos não devolve promessa. */
  requestPointerLock?(): Promise<void> | void;
}

export interface InputDocument extends EventTarget {
  readonly pointerLockElement: unknown;
  readonly visibilityState: string;
  exitPointerLock?(): void;
}

export interface InputPage {
  readonly window: EventTarget;
  readonly document: InputDocument;
}

/** Registra um ouvinte com o tipo do evento, removido quando `signal` aborta. */
export function listen<E extends Event>(target: EventTarget, type: string, signal: AbortSignal, handler: (event: E) => void): void {
  target.addEventListener(type, (event) => handler(event as E), { signal });
}

/** Mantém os eventos do ponteiro no elemento mesmo fora dele. Falha se o ponteiro já sumiu. */
export function capturePointer(element: InputElement, pointerId: number): void {
  try {
    element.setPointerCapture?.(pointerId);
  } catch {
    // Sem captura, o arrasto só para na borda do elemento.
  }
}
