/** Native selects retain their values and change events for the lighting controller.
 * A shared listbox handles keyboard, pointer and scrolling in the visible UI. */
export function createChoices() {
  const controls = new Map<string, () => void>();
  let closeActive: (() => void) | null = null;
  const labels = {
    loopTemplate: 'Animation template', savedType: 'Preset type',
    reactionKernel: 'Typing effect', previewLayout: 'Preview layout',
    animDirection: 'Direction', paletteCount: 'Colours',
  };

  for (const [id, name] of Object.entries(labels)) {
    const select = document.getElementById(id) as HTMLSelectElement;
    const trigger = document.createElement('button');
    const list = document.createElement('div');
    list.id = id + 'List';
    list.className = 'choice-menu';
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', name);
    select.style.display = 'none';
    select.after(trigger);
    for (const label of Array.from(select.labels ?? [])) label.htmlFor = id + 'Button';

    trigger.id = id + 'Button';
    trigger.type = 'button';
    trigger.className = 'choice-button';
    trigger.setAttribute('role', 'combobox');
    trigger.setAttribute('aria-controls', list.id);
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.append(document.createElement('span'));
    list.hidden = true;
    document.body.append(list);

    let current = -1, term = '', last = 0;
    const options = () => Array.from(select.options);
    const enabled = () => options().filter(o => !o.disabled).map(o => o.index);

    function highlight(index: number, scroll = true) {
      current = index;
      for (const el of Array.from(list.children)) {
        el.classList.toggle('highlight', el.id === id + 'Choice' + index);
      }
      const row = document.getElementById(id + 'Choice' + index);
      if (!row) return;
      trigger.setAttribute('aria-activedescendant', row.id);
      if (scroll) {
        if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop;
        else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight)
          list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight;
      }
    }

    function sync() {
      trigger.disabled = select.disabled;
      const label = select.selectedOptions[0]?.text || name;
      trigger.firstElementChild!.textContent = label;
      trigger.setAttribute('aria-label', name + ', ' + label);
      if (list.childElementCount !== enabled().length) {
        list.replaceChildren(...options().filter(o => !o.disabled).map(o => {
          const item = document.createElement('div');
          item.id = id + 'Choice' + o.index;
          item.setAttribute('role', 'option');
          item.textContent = o.text;
          item.onclick = () => choose(o.index);
          return item;
        }));
      }
      for (const el of Array.from(list.children)) {
        el.setAttribute('aria-selected', String(el.id === id + 'Choice' + select.selectedIndex));
      }
    }

    function close() {
      list.hidden = true;
      trigger.setAttribute('aria-expanded', 'false');
      trigger.removeAttribute('aria-activedescendant');
      closeActive = null;
    }

    function position() {
      const rect = trigger.getBoundingClientRect();
      if (rect.bottom <= 0 || rect.top >= innerHeight) return close();
      const width = Math.min(innerWidth - 28, Math.max(rect.width, id === 'loopTemplate' ? 210 : 154));
      list.style.width = width + 'px';
      list.style.left = Math.max(8, Math.min(rect.left, innerWidth - width - 20)) + 'px';
      const above = rect.top > innerHeight - rect.bottom && innerHeight - rect.bottom < 278;
      list.style.maxHeight = Math.min(310, (above ? rect.top : innerHeight - rect.bottom) - 16) + 'px';
      list.style.top = above ? 'auto' : rect.bottom + 6 + 'px';
      list.style.bottom = above ? innerHeight - rect.top + 6 + 'px' : 'auto';
    }

    function open() {
      closeActive?.();
      closeActive = close;
      sync();
      list.hidden = false;
      trigger.setAttribute('aria-expanded', 'true');
      position();
      highlight(enabled().includes(select.selectedIndex) ? select.selectedIndex : enabled()[0]);
    }

    function choose(index: number) {
      if (select.disabled || !enabled().includes(index)) return;
      close();
      trigger.focus({ preventScroll: true });
      select.selectedIndex = index;
      select.dispatchEvent(new Event('input', { bubbles: true }));
      select.dispatchEvent(new Event('change', { bubbles: true }));
      sync();
    }

    trigger.onclick = () => list.hidden ? open() : close();
    trigger.onblur = () => { if (!list.hidden) close(); };
    list.onmousedown = e => e.preventDefault();
    trigger.addEventListener('wheel', e => {
      if (list.hidden || e.ctrlKey) return;
      e.preventDefault();
      list.scrollTop += e.deltaY * (e.deltaMode === 1 ? 18 : 1);
    }, { passive: false });
    window.addEventListener('scroll', e => {
      // Follow the trigger's scroll ancestors. Timeline autoscroll is unrelated.
      if (!list.hidden && e.target instanceof Node && e.target.contains(trigger)) position();
    }, true);
    trigger.onkeydown = event => {
      if (select.disabled || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
      const key = event.key;
      if (key === 'Escape' && !list.hidden) {
        event.stopPropagation();
        event.preventDefault();
        close();
        return;
      }
      if (key === 'Enter' || key === ' ') {
        event.preventDefault();
        if (event.repeat) return;
        if (list.hidden) open();
        else choose(current);
        return;
      }
      const ids = enabled();
      if (!ids.length) return;
      let next: number;
      if (key === 'Home') next = ids[0];
      else if (key === 'End') next = ids[ids.length-1];
      else if (key === 'ArrowDown' || key === 'ArrowUp') {
        const i = ids.indexOf(list.hidden ? select.selectedIndex : current);
        next = ids[(i + (key === 'ArrowDown' ? 1 : -1) + ids.length) % ids.length];
      } else if (key.length === 1) {
        term = (event.timeStamp - last > 650 ? '' : term) + key.toLowerCase();
        last = event.timeStamp;
        const match = ids.find(i => select.options[i].text.toLowerCase().startsWith(term));
        if (match === undefined) return;
        next = match;
      } else return;
      event.preventDefault();
      if (list.hidden) open();
      highlight(next);
    };
    select.addEventListener('change', sync);
    select.addEventListener('choicesync', sync);
    controls.set(id, sync);
    sync();
  }
  window.addEventListener('resize', () => closeActive?.());
  return {
    sync() { controls.forEach(sync => sync()); },
    close() { closeActive?.(); },
  };
}
