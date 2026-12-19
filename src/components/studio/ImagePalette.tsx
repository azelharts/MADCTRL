import { useEffect, useRef, useState } from 'react';
import { rgbToHex } from '../../engine/colour';
import RemoveColour from './RemoveColour';
import './imagePalette.css';

type Result = { preview: ImageBitmap; colours: string[] } | { error: string };
type Point = { x: number; y: number };

export default function ImagePalette() {
  const modal = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const job = useRef<Worker | null>(null);
  const [colours, setColours] = useState<string[]>([]);
  const [selected, setSelected] = useState(0);
  const [cursor, setCursor] = useState<Point | null>(null);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => () => job.current?.terminate(), []);

  function reset() {
    job.current?.terminate();
    job.current = null;
    setMessage('');
    setLoading(false);
    setColours([]);
    setSelected(0);
    setCursor(null);
    if (canvas.current) canvas.current.width = 0;
  }

  function read(file?: File) {
    if (!file) return;
    reset();
    setLoading(true);
    try {
      const worker = new Worker(new URL('../../engine/imagePalette.worker.ts', import.meta.url), { type: 'module' });
      job.current = worker;
      function finish() {
        worker.terminate();
        job.current = null;
        setLoading(false);
      }
      worker.onerror = () => {
        if (job.current !== worker) return;
        finish();
        setMessage('Could not process that file. Try another image.');
      };
      worker.onmessage = ({ data }: MessageEvent<Result>) => {
        if (job.current !== worker) {
          if ('preview' in data) data.preview.close();
          return;
        }
        finish();
        if ('error' in data) return setMessage(data.error);
        const surface = canvas.current;
        const ctx = surface?.getContext('2d', { willReadFrequently: true });
        if (!surface || !ctx) {
          data.preview.close();
          return setMessage('Preview unavailable. Try another browser.');
        }
        surface.width = data.preview.width;
        surface.height = data.preview.height;
        ctx.drawImage(data.preview, 0, 0);
        data.preview.close();
        setColours(data.colours);
      };
      worker.postMessage(file);
    } catch {
      reset();
      setMessage('Image sampling is unavailable in this browser.');
    }
  }

  function sample({ x, y }: Point) {
    const surface = canvas.current;
    const ctx = surface?.getContext('2d');
    if (!surface || !ctx) return;
    const [r, g, b, a] = ctx.getImageData(Math.min(surface.width - 1, Math.max(0, x * surface.width)),
      Math.min(surface.height - 1, Math.max(0, y * surface.height)), 1, 1).data;
    if (a < 32) return setMessage('That pixel is transparent. Try a visible colour.');
    const value = rgbToHex([r, g, b]);
    setColours(current => current.map((colour, i) => i === selected ? value : colour));
    setMessage('');
  }

  function removeColour(index: number) {
    if (colours.length <= 1) return;
    const remaining = colours.filter((_, i) => i !== index);
    const next = Math.min(selected > index ? selected - 1 : selected, remaining.length - 1);
    setColours(remaining);
    setSelected(next);
    setMessage('');
    modal.current?.querySelectorAll<HTMLButtonElement>('.image-colour')[next]?.focus({ preventScroll: true });
  }

  const choose = () => input.current?.click();
  return (
    <>
      <button type="button" id="btnImagePalette" className="btn btn-small" aria-haspopup="dialog"
        onClick={() => modal.current?.showModal()}>
        <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <rect x="2" y="3" width="16" height="14" rx="2" /><circle cx="7" cy="8" r="1.5" /><path d="M3 15l4-4 2 2 4-5 5 6" />
        </svg>From image
      </button>
      <dialog ref={modal} id="imagePalette" aria-labelledby="imageTitle" onClose={reset}
        onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); read(e.dataTransfer.files[0]); }}>
        <form id="imagePaletteForm" method="dialog">
          <div className="flex items-center justify-between gap-2">
            <h2 id="imageTitle">Palette from image</h2>
            <button className="cp-close" type="button" aria-label="Close image palette" onClick={() => modal.current?.close()}>×</button>
          </div>
          <p className="image-note">Processed on this device. Your image stays in the browser.</p>
          <p className="image-note fixed-spectrum">Rainbow wave has a fixed spectrum. Choose Color wave in the library to see custom colours on the keys.</p>
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden
            onChange={e => { read(e.target.files?.[0]); e.target.value = ''; }} />
          <input type="hidden" id="imagePaletteValue" value={colours.join(',')} />
          {!colours.length && (
            <button type="button" className="image-drop" onClick={choose}>
              <svg viewBox="0 0 48 48" width="46" height="46" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                <path d="M6 16V7h9m18 0h9v9M6 32v9h9m18 0h9v-9M12 23l12-12 12 12m-12-12v22" />
              </svg>
              <strong>{loading ? 'Sampling colours…' : 'Choose an image or drop it here'}</strong>
              <span>PNG, JPEG or WebP · Up to 16 MB</span>
            </button>
          )}
          <div hidden={!colours.length}>
            <div className="image-field">
              <button type="button" className="image-target" aria-label="Sample a colour. Move with arrows and press Enter."
                onBlur={() => setCursor(null)}
                onKeyDown={e => {
                  if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
                  e.preventDefault();
                  const step = e.shiftKey ? .1 : .01;
                  const move = (v: number, delta: number) => Math.max(0, Math.min(1, v + step * delta));
                  setCursor(point => ({
                    x: move(point?.x ?? .5, Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft')),
                    y: move(point?.y ?? .5, Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp')),
                  }));
                }}
                onClick={e => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  if (e.detail) setCursor(null);
                  sample(e.detail ? { x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height }
                    : cursor ?? { x: .5, y: .5 });
                }}>
                <canvas ref={canvas} aria-hidden="true" />
                {cursor && <i style={{ left: cursor.x * 100 + '%', top: cursor.y * 100 + '%' }} />}
              </button>
            </div>
            <div className="image-swatches" role="group" aria-label="Generated colours">
              {colours.map((hex, index) => (
                <div key={index} className="image-swatch">
                  <button type="button" className="image-colour" onClick={() => setSelected(index)}
                    aria-pressed={index === selected} aria-label={'Replace colour ' + (index + 1) + ', ' + hex}>
                    <span style={{ background: hex }} />{hex}
                  </button>
                  {colours.length > 1 && <RemoveColour index={index} onRemove={removeColour} />}
                </div>
              ))}
            </div>
            <p className="image-note" aria-live="polite">Pick a swatch, then sample the image to replace colour {selected + 1}.</p>
          </div>
          <p role="status" className="image-error">{message}</p>
          <div className="image-actions">
            {!!colours.length && <button type="button" className="btn btn-small btn-quiet" onClick={choose}>Replace image</button>}
            <button type="button" className="btn btn-small btn-quiet" onClick={() => modal.current?.close()}>Cancel</button>
            <button type="submit" disabled={!colours.length} id="btnApplyImage" className="btn btn-primary">Apply palette</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
