import { interactive, type Pulse } from './keyTracks';
import type { Key, Loop, Reaction } from './loops';

export type RenderReaction = (frame: Uint8Array, seconds: number, pulses: Pulse[], project: Loop) => Uint8Array;

const defaults: Reaction = { kernel: 'ripple', colour: '#ff6332', duration: 750, intensity: 100, base: 35 };
const get = <T extends HTMLElement = HTMLButtonElement>(id: string) => document.getElementById(id) as T;

export function createReactionEditor(
  keys: Key[], loop: () => Loop, edit: (change: () => void) => void,
  draw: (frame: Uint8Array) => void, render: RenderReaction, fill: (el: HTMLInputElement) => void,
  selection: Set<number>,
) {
  const toggle = get('enableReaction'), test = get('testReaction');
  const colour = get<HTMLInputElement>('reactionColour');
  const kernel = get<HTMLSelectElement>('reactionKernel');
  const controls = ['duration', 'intensity', 'base'] as const;
  const pulses: Pulse[] = [];
  let testing = false, request = 0;
  let current: Uint8Array | undefined;
  let last = defaults;

  function paint() {
    if (!current || document.hidden) return;
    draw(interactive(loop()) ? render(current, performance.now() / 1000, pulses, loop()) : current);
    if (!testing && pulses.length && !request) request = requestAnimationFrame(() => { request = 0; paint(); });
  }

  function trigger(key: Key) {
    if (!key || !interactive(loop())) return;
    const { reaction, tracks } = loop();
    if (!tracks?.[key.slot] && (!reaction || (reaction.triggers && !reaction.triggers.includes(key.slot)))) return;
    pulses.push({ slot: key.slot, r: key.r, c: key.slot % 15, start: performance.now() / 1000 });
    if (pulses.length > keys.length) pulses.shift();
    paint();
  }

  function clear() {
    cancelAnimationFrame(request);
    request = 0;
    pulses.length = 0;
    current = undefined;
  }

  function testKeys(on: boolean) {
    clear();
    testing = on;
    test.setAttribute('aria-pressed', String(on));
    test.querySelector('span')!.textContent = on ? 'Exit test' : 'Test keys';
    get('paintKeys').classList.toggle('testing', on);
    get('testSignal').hidden = !on;
    get('editorBar').classList.toggle('testing', on);
  }

  function stop() { testKeys(false); }

  function readout(key: typeof controls[number], el: HTMLInputElement) {
    get('reaction-' + key + '-value').textContent = el.value + (key === 'duration' ? ' ms' : '%');
  }

  function syncTriggers() {
    const triggers = loop().reaction?.triggers;
    get('useTriggers').disabled = !selection.size;
    get('useTriggers').setAttribute('aria-pressed', String(!!triggers && triggers.length === selection.size && triggers.every(slot => selection.has(slot))));
    get('useTriggers').textContent = selection.size ? 'Use ' + selection.size + ' selected' : 'Use selection';
    get('allTriggers').setAttribute('aria-pressed', String(!triggers));
    get('triggerHint').textContent = triggers
      ? 'Triggers · ' + keys.filter(k => triggers.includes(k.slot)).map(k => k.label || 'Space').join(', ')
      : 'Use Select above the keyboard to limit the preset to specific keys.';
  }

  function sync() {
    const reaction = loop().reaction;
    toggle.setAttribute('aria-checked', String(!!reaction));
    get('reactionControls').hidden = !reaction;
    syncTriggers();
    get('reactionHint').textContent = reaction
      ? 'Applies to keys without a custom track. Set loop brightness to zero to isolate key presses.'
      : 'Optional effect for keys without a custom track.';
    if (!reaction) { clear(); return; }
    last = reaction;
    kernel.value = reaction.kernel;
    kernel.dispatchEvent(new Event('choicesync'));
    colour.value = reaction.colour;
    for (const key of controls) {
      const el = get<HTMLInputElement>('reaction-' + key);
      el.value = String(reaction[key]);
      readout(key, el);
      fill(el);
    }

  }

  function change(reaction?: Reaction) {
    pulses.length = 0;
    edit(() => { loop().reaction = reaction; });
    if (reaction && !matchMedia('(prefers-reduced-motion: reduce)').matches) trigger(sampleKey());
  }
  function sampleKey() { return keys.find(k => k.slot === loop().reaction?.triggers?.[0]) ?? keys[36]; }
  get('useTriggers').onclick = () => { if (selection.size) change({ ...last, triggers: [...selection] }); };
  get('allTriggers').onclick = () => {
    const next = { ...last };
    delete next.triggers;
    change(next);
  };

  for (const key of controls) {
    const el = get<HTMLInputElement>('reaction-' + key);
    el.oninput = () => readout(key, el);
    el.onchange = () => change({ ...last, [key]: el.valueAsNumber });
  }
  toggle.onclick = () => change(loop().reaction ? undefined : { ...last });
  colour.onchange = () => change({ ...last, colour: colour.value });
  kernel.onchange = () => change({ ...last, kernel: kernel.value as Reaction['kernel'] });
  function revealKeyboard() {
    const surface = get('paintKeys');
    const rect = surface.getBoundingClientRect();
    if (rect.top < 60 || rect.bottom > innerHeight) surface.scrollIntoView({ block: 'center', behavior: 'instant' });
  }
  get('sampleReaction').onclick = () => { revealKeyboard(); trigger(sampleKey()); };
  return {
    stop, testKeys, clear, sync, syncTriggers, trigger, get testing() { return testing; },
    show(frame: Uint8Array) { current = frame; paint(); },
    keydown(event: KeyboardEvent, slot: number | undefined) {
      if (!testing || event.defaultPrevented || event.isComposing ||
          (event.target as HTMLElement)?.closest?.('input,textarea,select,[contenteditable],[role=combobox]')) return;
      if (event.key === 'Escape') {
        test.click();
        return;
      }
      if (event.target instanceof Element && event.target.closest('button,a') && (event.key === ' ' || event.key === 'Enter')) return;
      const key = keys.find(k => k.slot === slot);
      if (!key) return;
      if (!event.ctrlKey && !event.metaKey && !event.altKey && ['Space', 'Enter', 'PageUp', 'PageDown'].includes(event.code)) event.preventDefault();
      if (!event.repeat) trigger(key);
    },
  };
}
