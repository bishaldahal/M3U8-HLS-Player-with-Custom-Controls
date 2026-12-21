import { setupTheme } from '../../lib/theme';
import { ext } from '../../lib/browser';
import {
  defaultBindings,
  keyLabel,
  renderShortcuts,
  watchShortcutBindings,
  type ShortcutBindings,
} from '../../lib/shortcuts';

setupTheme();

const container = document.getElementById('shortcuts-container')!;
const search = document.querySelector<HTMLInputElement>('#shortcut-search')!;
const empty = document.getElementById('no-shortcuts')!;

function filterShortcuts(): void {
  const query = search.value.trim().toLowerCase();
  let matches = 0;
  for (const group of document.querySelectorAll<HTMLElement>('.shortcuts-category')) {
    const category = group.querySelector('h3')?.textContent ?? '';
    for (const row of group.querySelectorAll('li')) {
      const labels = Array.from(
        row.querySelectorAll('.shortcut-desc, kbd, .key-none'),
        (el) => el.textContent,
      );
      labels.push(row.dataset.keys ?? '');
      row.hidden = ![category, ...labels].join(' ').toLowerCase().includes(query);
      if (!row.hidden) matches++;
    }
    group.hidden = !group.querySelector('li:not([hidden])');
  }
  empty.hidden = matches > 0;
}

function show(bindings: ShortcutBindings): void {
  const hint = document.getElementById('shortcut-hint')!;
  const [key] = bindings.toggleShortcuts;
  hint.hidden = !key;
  if (key) hint.querySelector('kbd')!.textContent = keyLabel(key);
  container.replaceChildren(renderShortcuts(bindings));
  filterShortcuts();
}

search.addEventListener('input', filterShortcuts);
show(defaultBindings());
void watchShortcutBindings(show);

document.getElementById('customize-shortcuts')?.addEventListener('click', (event) => {
  event.preventDefault();
  void ext.tabs.create({ url: `${ext.runtime.getURL('options.html')}#shortcuts` });
});
