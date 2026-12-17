/* MADCTRL interactive ASCII art — shared by modals, 404 and static pages. */
(function () {
  'use strict';

  const FONT = {
    ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
    A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
    B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
    C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
    D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
    E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
    F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
    G: ['01111', '10000', '10000', '10111', '10001', '10001', '01111'],
    H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
    I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
    J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
    K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
    L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
    M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
    N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
    O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
    P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
    Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
    R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
    S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
    T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
    U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
    V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
    W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
    X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
    Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
    Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
    0: ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
    1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
    2: ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
    3: ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
    4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
    5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
    6: ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
    7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
    8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
    9: ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
    '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
    '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
    '.': ['00000', '00000', '00000', '00000', '00000', '00000', '00100'],
    '?': ['01110', '10001', '00001', '00010', '00100', '00000', '00100'],
  };

  const GLYPHS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789{}[]()<>/\\|+=*#@%&$;:!?-._~';
  const instances = new Map();

  function randGlyph() {
    return GLYPHS[(Math.random() * GLYPHS.length) | 0];
  }

  function buildMask(text, sx, sy) {
    const letters = String(text || 'MADCTRL').toUpperCase().split('');
    const cellW = 5 * sx;
    const gap = sx;
    const cols = letters.length * cellW + Math.max(0, letters.length - 1) * gap;
    const rows = 7 * sy;
    const active = new Uint8Array(rows * cols);
    const cells = [];
    letters.forEach((ch, li) => {
      const bmp = FONT[ch] || FONT['?'];
      const ox = li * (cellW + gap);
      for (let y = 0; y < 7; y++) {
        for (let x = 0; x < 5; x++) {
          if (bmp[y][x] !== '1') continue;
          for (let dy = 0; dy < sy; dy++) {
            for (let dx = 0; dx < sx; dx++) {
              const cx = ox + x * sx + dx;
              const cy = y * sy + dy;
              const idx = cy * cols + cx;
              active[idx] = 1;
              cells.push(idx);
            }
          }
        }
      }
    });
    return { cols, rows, active, cells, text: letters.join('') };
  }

  function mount(el) {
    if (!el || instances.has(el)) return instances.get(el);
    const text = el.dataset.asciiText || 'MADCTRL';
    const sx = Math.max(1, Math.min(6, Number(el.dataset.asciiSx) || 2));
    const sy = Math.max(1, Math.min(6, Number(el.dataset.asciiSy) || 3));
    const mask = buildMask(text, sx, sy);
    const { cols, rows, active, cells } = mask;
    const chars = new Array(rows * cols).fill(' ');
    for (const idx of cells) chars[idx] = randGlyph();

    const reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const ratio = Math.max(0.01, Math.min(0.35, Number(el.dataset.asciiRatio) || 0.045));
    let timer = 0;
    let running = false;
    let visible = true;
    let pointer = null;
    let burstUntil = 0;

    function render() {
      const lines = new Array(rows);
      for (let r = 0; r < rows; r++) {
        lines[r] = chars.slice(r * cols, r * cols + cols).join('');
      }
      const art = lines.join('\n');
      // A guide watermark is presentation only. Keep the generated glyphs
      // out of the article text, including browser search and selection.
      if (el.classList.contains('doc-ascii')) el.dataset.glyphs = art;
      else el.textContent = art;
    }

    function mutateCell(idx, force) {
      if (!active[idx]) return;
      if (!force && Math.random() > 0.55) return;
      chars[idx] = randGlyph();
    }

    function mutateRandom(count, force) {
      const total = cells.length;
      const n = Math.max(1, Math.min(total, count));
      for (let i = 0; i < n; i++) {
        mutateCell(cells[(Math.random() * total) | 0], force);
      }
    }

    function cellFromPointer() {
      if (!pointer || typeof el.getBoundingClientRect !== 'function') return null;
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) return null;
      const px = pointer.x - r.left;
      const py = pointer.y - r.top;
      const hoverPad = 34;
      if (px < -hoverPad || py < -hoverPad || px > r.width + hoverPad || py > r.height + hoverPad) return null;
      const col = Math.floor((px / r.width) * cols);
      const row = Math.floor((py / r.height) * rows);
      return { row, col };
    }

    function tick() {
      if (document.hidden) return;
      const hot = cellFromPointer();
      const burst = performance.now() < burstUntil;
      if (burst) {
        mutateRandom(Math.ceil(cells.length * 0.28), true);
      } else {
        mutateRandom(Math.ceil(cells.length * ratio), false);
        if (hot) {
          for (let dr = -2; dr <= 2; dr++) {
            const rr = hot.row + dr;
            if (rr < 0 || rr >= rows) continue;
            for (let dc = -3; dc <= 3; dc++) {
              const cc = hot.col + dc;
              if (cc < 0 || cc >= cols) continue;
              mutateCell(rr * cols + cc, true);
            }
          }
        }
      }
      render();
    }

    function start() {
      if (running || reduce) return;
      running = true;
      timer = setInterval(tick, 90);
    }

    function stop() {
      if (!running) return;
      running = false;
      clearInterval(timer);
      timer = 0;
    }

    function onPointerMove(e) {
      pointer = { x: e.clientX, y: e.clientY };
    }
    function onPointerDown(e) {
      if (typeof el.getBoundingClientRect !== 'function') return;
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) return;
      if (e.clientX >= r.left - 24 && e.clientX <= r.right + 24 && e.clientY >= r.top - 24 && e.clientY <= r.bottom + 24) {
        burstUntil = performance.now() + 320;
        if (reduce) {
          mutateRandom(Math.ceil(cells.length * 0.3), true);
          render();
        }
      }
    }
    function onDocVisibility() {
      if (document.hidden) stop();
      else if (visible) start();
    }

    render();
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    document.addEventListener('visibilitychange', onDocVisibility);

    let observer = null;
    if (typeof IntersectionObserver === 'function') {
      observer = new IntersectionObserver((entries) => {
        visible = entries.some((en) => en.isIntersecting);
        if (visible) start();
        else stop();
      }, { threshold: 0.01 });
      observer.observe(el);
    } else {
      start();
    }

    const inst = {
      el,
      start,
      stop,
      render,
      destroy() {
        stop();
        if (observer) observer.disconnect();
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerdown', onPointerDown);
        document.removeEventListener('visibilitychange', onDocVisibility);
        instances.delete(el);
      },
    };
    instances.set(el, inst);
    return inst;
  }

  function mountFill(el) {
    if (!el || instances.has(el)) return instances.get(el);
    const reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    let cols = 0;
    let rows = 0;
    let chars = [];
    let timer = 0;
    let running = false;
    let visible = true;
    let pointer = null;
    let burstUntil = 0;

    function build() {
      const w = window.innerWidth || 1280;
      const h = window.innerHeight || 800;
      cols = Math.max(20, Math.ceil(w / 6.6) + 1);
      rows = Math.max(10, Math.ceil(h / 10) + 1);
      chars = new Array(cols * rows);
      for (let i = 0; i < chars.length; i++) chars[i] = randGlyph();
      render();
    }

    function render() {
      const lines = new Array(rows);
      for (let r = 0; r < rows; r++) lines[r] = chars.slice(r * cols, r * cols + cols).join('');
      el.textContent = lines.join('\n');
    }

    function tick() {
      if (document.hidden || !cols || !rows) return;
      const burst = performance.now() < burstUntil;
      const count = burst ? Math.ceil(chars.length * 0.1) : Math.max(4, Math.ceil(chars.length * 0.012));
      for (let i = 0; i < count; i++) {
        chars[(Math.random() * chars.length) | 0] = randGlyph();
      }
      if (pointer && typeof el.getBoundingClientRect === 'function') {
        const r = el.getBoundingClientRect();
        const px = pointer.x - r.left;
        const py = pointer.y - r.top;
        const col = Math.floor((px / Math.max(1, r.width)) * cols);
        const row = Math.floor((py / Math.max(1, r.height)) * rows);
        if (col >= 0 && row >= 0 && col < cols && row < rows) {
          for (let dr = -1; dr <= 1; dr++) {
            const rr = row + dr;
            if (rr < 0 || rr >= rows) continue;
            for (let dc = -3; dc <= 3; dc++) {
              const cc = col + dc;
              if (cc < 0 || cc >= cols) continue;
              chars[rr * cols + cc] = randGlyph();
            }
          }
        }
      }
      render();
    }

    function start() {
      if (running || reduce) return;
      running = true;
      timer = setInterval(tick, 110);
    }
    function stop() {
      if (!running) return;
      running = false;
      clearInterval(timer);
      timer = 0;
    }
    function onMove(e) { pointer = { x: e.clientX, y: e.clientY }; }
    function onDown() { burstUntil = performance.now() + 300; }
    function onResize() {
      clearTimeout(build._t);
      build._t = setTimeout(() => { build(); }, 120);
    }
    function onVis() {
      if (document.hidden) stop();
      else if (visible) start();
    }

    build();
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onDown, { passive: true });
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', onVis);

    let observer = null;
    if (typeof IntersectionObserver === 'function') {
      observer = new IntersectionObserver((entries) => {
        visible = entries.some((en) => en.isIntersecting);
        if (visible) start();
        else stop();
      }, { threshold: 0.01 });
      observer.observe(el);
    } else {
      start();
    }

    const inst = {
      el, start, stop,
      destroy() {
        stop();
        if (observer) observer.disconnect();
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerdown', onDown);
        window.removeEventListener('resize', onResize);
        document.removeEventListener('visibilitychange', onVis);
        instances.delete(el);
      },
    };
    instances.set(el, inst);
    return inst;
  }

  function mountAll() {
    document.querySelectorAll('[data-ascii-text]').forEach((el) => mount(el));
    document.querySelectorAll('[data-ascii-fill]').forEach((el) => mountFill(el));
  }

  window.MadAscii = { mount, mountAll, instances };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountAll);
  } else {
    mountAll();
  }
})();
