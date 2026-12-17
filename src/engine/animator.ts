import { bindFrameGestures } from './frameGestures';
import { applyFrameOrder, planFrames, type FrameAction } from './timeline';
import { interactive, sampleLoop } from './keyTracks';
import { setStageTitle } from './controlMotion';
import { importGif } from './gif';
import { createReactionEditor, type RenderReaction } from './reactionEditor';
import { decode, elapsedMs, encode, flatten, frameAt, frameMs, makeLoop, thumbnail, FILE_LIMIT, LAYER_LIMIT, LIMIT, SIZE, type Key, type Loop } from './loops';

type ImportSource = { name: string; previous: string; index: number };
type Version = { selection: number[]; project: Loop; track: number | null; index: number; source?: ImportSource };
const STORAGE = 'madctrl-loop-v1';

function el<T extends HTMLElement = HTMLButtonElement>(id: string) {
  return document.getElementById(id) as T;
}

export function createAnimator(
  keys: Key[],
  drawFrame: (frame: Uint8Array) => void,
  updateRangeFill: (input: HTMLInputElement) => void,
  playbackChanged: () => void,
  transition: () => void,
  renderReaction: RenderReaction,
  changed: () => void,
) {
  let loop = makeLoop(keys, 'Neon tide');
  let source: ImportSource | undefined;
  const keySelection = new Set<number>();
  let selected = new Set([0]);
  let paintLayers = new Set([0]);
  let multi = false, anchor = 0, paused = false;
  const layers = () => [loop.frames, ...loop.overlays];
  const ordered = () => [...selected].sort((a,b) => a - b);
  const composite = (i = index) => flatten(loop, i);
  const play = el('previewLoop');

  function setSelection(indices: number[]) {
    selected = new Set(indices);
    index = anchor = indices[0];
  }

  function resetSelection() {
    setSelection([index]);
    paintLayers = new Set([0]);
    multi = false;
    keySelection.clear();
  }
  try {
    const stored = localStorage.getItem(STORAGE);
    if (stored) {
      loop = decode(stored, keys);
      el('draftState').textContent = 'Saved locally';
    }
  } catch {
    el('draftState').textContent = 'Draft unavailable';
  }
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE + '-source') || 'null');
    if (saved && saved.draft === encode(loop) && typeof saved.name === 'string' && saved.name.length <= 255 &&
        Number.isInteger(saved.index) && saved.index >= 0 && saved.index < decode(saved.previous, keys).frames.length) {
      source = { name: saved.name, previous: saved.previous, index: saved.index };
    }
  } catch { /* Ignore stale import metadata without losing the current draft. */ }

  let project = loop;
  let track: number | null = null;
  let picking = false;
  let gradientAnchor: Key | undefined;
  let index = 0;
  let active = false;
  let locked = false;
  let playing = false;
  let request = 0;
  let started = 0;
  let brush = '#23e8f9';
  let tool: 'brush' | 'select' | 'gradient' | 'erase' = 'select';
  const undo: Version[] = [], redo: Version[] = [];
  const output = new Uint8Array(SIZE);
  const strip = el<HTMLDivElement>('frames');
  const overlay = el<HTMLDivElement>('paintKeys');
  const title = el<HTMLInputElement>('animationName');
  const duration = el<HTMLInputElement>('frameDuration');
  const blend = el<HTMLInputElement>('fadeFrames');
  const colour = el<HTMLInputElement>('brush');
  const file = el<HTMLInputElement>('loopFile');
  const gifFile = el<HTMLInputElement>('gifFile');
  const notice = el('fileNotice');
  let importing: AbortController | undefined;

  function cancelImport() {
    importing?.abort();
    importing = undefined;
    el('importGif').disabled = false;
    el('cancelGif').hidden = true;
    notice.textContent = '';
  }
  const keyButtons: HTMLButtonElement[] = [];
  const reactions = createReactionEditor(keys, () => project, editReaction, drawFrame, renderReaction, updateRangeFill, keySelection);
  function draw(frame: Uint8Array) {
    if (reactions.testing) return;
    if (track === null) reactions.show(frame);
    else drawFrame(frame);
  }

  function save() {
    changed();
    try {
      const draft = encode(project);
      localStorage.setItem(STORAGE, draft);
      if (source) localStorage.setItem(STORAGE + '-source', JSON.stringify({ ...source, draft }));
      else localStorage.removeItem(STORAGE + '-source');
      el('draftState').textContent = 'Saved locally';
    } catch {
      el('draftState').textContent = 'Export to keep';
    }
  }

  function highlight(next: number, follow = false) {
    strip.children[index]?.classList.remove('current');
    const previous = strip.children[index] as HTMLButtonElement | undefined;
    if (previous) previous.tabIndex = -1;
    index = next;
    const button = strip.children[index] as HTMLButtonElement;
    if (!button) return;
    button.classList.add('current');
    button.tabIndex = 0;
    if (follow && (button.offsetLeft < strip.scrollLeft ||
      button.offsetLeft + button.clientWidth > strip.scrollLeft + strip.clientWidth)) {
      strip.scrollLeft = button.offsetLeft - strip.clientWidth / 2;
    }
    el('framePosition').textContent = (index + 1) + ' / ' + loop.frames.length;
  }

  function syncSelection() {
    Array.from(strip.children).forEach((b, i) => {
      const next = String(selected.has(i));
      if (b.getAttribute('aria-pressed') !== next) b.setAttribute('aria-pressed', next);
    });
    el('moveEarlier').disabled = selected.has(0);
    el('moveLater').disabled = selected.has(loop.frames.length - 1);
    const limit = frameLimit();
    el('frameLimit').textContent = track === null ? LIMIT + ' frames max' : limit + ' available for this track';
    el('addFrame').disabled = loop.frames.length >= limit;
    el('copyFrame').disabled = loop.frames.length + selected.size > limit;
    el('removeFrame').disabled = selected.size >= loop.frames.length;
    const ms = frameMs(loop, index);
    const mixed = [...selected].some(i => frameMs(loop, i) !== ms);
    duration.placeholder = mixed ? 'Mixed' : '';
    duration.value = mixed ? '' : String(ms);
    el('shortenFrame').disabled = mixed || ms <= 50;
    el('lengthenFrame').disabled = mixed || ms >= 1000;
    el('applyDuration').disabled = mixed || !loop.durations;
    el('timingNotice').textContent = '';
    el('sequenceStats').textContent = (selected.size > 1 ? selected.size + ' selected · ' : '') +
      (elapsedMs(loop) / 1000).toFixed(2) + ' s';
    el('selectFrames').setAttribute('aria-pressed', String(multi));
    el('selectFrames').textContent = multi ? 'Done' : 'Select multiple';
  }

  function selectFrame(i: number, extend: boolean, toggle: boolean, follow = true) {
    stop();
    if (extend) {
      selected.clear();
      for (let n = Math.min(i, anchor); n <= Math.max(i, anchor); n++) selected.add(n);
    } else {
      if (!toggle) selected.clear();
      if (selected.has(i) && selected.size > 1) {
        selected.delete(i);
        i = ordered()[0];
      } else selected.add(i);
      anchor = i;
    }
    highlight(i, follow);
    syncSelection();
    draw(composite());
  }

  const trackFrames = () => Object.values(project.tracks ?? {}).reduce((total, row) => total + row.frames.length, 0);
  const frameLimit = () => track === null ? LIMIT : LIMIT - trackFrames() + loop.frames.length;
  function keyName(slot: number) {
    const key = keys.find(k => k.slot === slot)!;
    const side = ['Ctrl','Alt','Shift'].includes(key.label) ? (key.cx < .5 ? 'Left ' : 'Right ') : '';
    return side + (key.label || 'Space');
  }

  function switchTrack(slot: number | null) {
    stop();
    reactions.clear();
    picking = false;
    gradientAnchor = undefined;
    track = slot;
    loop = slot === null ? project : project.tracks![slot];
    index = 0;
    resetSelection();
  }

  function chooseTrigger(k: Key) {
    if (project.tracks?.[k.slot]) {
      switchTrack(k.slot);
      render();
    } else if (trackFrames() < LIMIT) {
      edit(() => {
        const hit = new Uint8Array(SIZE);
        hit.set(rgb(brush), k.slot * 3);
        project.tracks ??= {};
        project.tracks[k.slot] = { name: String(k.slot), ms: 180, blend: true, overlays: [],
          frames: trackFrames() === LIMIT - 1 ? [hit] : [hit, new Uint8Array(SIZE)] };
        switchTrack(k.slot);
        tool = 'brush';
      });
    }
    overlay.focus({ preventScroll: true });
  }

  function renderTracks() {
    const panel = el<HTMLDivElement>('keyTracks');
    const rows = [null, ...Object.keys(project.tracks ?? {}).map(Number)];
    if (panel.dataset.rows !== JSON.stringify(rows)) {
      panel.dataset.rows = JSON.stringify(rows);
      panel.replaceChildren(...rows.map(slot => {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.slot = String(slot);
        button.append(document.createElement('strong'), document.createElement('span'));
        button.firstElementChild!.textContent = slot === null ? 'Main loop' : keyName(slot);
        button.onclick = () => {
          if (track === slot) return;
          switchTrack(slot);
          render();
        };
        return button;
      }));
    }
    rows.forEach((slot, i) => {
      const row = slot === null ? project : project.tracks![slot];
      const button = panel.children[i];
      button.setAttribute('aria-pressed', String(slot === track));
      button.lastElementChild!.textContent = (slot === null ? 'Loop' : 'Press') + ' · ' + (elapsedMs(row) / 1000).toFixed(2) + ' s';
    });
    el('removeKeyTrack').hidden = track === null;
    el('addKeyTrack').disabled = trackFrames() >= LIMIT;
    el('trackStats').textContent = trackFrames() + ' / ' + LIMIT + ' key frames';
    el('timelineTitle').textContent = track === null ? 'Main loop' : keyName(track) + ' · On press';
    el('trackHint').textContent = track === null
      ? 'Add a key track to draw a one-shot response. Choose Test keys to play the whole project.'
      : 'Editing ' + keyName(track) + '. Paint any keys in each frame. Black lets the main loop show through.';
    el('loopLayers').closest<HTMLElement>('.layer-tools')!.hidden = track !== null;
    el('loopDepth').closest<HTMLElement>('.depth-control')!.hidden = !interactive(project);
    el('sampleReaction').disabled = track !== null;
    el('previewLoop').querySelector('span')!.textContent = playing ? 'Pause loop' : track === null ? 'Play loop' : 'Play track';
  }

  overlay.tabIndex = -1;
  el('addKeyTrack').onclick = () => {
    stop();
    picking = !picking;
    syncTools();
    if (picking) {
      overlay.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      overlay.focus({ preventScroll: true });
    }
  };
  el('cancelPick').onclick = () => { picking = false; syncTools(); el('addKeyTrack').focus({ preventScroll: true }); };
  el('removeKeyTrack').onclick = () => edit(() => {
    if (track === null || !project.tracks) return;
    delete project.tracks[track];
    if (!Object.keys(project.tracks).length) delete project.tracks;
    switchTrack(null);
    el('addKeyTrack').focus({ preventScroll: true });
  });

  let testRequest = 0, testStarted = 0;
  function testTick(now: number) {
    if (!active || locked || !reactions.testing || document.hidden) return;
    reactions.show(sampleLoop(project, Math.max(0, now - testStarted) / 1000));
    testRequest = requestAnimationFrame(testTick);
  }

  function setTesting(on: boolean) {
    stop();
    picking = false;
    gradientAnchor = undefined;
    if (on) cancelImport();
    cancelAnimationFrame(testRequest);
    reactions.testKeys(on);
    el('tab-animator').inert = on;
    el('timeline').inert = locked || on;
    if (on) {
      testStarted = performance.now();
      testTick(testStarted);
      overlay.focus({ preventScroll: true });
      overlay.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    } else if (active && !locked) {
      draw(composite());
      el('testReaction').focus({ preventScroll: true });
    }
    syncTools();
  }
  el('testReaction').onclick = () => {
    if (!active || locked || drag !== null) return;
    setTesting(!reactions.testing);
    playbackChanged();
  };

  function renderLayers() {
    const count = layers().length;
    el('layerCount').textContent = count + ' / ' + LAYER_LIMIT;
    el('addLayer').disabled = count >= LAYER_LIMIT;
    el('removeLayer').disabled = paintLayers.size >= count;
    const row = el<HTMLDivElement>('loopLayers');
    if (row.children.length !== count) {
      row.replaceChildren(...layers().map((_, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = i ? 'L' + (i+1) : 'Base';
        b.setAttribute('aria-label', b.textContent + ', paint layer ' + (i + 1));
        b.onclick = event => {
          if (event.ctrlKey || event.metaKey || event.shiftKey || multi) {
            if (paintLayers.has(i) && paintLayers.size > 1) paintLayers.delete(i);
            else paintLayers.add(i);
          } else paintLayers = new Set([i]);
          renderLayers();
        };
        return b;
      }));
    }
    Array.from(row.children).forEach((b,i) => b.setAttribute('aria-pressed', String(paintLayers.has(i))));
  }

  function render() {
    gestures.cancel();
    gradientAnchor = undefined;
    title.value = project.name;
    renderTracks();
    el('gifSource').hidden = !source;
    el('gifName').textContent = source?.name ?? '';
    el('importGif').textContent = source ? 'Replace GIF' : 'Import GIF';
    blend.checked = loop.blend;
    setStageTitle(el('nowPlaying'), project.name.trim() || 'Untitled loop');
    el('undoLoop').disabled = !undo.length;
    el('redoLoop').disabled = !redo.length;
    renderLayers();
    reactions.sync();
    syncTools();
    const scroll = strip.scrollLeft;
    const restoreFocus = strip.contains(document.activeElement);
    let time = 0;
    strip.replaceChildren(...loop.frames.map((_, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.tabIndex = -1;
      const ms = frameMs(loop, i);
      button.dataset.time = (time / 1000).toFixed(2) + 's';
      time += ms;
      const number = String(i + 1).padStart(2, '0');
      button.setAttribute('aria-label', 'Frame ' + number + ' ' + ms + 'ms');
      button.style.flexBasis = Math.round(88 + (ms - 50) * .085) + 'px';
      button.setAttribute('aria-pressed', 'false');
      const mini = document.createElement('canvas');
      thumbnail(keys, mini, composite(i));
      const label = document.createElement('span');
      label.textContent = ms + 'ms';
      button.append(number + ' ', label, mini);
      button.onclick = event => {
        if (!event.detail) selectFrame(i, event.shiftKey, multi || event.ctrlKey || event.metaKey);
      };
      return button;
    }));
    strip.scrollLeft = scroll;
    gestures.syncPan();
    highlight(index, true);
    if (restoreFocus) focusFrame();
    syncSelection();
    if (active && !locked) draw(composite());
  }

  function snapshot() { return { selection: ordered(), project: structuredClone(project), track, index, source }; }

  function beginEdit(keepPlaying = false) {
    cancelImport();
    if (!keepPlaying) stop();
    if (undo.length >= 24) undo.shift();
    undo.push(snapshot());
    redo.length = 0;
  }

  function edit(change: () => void) {
    if (locked) return;
    beginEdit();
    change();
    save();
    render();
  }

  function editReaction(change: () => void) {
    if (locked) return;
    beginEdit(true);
    change();
    save();
    renderTracks();
    reactions.sync();
    el('undoLoop').disabled = false;
    el('redoLoop').disabled = true;
    if (!playing) draw(composite());
  }

  function restore(history: Version[], target: Version[]) {
    const last = history.pop();
    if (!last) return;
    cancelImport();
    stop();
    target.push(snapshot());
    reactions.clear();
    ({ project, track, index, source } = last);
    loop = track === null ? project : project.tracks![track];
    picking = false;
    resetSelection();
    selected = new Set(last.selection);
    save();
    render();
  }

  function sample(seconds: number) {
    const { i, amount } = frameAt(loop, seconds);
    if (i !== index) {
      highlight(i, true);
      selected = new Set([i]);
      anchor = i;
      syncSelection();
    }
    const current = composite(i);
    if (!loop.blend || (track !== null && i === loop.frames.length - 1)) return current;
    const next = composite((i + 1) % loop.frames.length);
    for (let j = 0; j < SIZE; j++) output[j] = Math.round(current[j] + (next[j] - current[j]) * amount);
    return output;
  }

  function stop(pause = false) {
    const wasPaused = paused;
    paused = pause && playing;
    if (!playing) {
      if (wasPaused && active && !locked) playbackChanged();
      return;
    }
    playing = false;
    cancelAnimationFrame(request);
    play.querySelector('span')!.textContent = track === null ? 'Play loop' : 'Play track';
    play.setAttribute('aria-pressed', 'false');
    setSelection([index]);
    syncSelection();
    playbackChanged();
    if (active && !locked) draw(composite());
  }

  function tick(now: number) {
    if (!active || locked || !playing) return;
    if (document.hidden) return;
    const elapsed = Math.max(0, now - started);
    if (track !== null && elapsed >= elapsedMs(loop)) {
      highlight(loop.frames.length - 1);
      return stop();
    }
    draw(sample(elapsed / 1000));
    request = requestAnimationFrame(tick);
  }

  play.onclick = () => {
    if (playing) return stop(true);
    paused = false;
    playing = true;
    if (track !== null && index === loop.frames.length - 1) highlight(0, true);
    setSelection([index]);
    syncSelection();
    started = performance.now() - elapsedMs(loop, index);
    play.querySelector('span')!.textContent = track === null ? 'Pause loop' : 'Pause track';
    play.setAttribute('aria-pressed', 'true');
    playbackChanged();
    request = requestAnimationFrame(tick);
  };
  document.addEventListener('visibilitychange', () => {
    gestures.cancel();
    cancelAnimationFrame(request);
    cancelAnimationFrame(testRequest);
    reactions.clear();
    if (document.hidden || !active || locked) return;
    if (reactions.testing) testTick(performance.now());
    else if (playing) request = requestAnimationFrame(tick);
    else draw(composite());
  });
  el('undoLoop').onclick = () => restore(undo, redo);
  el('redoLoop').onclick = () => restore(redo, undo);
  el('selectFrames').onclick = () => {
    stop();
    multi = !multi;
    if (!multi) setSelection([index]);
    syncSelection();
  };
  el('addFrame').onclick = () => edit(() => {
    const at = index + 1;
    loop.durations?.splice(at, 0, frameMs(loop, index));
    layers().forEach(layer => layer.splice(at, 0, new Uint8Array(SIZE)));
    setSelection([at]);
  });
  function focusFrame() {
    (strip.children[index] as HTMLElement)?.focus({ preventScroll: true });
  }

  function changeFrames(action: FrameAction, indices: ReadonlySet<number> = selected) {
    const plan = planFrames(loop.frames.length, indices, action);
    if (!plan) return;
    edit(() => {
      applyFrameOrder(loop, plan);
      setSelection(plan.selection);
    });
    focusFrame();
  }

  const gestures = bindFrameGestures(strip, el('panFrames'), {
    enabled: () => active && !locked && !reactions.testing && drag === null,
    pause: () => stop(),
    selected: () => selected,
    select: (i, shift, toggle) => {
      selectFrame(i, shift, multi || toggle);
      focusFrame();
    },
    seek: i => selectFrame(i, false, false, false),
    drop: (indices, boundary) => changeFrames({ type: 'drop', boundary }, indices),
  });
  window.addEventListener('blur', gestures.cancel);
  el('copyFrame').onclick = () => changeFrames({ type: 'duplicate', limit: frameLimit() });
  el('removeFrame').onclick = () => changeFrames({ type: 'delete' });
  el('moveEarlier').onclick = () => changeFrames({ type: 'step', direction: -1 });
  el('moveLater').onclick = () => changeFrames({ type: 'step', direction: 1 });
  el('addLayer').onclick = () => {
    edit(() => {
      loop.overlays.push(loop.frames.map(() => new Uint8Array(SIZE)));
      paintLayers = new Set([loop.overlays.length]);
    });
    el('loopLayers').querySelector<HTMLButtonElement>('button:last-child')?.focus();
  };
  el('removeLayer').onclick = () => edit(() => {
    const remaining = layers().filter((_, i) => !paintLayers.has(i));
    [loop.frames, ...loop.overlays] = remaining;
    paintLayers = new Set([0]);
  });
  title.oninput = () => {
    cancelImport();
    project.name = title.value;
    setStageTitle(el('nowPlaying'), project.name.trim() || 'Untitled loop');
    save();
  };
  function setTiming(ms: number, all = false) {
    if (!Number.isInteger(ms) || ms < 50 || ms > 1000 || ms % 10) {
      syncSelection();
      el('timingNotice').textContent = 'Use 50–1000 ms in steps of 10. Previous duration restored.';
      return;
    }
    const values = loop.frames.map((_, i) => all || selected.has(i) ? ms : frameMs(loop, i));
    if (values.every((v, i) => v === frameMs(loop, i))) return;
    edit(() => {
      loop.ms = ms;
      loop.durations = values.every(n => n === ms) ? undefined : values;
    });
  }
  duration.onfocus = () => { stop(); duration.select(); };
  duration.onkeydown = e => {
    if (e.key === 'Escape') syncSelection();
    if (e.key === 'Enter' || e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      duration.blur();
    }
  };
  duration.onchange = () => setTiming(duration.valueAsNumber);
  el('shortenFrame').onclick = () => setTiming(frameMs(loop, index) - 10);
  el('lengthenFrame').onclick = () => setTiming(frameMs(loop, index) + 10);
  el('applyDuration').onclick = () => setTiming(frameMs(loop, index), true);
  blend.onchange = () => edit(() => { loop.blend = blend.checked; });

  const endColour = el<HTMLInputElement>('gradientEnd');
  function syncTools() {
    const count = keySelection.size;
    for (const name of ['brush', 'select', 'gradient', 'erase']) {
      el(name + 'Keys').setAttribute('aria-pressed', String(tool === name));
    }
    for (const [i, k] of keys.entries()) {
      keyButtons[i].setAttribute('aria-pressed', String(!reactions.testing && !picking && keySelection.has(k.slot)));
      keyButtons[i].classList.toggle('trigger-key', !reactions.testing && (picking ? !!project.tracks?.[k.slot] : k.slot === track));
      keyButtons[i].classList.toggle('gradient-anchor', gradientAnchor === k && !picking);
      keyButtons[i].setAttribute('aria-label', (reactions.testing ? 'Test' : picking ? 'Choose trigger' : tool) + ' ' + (k.label || 'Space') + ', row ' + (k.r + 1));
    }
    el('gradientOptions').hidden = tool !== 'gradient';
    el('gradientRamp').style.background = 'linear-gradient(90deg,' + brush + ',' + endColour.value + ')';
    el('fillKeys').textContent = tool === 'gradient' ? 'Apply gradient' : count ? 'Fill selection' : 'Fill frame';
    el('cancelPick').hidden = !picking;
    el('addKeyTrack').setAttribute('aria-pressed', String(picking));
    el('deselectKeys').hidden = !count || picking || reactions.testing;
    overlay.dataset.tool = reactions.testing ? 'test' : picking ? 'pick' : tool;
    el('paintHint').textContent = reactions.testing
      ? (interactive(project) ? 'Type or tap a key to test the whole project. Esc returns to editing.' : 'Try the main loop. Add a key track or a typing preset for reactive lighting.')
      : picking ? 'Press or click a trigger key. Esc cancels.'
      : gradientAnchor ? 'Start at ' + keyName(gradientAnchor.slot) + '. Choose the end key or press Esc to cancel.'
      : (count ? count + ' selected · ' : '') + ({
      gradient: 'Drag across keys or tap two endpoints. Apply gradient fills left to right.',
      select: 'Click or drag to select keys. Switch to Brush or Gradient to paint.',
      brush: 'Drag to paint or use arrow keys and Space.',
      erase: 'Drag to erase. Lower layers show through.',
    })[tool];
    overlay.style.setProperty('--brush', tool === 'erase' ? '#ffffff' : brush);
    reactions.syncTriggers();
  }
  function setBrush(value: string) {
    brush = colour.value = value;
    if (tool === 'erase') tool = 'brush';
    el('brushCode').textContent = brush.toUpperCase();
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-brush]')) {
      button.setAttribute('aria-pressed', String(button.dataset.brush === brush));
    }
    syncTools();
  }
  for (const name of ['brush', 'select', 'gradient', 'erase'] as const) {
    el(name + 'Keys').onclick = () => {
      picking = false;
      gradientAnchor = undefined;
      tool = name;
      syncTools();
    };
  }
  el('deselectKeys').onclick = () => { keySelection.clear(); syncTools(); };
  colour.oninput = () => setBrush(colour.value);
  endColour.oninput = syncTools;
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-brush]')) {
    button.onclick = () => setBrush(button.dataset.brush!);
  }
  function rgb(value: string) {
    return [1, 3, 5].map(i => parseInt(value.slice(i, i + 2), 16));
  }
  function paint(key: Key, ink = tool === 'erase' ? [0,0,0] : rgb(brush)) {
    if (keySelection.size && !keySelection.has(key.slot)) return;
    const rows = layers();
    for (const layer of paintLayers) for (const i of selected) rows[layer][i].set(ink, key.slot * 3);
  }
  function gradient(from?: Key, to?: Key) {
    const area = keys.filter(k => !keySelection.size || keySelection.has(k.slot));
    const start = rgb(brush), end = rgb(endColour.value);
    const x = from && from !== to ? from.cx : Math.min(...area.map(k => k.cx));
    const y = from?.cy ?? 0;
    const dx = ((to && to !== from ? to.cx : Math.max(...area.map(k => k.cx))) - x) * 16;
    const dy = ((to?.cy ?? y) - y) * 5;
    for (const k of area) {
      const f = ((k.cx - x) * 16 * dx + (k.cy - y) * 5 * dy) / (dx*dx + dy*dy || 1);
      const t = Math.min(1, Math.max(0, f));
      paint(k, start.map((v, i) => Math.round(v + (end[i] - v) * t)));
    }
  }
  el('fillKeys').onclick = () => edit(() => {
    if (tool === 'gradient') gradient();
    else keys.forEach(k => paint(k, rgb(brush)));
  });
  el('clearKeys').onclick = () => edit(() => keys.forEach(k => paint(k, [0,0,0])));

  function selectKey(k: Key, add: boolean) {
    if (add) keySelection.add(k.slot);
    else keySelection.delete(k.slot);
    syncTools();
  }

  function gradientPoint(k: Key) {
    const start = gradientAnchor;
    if (start && start !== k) edit(() => gradient(start, k));
    else {
      gradientAnchor = start ? undefined : k;
      syncTools();
    }
  }

  for (const [i, k] of keys.entries()) {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', 'Paint ' + (k.label || 'Space') + ', row ' + (k.r + 1));
    button.tabIndex = i === 0 ? 0 : -1;
    button.dataset.key = String(i);
    Object.assign(button.style, {
      left: (1.8 + k.x0 * 96.4) + '%', top: (5.5 + k.y0 * 89) + '%',
      width: (k.x1 - k.x0) * 96.4 + '%', height: (k.y1 - k.y0) * 89 + '%',
    });
    button.onclick = event => {
      if (reactions.testing) {
        reactions.trigger(k);
        if (event.detail) overlay.focus({ preventScroll: true });
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
          button.animate([{ backgroundColor: '#ffffff55' }, { backgroundColor: 'transparent' }], { duration: 150 });
      } else if (picking) chooseTrigger(k);
      else if (!event.detail) {
        if (tool === 'select') selectKey(k, !keySelection.has(k.slot));
        else if (tool === 'gradient') gradientPoint(k);
        else edit(() => paint(k));
      }
    };
    button.onkeydown = event => {
      if (!event.key.startsWith('Arrow') || event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      const vertical = event.key === 'ArrowDown' || event.key === 'ArrowUp';
      const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
      const target = vertical ? keys.filter(key => key.r === k.r + step)
        .sort((a,b) => Math.abs(a.cx - k.cx) - Math.abs(b.cx - k.cx))[0] : keys[i + step];
      if (!target) return;
      button.tabIndex = -1;
      const next = keyButtons[keys.indexOf(target)];
      next.tabIndex = 0;
      next.focus();
    };
    keyButtons.push(button);
    overlay.append(button);
  }

  let drag: number | null = null;
  let gradientStarted = false;
  let lastKey = -1, firstKey = -1, adding = false;
  function strokeKey(key: Key) {
    if (tool === 'select') selectKey(key, adding);
    else paint(key);
  }
  function stroke(event: PointerEvent) {
    if (event.pointerId !== drag) return;
    const hit = document.elementFromPoint(event.clientX, event.clientY) as HTMLElement | null;
    const i = Number(hit?.dataset.key);
    if (!keys[i] || !overlay.contains(hit)) { lastKey = -1; return; }
    if (i === lastKey) return;
    if (firstKey < 0) {
      firstKey = i;
      adding = !keySelection.has(keys[i].slot);
    }
    if (tool === 'gradient') {
      if (lastKey < 0 && firstKey === i) return;
      if (!gradientStarted) { beginEdit(); gradientStarted = true; }
      gradient(keys[firstKey], keys[i]);
      lastKey = i;
      draw(composite());
      return;
    }
    // Fill intermediate keys when the pointer crosses a row in a single event.
    if (lastKey >= 0 && keys[i].r === keys[lastKey].r) {
      for (let n = Math.min(i, lastKey) + 1; n < Math.max(i, lastKey); n++) strokeKey(keys[n]);
    }
    lastKey = i;
    strokeKey(keys[i]);
    draw(composite());
  }
  overlay.onpointerdown = event => {
    if (locked || picking || reactions.testing || drag !== null || event.button !== 0 || event.target === overlay) return;
    event.preventDefault();
    overlay.focus({ preventScroll: true });
    gradientStarted = false;
    if (tool === 'gradient') stop();
    else if (tool !== 'select') beginEdit();
    drag = event.pointerId;
    overlay.setPointerCapture(drag);
    stroke(event);
  };
  overlay.onpointermove = stroke;
  overlay.onpointerup = stroke;
  overlay.onlostpointercapture = () => {
    if (drag === null) return;
    drag = null;
    const start = keys[firstKey];
    firstKey = lastKey = -1;
    if (tool === 'select') return;
    if (tool === 'gradient' && !gradientStarted) {
      if (start) gradientPoint(start);
      return;
    }
    save();
    render();
  };

  function loadLoop(incoming: Loop, imported?: ImportSource, position = 0) {
    edit(() => {
      reactions.stop();
      if (active) transition();
      project = loop = incoming;
      picking = false;
      track = null;
      tool = 'select';
      source = imported;
      index = position;
      resetSelection();
    });
  }
  el('newLoop').onclick = () => loadLoop({ name: 'Untitled loop', frames: [new Uint8Array(SIZE)], overlays: [], ms: 150, blend: true });
  const template = el<HTMLSelectElement>('loopTemplate');
  template.onchange = () => {
    loadLoop(makeLoop(keys, template.value));
    template.value = '';
  };
  el('makeText').onclick = () => {
    const message = el<HTMLInputElement>('loopText').value.trim();
    const valid = /^[a-zA-Z0-9 !?-]{1,18}$/.test(message);
    el('textNotice').textContent = valid ? 'Created in ' + brush.toUpperCase() : 'Enter 1-18 characters using A-Z, numbers, spaces, !, ? or -.';
    if (valid) loadLoop(makeLoop(keys, 'Message', brush, message));
  };

  let clipboard: { layers: Uint8Array[][]; durations: number[] } | undefined;
  function pasteFrames() {
    const clip = clipboard;
    if (!clip) return;
    if (track !== null && clip.layers.length > 1) {
      el('sequenceStats').textContent = 'Key tracks use one layer';
      return;
    }
    if (clip.durations.length + loop.frames.length > frameLimit()) {
      el('sequenceStats').textContent = 'Not enough frames available';
      return;
    }
    edit(() => {
      const at = Math.max(...selected) + 1;
      while (track === null && layers().length < clip.layers.length) loop.overlays.push(loop.frames.map(() => new Uint8Array(SIZE)));
      const times = loop.frames.map((_, i) => frameMs(loop, i));
      times.splice(at, 0, ...clip.durations);
      loop.durations = times.every(t => t === loop.ms) ? undefined : times;
      layers().forEach((layer, n) => layer.splice(at, 0, ...clip.durations.map((_, i) =>
        clip.layers[n]?.[i].slice() ?? new Uint8Array(SIZE))));
      setSelection(clip.durations.map((_, i) => at + i));
    });
    (strip.children[index] as HTMLElement).focus({ preventScroll: true });
  }
  document.addEventListener('keydown', e => {
    if (!active || locked || e.isComposing || e.defaultPrevented || drag !== null || e.altKey ||
        document.querySelector('.modal-backdrop:not(.hidden), .tour-root:not(.hidden), .rail-backdrop:not(.hidden)') ||
        (e.target as HTMLElement)?.closest('input:not([type=range]), textarea, select, [contenteditable=true]')) return;
    const key = e.key.toLowerCase();
    if (reactions.testing) return;
    if (gestures.active) {
      if (key === 'escape') { e.preventDefault(); gestures.cancel(); }
      return;
    }
    if (picking && key === 'escape') { el('cancelPick').click(); return; }
    if (picking) return;
    if (gradientAnchor && key === 'escape') { gradientAnchor = undefined; syncTools(); return; }
    if (!e.ctrlKey && !e.metaKey && !e.shiftKey && (key === 'delete' || key === 'backspace') &&
        el('loopLayers').contains(e.target as Node)) {
      e.preventDefault();
      if (!e.repeat && track === null && !el('removeLayer').disabled) {
        el('removeLayer').click();
        el('loopLayers').querySelector('button')?.focus({ preventScroll: true });
      }
      return;
    }
    if (e.ctrlKey || e.metaKey) {
      if (key === 'd' && !e.shiftKey && !(e.target as HTMLElement).closest('a,[role=combobox]')) {
        e.preventDefault();
        if (!e.repeat) {
          const copy = el('copyFrame');
          if (copy.disabled) el('timingNotice').textContent = 'Not enough frames available to duplicate this selection.';
          else copy.click();
        }
      } else if (strip.contains(e.target as Node) && !e.shiftKey && !e.repeat && !window.getSelection()?.toString() &&
          (key === 'c' || (key === 'v' && clipboard))) {
        e.preventDefault();
        stop();
        if (key === 'v') pasteFrames();
        else {
          const indices = ordered();
          clipboard = { layers: layers().map(row => indices.map(i => row[i].slice())),
            durations: indices.map(i => frameMs(loop, i)) };
          el('sequenceStats').textContent = indices.length + ' copied';
        }
      } else if (key === 'z' || (key === 'y' && !e.shiftKey)) {
        e.preventDefault();
        el(key === 'y' || e.shiftKey ? 'redoLoop' : 'undoLoop').click();
      } else if (key === 'a' && strip.contains(e.target as Node)) {
        e.preventDefault();
        stop();
        selected = new Set(loop.frames.map((_,i) => i));
        syncSelection();
      }
    } else if (key === 'escape' && keySelection.size && !reactions.testing) {
      el('deselectKeys').click();
    } else if (strip.contains(e.target as Node)) {
      if (key === 'arrowright' || key === 'arrowleft') {
        e.preventDefault();
        const n = Math.min(loop.frames.length-1, Math.max(0, index + (key === 'arrowright' ? 1 : -1)));
        selectFrame(n, e.shiftKey, false);
        (strip.children[n] as HTMLElement).focus({ preventScroll: true });
      } else if ((key === 'delete' || key === 'backspace') && !e.repeat) {
        e.preventDefault();
        el('removeFrame').click();
        (strip.children[index] as HTMLElement).focus({ preventScroll: true });
      }
    }
  });
  el('exportLoop').onclick = () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([encode(project)], { type: 'application/json' }));
    link.download = (project.name.trim().replace(/[^a-z0-9_-]+/gi, '-') || 'animation') + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  el('importGif').onclick = () => gifFile.click();
  el('cancelGif').onclick = cancelImport;
  el('removeGif').onclick = () => {
    if (!source) return;
    loadLoop(decode(source.previous, keys), undefined, source.index);
    notice.textContent = 'Previous draft restored. Undo brings the GIF back.';
  };
  gifFile.onchange = async () => {
    const selected = gifFile.files?.[0];
    gifFile.value = '';
    if (!selected || locked || !active) return;
    cancelImport();
    const task = importing = new AbortController();
    el('importGif').disabled = true;
    el('cancelGif').hidden = false;
    notice.textContent = 'Mapping GIF to keys…';
    try {
      const incoming = await importGif(selected, keys, task.signal);
      if (task.signal.aborted || !active || locked) return;
      loadLoop(incoming, { name: selected.name.slice(0, 255), previous: source?.previous ?? encode(project), index: source?.index ?? (track === null ? index : 0) });
      const count = incoming.frames.length;
      notice.textContent = 'Imported ' + count + (count === 1 ? ' frame' : ' frames') + ' · ' + (elapsedMs(incoming) / 1000).toFixed(2) + ' s. Remove GIF restores your draft.';
    } catch (err) {
      if (!task.signal.aborted) notice.textContent = err instanceof Error && !(err instanceof DOMException)
        ? err.message : 'Cannot read this GIF. Try another file.';
    } finally {
      if (importing === task) {
        importing = undefined;
        el('importGif').disabled = false;
        el('cancelGif').hidden = true;
      }
    }
  };
  el('openLoop').onclick = () => file.click();
  file.onchange = async () => {
    const selected = file.files?.[0];
    file.value = '';
    if (!selected) return;
    try {
      if (selected.size > FILE_LIMIT) throw new Error('File too large');
      const incoming = decode(await selected.text(), keys);
      loadLoop(incoming);
    } catch {
      el('draftState').textContent = 'Invalid loop file';
    }
  };
  setBrush(brush);
  return {
    sample: (seconds: number) => track === null ? sample(seconds) : sampleLoop(project, seconds),
    stop,
    keydown(event: KeyboardEvent, slot: number | undefined) {
      if (!active || locked || document.hidden) return;
      if (picking && event.target === overlay && !event.repeat && !event.defaultPrevented &&
          !event.metaKey && !event.ctrlKey && !event.altKey) {
        const key = keys.find(k => k.slot === slot);
        if (key) { event.preventDefault(); chooseTrigger(key); }
        return;
      }
      reactions.keydown(event, slot);
    },
    redraw() { if (active && !locked) draw(playing && loop.blend ? output : composite()); },
    get paused() { return paused; },
    get playing() { return active && (playing || reactions.testing); },
    get testing() { return reactions.testing; },
    get sequence() { return project; },
    serialize: () => encode(project),
    open: (text: string) => loadLoop(decode(text, keys)),
    get name() { return project.name.trim() || 'Untitled loop'; },
    get frame() { return playing && loop.blend ? output : composite(); },
    sync(visible: boolean, streaming: boolean, ready: boolean, busy: boolean) {
      const entering = visible && (!active || (locked && !streaming));
      active = visible;
      locked = streaming;
      if (!active || locked) {
        gestures.cancel();
        if (importing) cancelImport();
        if (reactions.testing) setTesting(false);
        picking = false;
        cancelAnimationFrame(request);
        if (locked) stop();
        reactions.stop();
      }
      overlay.classList.toggle('hidden', !visible || locked);
      el('editorBar').hidden = !active || locked;
      el('timeline').inert = locked || reactions.testing;
      for (const control of document.querySelectorAll<HTMLElement>('#tab-animator > :not(.animation-files), .animation-files .tool-row, #gifSource')) {
        control.inert = locked || reactions.testing;
      }
      el('sendLoop').disabled = busy || !ready || reactions.testing;
      el('sendLoop').textContent = locked ? 'Stop keyboard' : 'Play on keyboard';
      el('loopHint').textContent = locked ? 'Stop playback to edit.' : ready ?
        'Play here while this tab is open, or run in background to keep it going.' : 'Connect a supported keyboard for live playback.';
      if (entering) {
        render();
        if (playing && !document.hidden) request = requestAnimationFrame(tick);
      }
    },
  };
}
