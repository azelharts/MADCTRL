import gsap from 'gsap';

const motionEnabled = () => !document.hidden && !matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A single moving cut keeps both titles legible and the live region free of temporary text. */
export function setStageTitle(title: HTMLElement, label: string) {
  const previous = title.textContent;
  if (previous === label) return;
  const outgoing = title.parentElement!.querySelector<HTMLElement>('.outgoing-title')!;
  const cursor = title.parentElement!.querySelector<HTMLElement>('.title-cursor')!;
  for (const el of [title, outgoing, cursor]) el.getAnimations().forEach(animation => animation.cancel());
  outgoing.classList.toggle('long-title', title.classList.contains('long-title'));
  outgoing.textContent = '';
  title.textContent = title.title = label;
  title.classList.toggle('long-title', label.length > 22);
  if (!previous || !motionEnabled() || document.activeElement?.id === 'animationName' || !title.clientWidth) return;

  outgoing.textContent = previous;
  const measure = document.createRange();
  const width = (el: HTMLElement) => {
    measure.selectNodeContents(el);
    return measure.getBoundingClientRect().width;
  };
  const end = Math.min(title.clientWidth, Math.max(width(outgoing), width(title)) + 5);
  const options = { duration: 410, easing: 'cubic-bezier(.52,0,.16,1)' };
  title.animate([
    { clipPath: 'inset(0 100% 0 0)' },
    { clipPath: `inset(0 calc(100% - ${end}px) 0 0)` },
  ], options);
  const exit = outgoing.animate([
    { clipPath: 'inset(0 0 0 0)' }, { clipPath: `inset(0 0 0 ${end}px)` },
  ], options);
  exit.onfinish = () => { outgoing.textContent = ''; };
  cursor.animate({ transform: ['translateX(0)', `translateX(${end}px)`] }, options);
  cursor.animate([{ opacity: 0 }, { opacity: 1, offset: .12 }, { opacity: 1, offset: .75 }, { opacity: 0 }], 410);
}

/** Animate only the painted position. Reads and keyboard input always use the actual target value. */
type Slider = { position: number; target: number };
const sliders = new WeakMap<HTMLInputElement, Slider>();

export function updateRangeFill(input: HTMLInputElement, direct = false) {
  if (!input || input.type !== 'range') return;
  const min = Number(input.min || 0), span = Number(input.max || 100) - min;
  const target = span > 0 ? (input.valueAsNumber - min) / span : 0;
  const slider = sliders.get(input) ?? { position: target, target: -1 };
  if (slider.target === target && !direct) return;
  sliders.set(input, slider);
  gsap.killTweensOf(slider);
  slider.target = target;
  const finish = () => {
    slider.position = target;
    input.style.setProperty('--fill', (target * 100).toFixed(2) + '%');
    input.style.removeProperty('--thumb-offset');
  };
  if (direct || slider.position === target || !motionEnabled() ||
      !input.closest('.adjustments, .timing-tools') || !input.clientWidth) return finish();
  const travel = input.clientWidth - 10;
  const paint = () => {
    input.style.setProperty('--fill', (slider.position * 100).toFixed(2) + '%');
    input.style.setProperty('--thumb-offset', (slider.position - target) * travel + 'px');
  };
  // The native thumb already moved when the value changed. Offset it before the next paint.
  paint();
  gsap.to(slider, {
    position: target, duration: .36, ease: 'power2.inOut',
    onUpdate: paint,
    onComplete: finish,
  });
}
