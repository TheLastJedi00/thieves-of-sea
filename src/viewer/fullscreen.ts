const EXPAND = 'M1 4V1h3M8 1h3v3M11 8v3H8M4 11H1V8';
const SHRINK = 'M4 1v3H1M11 4H8V1M8 11V8h3M1 8h3v3';

/** Botão de tela cheia, no jogo e nas telas de entrada. Onde o navegador não a oferece (iPhone), ele não existe. */
export function addFullscreenButton(container: HTMLElement): void {
  if (!document.fullscreenEnabled) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'fullscreen';
  const show = (): void => {
    const on = document.fullscreenElement !== null;
    button.setAttribute('aria-label', on ? 'Sair da tela cheia' : 'Tela cheia');
    button.innerHTML = `<svg viewBox="0 0 12 12" aria-hidden="true"><path d="${on ? SHRINK : EXPAND}"/></svg>`;
  };
  button.addEventListener('click', () => {
    // Com o foco no botão, `Espaço` o apertaria de novo.
    button.blur();
    const change = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    // O navegador pode recusar: o jogo segue como estava.
    change.catch(() => undefined);
  });
  document.addEventListener('fullscreenchange', show);
  show();
  container.append(button);
}
