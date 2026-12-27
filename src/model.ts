import { FILES, VERSION } from './files.js';
import { MODEL_SIZE } from './mask.js';

/** Called while the files load, with the bytes so far and the bytes in total. */
export type Progress = (loaded: number, total: number) => void;

interface Model {
  worker: Worker;
  run: (input: Float32Array) => Promise<Float32Array>;
  stop: (reason: Error) => void;
}

type Key = keyof typeof FILES;

/** The model runs in a worker, so that the page does not freeze. A string works with every bundler. */
const WORKER = `
let session, ort;
self.onmessage = async ({ data }) => {
  try {
    if (data.model) {
      ort = await import(data.script);
      ort.env.wasm.numThreads = data.threads;
      ort.env.wasm.wasmPaths = { mjs: data.loader };
      ort.env.wasm.wasmBinary = data.wasm;
      session = await ort.InferenceSession.create(new Uint8Array(data.model), { executionProviders: ['wasm'] });
      self.postMessage({ id: data.id });
    } else {
      const input = new ort.Tensor('float32', data.input, [1, 3, ${MODEL_SIZE}, ${MODEL_SIZE}]);
      const [name] = session.outputNames;
      const result = await session.run({ [session.inputNames[0]]: input }, [name]);
      self.postMessage({ id: data.id, output: result[name].data });
    }
  } catch (error) {
    self.postMessage({ id: data.id, error: String(error && error.message || error) });
  }
};`;

const DEFAULT_ASSETS = `https://cdn.jsdelivr.net/npm/cutout.js@${VERSION}/assets/`;

let current: { assets: string; model: Promise<Model>; listeners: Set<Progress> } | undefined;

async function download(base: string, key: Key, onBytes: (bytes: number) => void): Promise<ArrayBuffer> {
  const { name, size, sha256 } = FILES[key];
  const url = new URL(name, base).href;
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`cutout.js could not load ${url} (status ${response.status})`);
  const data = new Uint8Array(size);
  let loaded = 0;
  const reader = response.body.getReader();
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    if (loaded + part.value.length > size) throw new Error(`cutout.js found a wrong version of ${url}`);
    data.set(part.value, loaded);
    loaded += part.value.length;
    onBytes(part.value.length);
  }
  // Browsers offer this only on https pages and on localhost.
  if (globalThis.crypto?.subtle) {
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
    const found = Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
    if (found !== sha256) throw new Error(`cutout.js found a wrong version of ${url}`);
  }
  return data.buffer;
}

function threads(): number {
  // Several threads need a page with cross-origin isolation.
  return globalThis.crossOriginIsolated ? Math.max(1, Math.min(4, Math.floor(navigator.hardwareConcurrency / 2))) : 1;
}

async function start(assets: string, onProgress: Progress): Promise<Model> {
  const keys = Object.keys(FILES) as Key[];
  const total = keys.reduce((sum, key) => sum + FILES[key].size, 0);
  let loaded = 0;
  const load = (key: Key): Promise<ArrayBuffer> =>
    download(assets, key, (bytes) => {
      loaded += bytes;
      onProgress(loaded, total);
    });
  const [script, loader, wasm, model] = await Promise.all([
    load('script'),
    load('loader'),
    load('wasm'),
    load('model'),
  ]);

  const link = (part: BlobPart): string => URL.createObjectURL(new Blob([part], { type: 'text/javascript' }));
  const links = [WORKER, script, loader].map(link) as [string, string, string];
  const worker = new Worker(links[0], { type: 'module', name: 'cutout.js' });
  const waiting = new Map<number, { resolve: (output: Float32Array) => void; reject: (reason: Error) => void }>();
  let last = 0;
  const send = (message: object, transfer: Transferable[]): Promise<Float32Array> =>
    new Promise((resolve, reject) => {
      waiting.set(++last, { resolve, reject });
      worker.postMessage({ ...message, id: last }, transfer);
    });
  const stop = (reason: Error): void => {
    worker.terminate();
    links.forEach((url) => URL.revokeObjectURL(url));
    for (const { reject } of waiting.values()) reject(reason);
    waiting.clear();
  };
  worker.onmessage = ({ data }: MessageEvent<{ id: number; output: Float32Array; error?: string }>) => {
    const { resolve, reject } = waiting.get(data.id)!;
    waiting.delete(data.id);
    if (data.error) reject(new Error(`cutout.js could not run the model: ${data.error}`));
    else resolve(data.output);
  };
  worker.onerror = (event) => {
    stop(
      new Error(`cutout.js could not start its worker: ${event.message || 'blocked by the browser or by the page'}`),
    );
  };
  try {
    const message = { script: links[1], loader: links[2], wasm, model, threads: threads() };
    await send(message, [wasm, model]);
  } catch (error) {
    stop(error as Error);
    throw error;
  }
  return { worker, stop, run: (input) => send({ input }, [input.buffer]) };
}

/** Loads the model once. All calls share it. */
export async function load(assets?: string | URL, onProgress?: Progress): Promise<Model> {
  const base = new URL(assets ?? DEFAULT_ASSETS, globalThis.document?.baseURI).href;
  // A folder needs a slash at the end, or its last part would be replaced.
  const folder = base.endsWith('/') ? base : `${base}/`;
  if (current?.assets !== folder) {
    release();
    const listeners = new Set<Progress>();
    const model = start(folder, (loaded, total) => listeners.forEach((listener) => listener(loaded, total)));
    const mine = (current = { assets: folder, model, listeners });
    // After a failure, for example without a network, the next call tries again.
    model.catch(() => {
      if (current === mine) current = undefined;
    });
  }
  const { model, listeners } = current!;
  if (onProgress) listeners.add(onProgress);
  try {
    return await model;
  } finally {
    if (onProgress) listeners.delete(onProgress);
  }
}

/** Stops the worker and frees its memory. The next call starts it again. */
export function release(): void {
  void current?.model.then(
    (model) => model.stop(new Error('cutout.js was released')),
    () => undefined,
  );
  current = undefined;
}
