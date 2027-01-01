import { createPixelButton } from '../ui/pixel-button';

/** Botão de tela cheia, no jogo e nas telas de entrada. Onde o navegador não a oferece (iPhone), ele não existe. */
export function addFullscreenButton(container: HTMLElement): void {
  if (!document.fullscreenEnabled) return;
  const button = createPixelButton('full', 'Tela cheia', true);
  button.classList.add('fullscreen');
  button.addEventListener('click', () => {
    // Com o foco no botão, `Espaço` o apertaria de novo.
    button.blur();
    const change = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    // O navegador pode recusar: o jogo segue como estava.
    change.catch(() => undefined);
  });
  document.addEventListener('fullscreenchange', () => button.setAttribute('aria-label', document.fullscreenElement ? 'Sair da tela cheia' : 'Tela cheia'));
  container.append(button);
}
