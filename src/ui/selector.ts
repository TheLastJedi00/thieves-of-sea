import './selector.css';

export interface SelectorOption {
  id: string;
  label: string;
}

export interface Selector {
  /** Escolhe uma opção, como se o botão fosse apertado. */
  select(id: string): void;
  /** Mostra só estas opções. */
  offer(ids: readonly string[]): void;
}

/** Cria um seletor (grupo de botões exclusivos) em `row` e escolhe `initial`, ou a primeira opção. */
export function createSelector(label: string, options: readonly SelectorOption[], onSelect: (id: string) => void, row: HTMLElement, initial = options[0]?.id): Selector {
  const group = document.createElement('div');
  group.className = 'selector';
  group.setAttribute('role', 'radiogroup');
  group.setAttribute('aria-label', label);

  const buttons = options.map((option) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = option.label;
    button.dataset.id = option.id;
    button.setAttribute('role', 'radio');
    button.addEventListener('click', () => select(option.id));
    return button;
  });

  const select = (id: string): void => {
    for (const button of buttons) button.setAttribute('aria-checked', String(button.dataset.id === id));
    onSelect(id);
  };

  group.append(...buttons);
  row.append(group);
  if (initial !== undefined) select(initial);
  return {
    select,
    offer: (ids) => {
      for (const button of buttons) button.hidden = !ids.includes(button.dataset.id!);
    },
  };
}
