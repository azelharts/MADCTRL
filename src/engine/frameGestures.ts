type StripActions = {
  enabled: () => boolean;
  pause: () => void;
  selected: () => ReadonlySet<number>;
  select: (index: number, range: boolean, toggle: boolean) => void;
  seek: (index: number) => void;
  drop: (indices: ReadonlySet<number>, boundary: number) => void;
};

type Gesture = {
  id: number;
  mode: 'tap' | 'scrub' | 'pan' | 'move';
  start: number;
  x: number;
  initialScroll: number;
  source: number;
  indices: ReadonlySet<number>;
  boundary: number;
  lastFrame: number;
};

/** Pointer work stays on the strip. Only the final drop mutates the project. */
export function bindFrameGestures(strip: HTMLElement, pan: HTMLButtonElement, actions: StripActions) {
  let gesture: Gesture | undefined;
  let autoScroll = 0;
  const buttons = () => Array.from(strip.children) as HTMLButtonElement[];
  const panning = () => pan.getAttribute('aria-pressed') === 'true';

  function setPan(on: boolean) {
    pan.setAttribute('aria-pressed', String(on));
    strip.classList.toggle('pan-enabled', on);
  }

  function syncPan() {
    const fits = !strip.clientWidth || strip.scrollWidth <= strip.clientWidth;
    if (fits) {
      if (gesture?.mode === 'pan') cancel();
      if (panning()) setPan(false);
    }
    pan.disabled = fits;
    pan.title = fits ? 'All frames fit in the timeline' : 'Drag anywhere on the strip to scroll';
  }

  pan.onclick = () => setPan(!panning());
  // Resizing changes the viewport. Frame edits change the content width independently.
  new ResizeObserver(syncPan).observe(strip);

  function cancel() {
    cancelAnimationFrame(autoScroll);
    const id = gesture?.id;
    gesture = undefined;
    if (id !== undefined && strip.hasPointerCapture(id)) strip.releasePointerCapture(id);
    delete strip.dataset.gesture;
    for (const item of strip.querySelectorAll<HTMLElement>('[data-drop], .moving')) {
      item.classList.remove('moving');
      delete item.dataset.drop;
    }
  }

  function update(g: Gesture) {
    const items = buttons();
    const x = g.x - strip.getBoundingClientRect().left + strip.scrollLeft;
    if (g.mode === 'scrub') {
      const i = items.findIndex(item => x < item.offsetLeft + item.offsetWidth + 4);
      const next = i < 0 ? items.length - 1 : i;
      if (g.lastFrame !== next) actions.seek(next);
      g.lastFrame = next;
    } else if (g.mode === 'move') {
      const i = items.findIndex(item => x < item.offsetLeft + item.offsetWidth / 2);
      const boundary = i === -1 ? items.length : i;
      if (boundary === g.boundary) return;
      strip.querySelector('[data-drop]')?.removeAttribute('data-drop');
      const edge = items[boundary] ?? items[items.length - 1];
      edge.dataset.drop = boundary === items.length ? 'after' : 'before';
      g.boundary = boundary;
    }
  }

  function scrollEdge() {
    const g = gesture;
    if (!g || (g.mode !== 'move' && g.mode !== 'scrub')) return;
    const { left, right } = strip.getBoundingClientRect();
    const dx = Math.min(0, g.x - left - 32) + Math.max(0, g.x - right + 32);
    if (dx) {
      const from = strip.scrollLeft;
      strip.scrollLeft += Math.sign(dx) * Math.min(14, Math.ceil(Math.abs(dx) / 3));
      if (strip.scrollLeft !== from) update(g);
    }
    autoScroll = requestAnimationFrame(scrollEdge);
  }

  strip.onpointerdown = event => {
    if (!actions.enabled() || gesture || !event.isPrimary || event.button !== 0) return;
    const y = event.clientY - strip.getBoundingClientRect().top;
    if (y >= strip.clientHeight) return; // Leave the native scrollbar alone.
    const items = buttons();
    const source = items.indexOf((event.target as Element).closest('button') as HTMLButtonElement);
    const mode = panning() ? 'pan' : y < items[0].offsetTop ? 'scrub' : source >= 0 ? 'tap' : 'pan';
    if (mode === 'pan' && pan.disabled) return;
    actions.pause();
    const current = actions.selected();
    const x = event.clientX;
    gesture = {
      mode, source, start: x, x, id: event.pointerId, initialScroll: strip.scrollLeft,
      indices: current.has(source) ? new Set(current) : new Set([source]),
      boundary: -1, lastFrame: -1,
    };
    strip.setPointerCapture(event.pointerId);
    strip.dataset.gesture = mode;
    if (mode === 'scrub') update(gesture);
  };

  strip.onpointermove = event => {
    const g = gesture;
    if (!g || event.pointerId !== g.id) return;
    g.x = event.clientX;
    if (g.mode === 'tap' && Math.abs(g.x - g.start) >= 6) {
      g.mode = 'move';
      strip.dataset.gesture = g.mode;
      for (const i of g.indices) strip.children[i].classList.add('moving');
    }
    if (g.mode === 'pan') strip.scrollLeft = g.initialScroll + g.start - g.x;
    else if (g.mode !== 'tap') {
      update(g);
      cancelAnimationFrame(autoScroll);
      autoScroll = requestAnimationFrame(scrollEdge);
    }
  };

  strip.onpointerup = event => {
    const g = gesture;
    if (!g || event.pointerId !== g.id) return;
    const bounds = strip.getBoundingClientRect();
    const inside = event.clientY >= bounds.top && event.clientY <= bounds.bottom &&
      event.clientX >= bounds.left && event.clientX <= bounds.right;
    cancel();
    if (!inside || !actions.enabled()) return;
    if (g.mode === 'move') actions.drop(g.indices, g.boundary);
    if (g.mode === 'tap') actions.select(g.source, event.shiftKey, event.ctrlKey || event.metaKey);
  };
  strip.onlostpointercapture = strip.onpointercancel = event => {
    if (event.pointerId === gesture?.id) cancel();
  };
  return { cancel, syncPan, get active() { return !!gesture; } };
}
