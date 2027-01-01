import type { Hud } from './hud';

/** Entra na tela cheia ou sai dela. O navegador pode recusar: o jogo segue como estava. */
export function toggleFullscreen(): void {
  const change = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: 'hide' });
  change.catch(() => undefined);
}

/** No toque, fora da tela cheia, um botão que pisca para chamar a ela. No resto, ela fica no menu de pausa. */
export function inviteFullscreen(hud: Hud): void {
  // O iPhone não a oferece.
  if (!document.fullscreenEnabled || !matchMedia('(pointer: coarse)').matches) return;
  const button = hud.createButton('full', 'Tela cheia', toggleFullscreen);
  button.classList.add('blink');
  const show = (): void => void (button.hidden = document.fullscreenElement !== null);
  document.addEventListener('fullscreenchange', show);
  show();
}
