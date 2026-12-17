/** One to six colours, in the same format accepted by the palette fields. */
export function parsePalette(value: string): string[] | null {
  if (value.length > 160) return null;
  const colours = value.trim().split(/[,\s;]+/);
  if (colours.length > 6 || !colours.every(v => /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v))) return null;
  return colours.map(value => {
    const hex = value.replace('#', '').toLowerCase();
    return '#' + (hex.length === 3 ? [...hex].map(c => c + c).join('') : hex);
  });
}
