import { decode, elapsedMs, flatten, thumbnail, type Key } from './loops';

export const MAX_PRESETS = 40;
const STORE = 'madctrl-saved-v1';

export type Snapshot = {
  id: string;
  name: string;
  tab: 'styles' | 'presets' | 'animator';
  animation?: string;
  palette: string[];
  paletteCount: number;
  createdAt: number;
  selectedStyleId: string;
  styleSpeed: number;
  animDirection: string;
  typingDuration: number;
  typingIntensity: number;
  targetFps?: number;
  sharpness: number;
  smoothing: number;
  effect?: number;
  presetColor?: string;
  presetSpeed?: number;
  brightnessPercent: number;
};

export function storeLibrary(items: Snapshot[]) {
  try {
    localStorage.setItem(STORE, JSON.stringify(items));
    return true;
  } catch {
    return false;
  }
}

export function readLibrary(): unknown[] | undefined {
  try {
    const raw = localStorage.getItem(STORE);
    if (raw) {
      const saved: unknown = JSON.parse(raw);
      if (Array.isArray(saved)) return saved;
    }
  } catch { /* Fall back to the earlier combined preferences. */ }
}

function button(label: string, run: () => void) {
  const el = document.createElement('button');
  el.type = 'button';
  el.textContent = label;
  el.onclick = run;
  return el;
}

export function createSavedLibrary(keys: Key[], getItems: () => Snapshot[], label: (p: Snapshot) => string,
  apply: (id: string) => void, update: (items: Snapshot[]) => void, editable: () => boolean) {
  const list = document.getElementById('savedPresetList')!;
  const search = document.getElementById('savedSearch') as HTMLInputElement;
  const type = document.getElementById('savedType') as HTMLSelectElement;
  const hint = document.getElementById('savedHint')!;
  const titles = { styles: 'Style', presets: 'Firmware', animator: 'Animator' };

  function render(reset = false) {
    if (reset) {
      search.value = '';
      type.value = 'all';
      type.dispatchEvent(new Event('choicesync'));
    }
    const items = getItems();
    const query = search.value.trim().toLowerCase();
    const visible = items.filter(p => (type.value === 'all' || p.tab === type.value) &&
      [p.name, label(p), titles[p.tab]].some(t => t.toLowerCase().includes(query)));
    document.getElementById('savedCount')!.textContent = String(items.length);
    document.getElementById('savedMeta')!.textContent = items.length + ' / ' + MAX_PRESETS;
    hint.textContent = visible.length === items.length ? 'Stored in this browser.' : visible.length + ' of ' + items.length + ' presets';
    list.replaceChildren();
    if (!visible.length) {
      const empty = document.createElement('div');
      empty.className = 'library-empty';
      empty.setAttribute('role', 'listitem');
      const heading = document.createElement('h3');
      heading.textContent = items.length ? 'No matching presets' : 'Keep your favourite looks';
      const copy = document.createElement('p');
      copy.textContent = items.length ? 'Try a different name or type.' : 'Select Save preset in Style library or Animator to build your collection.';
      empty.append(heading, copy);
      if (items.length) empty.append(button('Clear filters', () => render(true)));
      list.append(empty);
    }
    for (const p of visible) {
      const row = document.createElement('div');
      row.className = 'library-row';
      row.dataset.presetId = p.id;
      row.setAttribute('role', 'listitem');
      const title = document.createElement('h3');
      title.textContent = p.name;
      const meta = document.createElement('p');
      const preview = document.createElement('div');
      preview.className = 'library-sample';
      preview.setAttribute('aria-hidden', 'true');
      if (p.tab === 'animator' && p.animation) {
        const loop = decode(p.animation, keys);
        const canvas = document.createElement('canvas');
        let frame = flatten(loop, 0);
        for (let i = 1; i < loop.frames.length && !frame.some(Boolean); i++) frame = flatten(loop, i);
        if (!frame.some(Boolean) && loop.tracks) {
          for (const track of Object.values(loop.tracks)) {
            const sample = track.frames.find(candidate => candidate.some(Boolean));
            if (sample) { frame = sample; break; }
          }
        }
        thumbnail(keys, canvas, frame);
        preview.append(canvas);
        const tracks = Object.keys(loop.tracks ?? {}).length;
        meta.textContent = (tracks ? tracks + (tracks === 1 ? ' key track' : ' key tracks') : loop.reaction ? 'Reactive loop' : 'Animator') + ' · ' + loop.frames.length + (loop.frames.length === 1 ? ' frame · ' : ' frames · ') + (elapsedMs(loop) / 1000).toFixed(2) + ' s';
      } else {
        const colours = p.tab === 'presets' ? [p.presetColor ?? '#ffffff'] : p.palette.slice(0,p.paletteCount);
        if (colours.length > 1) {
          preview.classList.add('spectrum-sample');
          preview.style.setProperty('--spectrum', 'linear-gradient(90deg,' + [...colours, colours[0]].join(',') + ')');
        }
        for (const col of colours) {
          const chip = document.createElement('i');
          chip.style.backgroundColor = col;
          preview.append(chip);
        }
        meta.textContent = label(p) + ' · ' + Math.round(p.brightnessPercent) + '%';
      }
      const info = document.createElement('div');
      info.append(title, meta);
      const tools = document.createElement('div');
      tools.className = 'library-tools';
      const open = p.tab === 'presets' ? document.createElement('a') :
        button(p.tab === 'animator' ? 'Edit loop' : 'Apply', () => apply(p.id));
      if (open instanceof HTMLAnchorElement) {
        meta.textContent += ' · ' + p.presetColor + ' · speed ' + p.presetSpeed;
        open.textContent = 'Official driver ↗';
        open.href = 'https://hub.fgg.com.cn/';
        open.target = '_blank';
        open.rel = 'noopener noreferrer';
        open.title = 'Disconnect here first, then recreate this effect in the FGG driver.';
      } else {
        open.className = 'saved-apply';
        if (p.tab === 'animator') open.dataset.animation = 'true';
        open.setAttribute('aria-label', open.textContent + ' ' + p.name);
        open.disabled = !editable() && p.tab !== 'animator';
      }
      const cancel = button('Cancel', () => { info.replaceChildren(title, meta); actions(); open.focus(); });
      const rename = button('Rename', () => {
        const input = document.createElement('input');
        input.value = p.name;
        input.maxLength = 48;
        input.setAttribute('aria-label', 'Preset name');
        const save = button('Save name', () => {
          const name = input.value.trim();
          if (!name) { input.focus(); return; }
          update(items.map(item => item === p ? { ...p, name } : item));
        });
        input.onkeydown = e => {
          if (e.key === 'Enter') save.click();
          if (e.key === 'Escape') cancel.click();
        };
        info.replaceChildren(input, meta);
        tools.replaceChildren(save, cancel);
        input.select();
      });
      const remove = button('Delete', () => {
        const confirm = button('Confirm delete', () => update(items.filter(item => item !== p)));
        tools.replaceChildren(confirm, cancel);
        cancel.focus();
      });
      function actions() { tools.replaceChildren(open, rename, remove); }
      actions();
      row.append(preview, info, tools);
      list.append(row);
    }
  }
  search.oninput = type.onchange = () => render();
  return render;
}
