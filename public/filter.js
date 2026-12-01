// Without JavaScript nothing is hidden, so every project stays visible.
(() => {
  for (const scope of document.querySelectorAll('[data-filter-scope]')) {
    const buttons = [...scope.querySelectorAll('[data-filter]')];
    const items = [...scope.querySelectorAll('[data-groups]')];
    const statusEl = scope.querySelector('[data-filter-status]');
    const empty = scope.querySelector('[data-filter-empty]');
    const moreTitle = scope.querySelector('.more-title');
    const noun = scope.dataset.filterNoun || 'item';
    const apply = (id) => {
      let shown = 0, shownMini = 0;
      for (const el of items) {
        const show = id === 'all' || el.dataset.groups.split(' ').includes(id);
        el.hidden = !show;
        if (show) { shown++; if (el.classList.contains('mini')) shownMini++; }
      }
      for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.filter === id));
      if (moreTitle) moreTitle.hidden = shownMini === 0;
      if (empty) empty.hidden = shown > 0;
      const label = buttons.find((b) => b.dataset.filter === id)?.firstChild?.textContent?.trim() ?? id;
      if (statusEl) statusEl.textContent = `Showing ${shown} ${noun}${shown === 1 ? '' : 's'}${id === 'all' ? '' : ` for ${label}`}.`;
    };
    for (const b of buttons) b.addEventListener('click', () => apply(b.dataset.filter));
  }
})();
