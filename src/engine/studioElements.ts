// The React shell owns these controls. Other IDs identify ordinary layout elements.
type Inputs = `pal${number}` | `palhex${number}` | 'styleDepth' | 'loopDepth' | 'cpHue' | 'cpHex' | 'cpR' | 'cpG' | 'cpB' | 'faqSearch' | 'savedPresetName' |
  'loopBrightness' | 'brightness' | 'fps' | 'smoothing' | 'keepStylePreset' | 'styleSpeed' |
  'sharpness' | 'typingDuration' | 'typingIntensity' | 'paletteInput' | 'imagePaletteValue' | 'gainR' | 'gainG' |
  'gainB' | 'styleSearch';
type Selects = 'animDirection' | 'paletteCount' | 'styleFamily' | 'styleSelect' | 'previewLayout';
type Buttons = `btn${string}` | 'prevStyle' | 'nextStyle' | 'shuffleStyle' | 'styleFamilyBtn' |
  'tourPrev' | 'tourNext' | 'tourSkip' | 'copyPalette' | 'pastePalette' | 'applyPalette' |
  'cancelPalette' | 'sendLoop' | 'promptConnect';

export function studioInput(id: string) {
  const input = document.getElementById(id);
  if (!(input instanceof HTMLInputElement)) throw new Error(`Missing studio input #${id}`);
  return input;
}

export function studioElement(id: Inputs): HTMLInputElement;
export function studioElement(id: Selects): HTMLSelectElement;
export function studioElement(id: Buttons): HTMLButtonElement;
export function studioElement(id: 'preview' | 'dotField'): HTMLCanvasElement;
export function studioElement(id: 'feedbackText'): HTMLTextAreaElement;
export function studioElement(id: Inputs | Selects | Buttons): HTMLInputElement | HTMLSelectElement | HTMLButtonElement;
export function studioElement(id: string): HTMLElement;
export function studioElement(id: string) {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing studio element #${id}`);
  return element;
}
