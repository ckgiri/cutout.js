import { type Progress, load, release } from './model.js';
import { MODEL_SIZE, bounds, enlarge, refine, spread, toInput } from './mask.js';

export { release };
export type { Progress };

/** A file, an address, or anything that a canvas can draw. */
export type Source =
  | Blob
  | string
  | URL
  | HTMLImageElement
  | HTMLCanvasElement
  | HTMLVideoElement
  | OffscreenCanvas
  | ImageBitmap
  | ImageData;

export interface LoadOptions {
  /** Folder with the files of the model. Default: the files of this version on jsDelivr. */
  assets?: string | URL;
  /** Called while these files load, with the bytes so far and the bytes in total. */
  onProgress?: Progress;
}

export interface CanvasOptions extends LoadOptions {
  /** A CSS color to put behind the subject. Default: transparent. */
  background?: string;
  /** Cut off the empty space around the subject. Default: false. */
  crop?: boolean;
  /** Longest side of the result in pixels. Larger photos are made smaller. Default: 4096. */
  maxSize?: number;
  /** Stops the work. */
  signal?: AbortSignal;
}

export interface BlobOptions extends CanvasOptions {
  /** Default: `image/png`. JPEG has no transparency, so it gets a white background if you set none. */
  type?: 'image/png' | 'image/webp' | 'image/jpeg';
  /** Quality from 0 to 1, for WebP and JPEG. */
  quality?: number;
}

/** Longest side in pixels for finding the exact edges. */
const EDGE_SIZE = 1024;

type Canvas = HTMLCanvasElement;
type Drawing = CanvasRenderingContext2D;

function draw(width: number, height: number, paint: (context: Drawing) => void): Canvas {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: Math.max(width, height) <= EDGE_SIZE });
  if (!context) throw new Error(`cutout.js: the browser cannot make a canvas of ${width} x ${height} pixels`);
  context.imageSmoothingQuality = 'high';
  paint(context);
  return canvas;
}

async function open(source: Source, signal?: AbortSignal): Promise<ImageBitmap> {
  let image: Exclude<Source, string | URL>;
  if (typeof source === 'string' || source instanceof URL) {
    const response = await fetch(source, { signal: signal ?? null });
    if (!response.ok) throw new Error(`cutout.js could not load ${String(source)} (status ${response.status})`);
    image = await response.blob();
  } else image = source;
  if ('decode' in image) await image.decode();
  try {
    return await createImageBitmap(image);
  } catch (cause) {
    throw new Error('cutout.js: the browser cannot read this image', { cause });
  }
}

/** The size with a longest side of at most `limit`. */
function fit(width: number, height: number, limit: number): [number, number] {
  const scale = Math.min(1, limit / Math.max(width, height));
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
}

/** Loads the model early, so that the first photo does not have to wait for it. */
export async function preload(options: LoadOptions = {}): Promise<void> {
  await load(options.assets, options.onProgress);
}

/** Removes the background of a photo and returns the result as a canvas. */
export async function cutoutCanvas(source: Source, options: CanvasOptions = {}): Promise<HTMLCanvasElement> {
  const { assets, onProgress, background, crop = false, maxSize = 4096, signal } = options;
  signal?.throwIfAborted();
  const model = load(assets, onProgress);
  // The photo may fail first. Then nobody waits for the model.
  model.catch(() => undefined);
  const photo = await open(source, signal);
  try {
    const pixels = (width: number, height: number): Uint8ClampedArray => {
      const canvas = draw(width, height, (context) => context.drawImage(photo, 0, 0, width, height));
      return canvas.getContext('2d')!.getImageData(0, 0, width, height).data;
    };
    const input = toInput(pixels(MODEL_SIZE, MODEL_SIZE));
    const { run } = await model;
    signal?.throwIfAborted();
    const rough = spread(await run(input));
    signal?.throwIfAborted();

    const [width, height] = fit(photo.width, photo.height, EDGE_SIZE);
    const mask = refine(enlarge(rough, MODEL_SIZE, width, height), pixels(width, height), width, height);
    const stencil = draw(width, height, (context) => {
      const image = context.createImageData(width, height);
      for (let i = 0; i < mask.length; i++) image.data[i * 4 + 3] = Math.round(mask[i]! * 255);
      context.putImageData(image, 0, 0);
    });

    const [fullWidth, fullHeight] = fit(photo.width, photo.height, maxSize);
    const box = (crop && bounds(mask, width, height)) || { x: 0, y: 0, width, height };
    const [scaleX, scaleY] = [fullWidth / width, fullHeight / height];
    const [left, top] = [Math.floor(box.x * scaleX), Math.floor(box.y * scaleY)];
    const right = Math.min(fullWidth, Math.ceil((box.x + box.width) * scaleX));
    const bottom = Math.min(fullHeight, Math.ceil((box.y + box.height) * scaleY));
    return draw(right - left, bottom - top, (context) => {
      context.drawImage(stencil, -left, -top, fullWidth, fullHeight);
      context.globalCompositeOperation = 'source-in';
      context.drawImage(photo, -left, -top, fullWidth, fullHeight);
      if (!background) return;
      context.globalCompositeOperation = 'destination-over';
      context.fillStyle = background;
      context.fillRect(0, 0, right - left, bottom - top);
    });
  } finally {
    photo.close();
  }
}

/** Removes the background of a photo and returns the result as an image file. The photo stays on the device. */
export async function cutout(source: Source, options: BlobOptions = {}): Promise<Blob> {
  const { type = 'image/png', quality } = options;
  const background = options.background ?? (type === 'image/jpeg' ? 'white' : undefined);
  const canvas = await cutoutCanvas(source, { ...options, background });
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('cutout.js: the browser could not save the image'))),
      type,
      quality,
    );
  });
}
