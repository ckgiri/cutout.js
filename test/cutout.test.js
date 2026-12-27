import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { afterEach, beforeEach, test } from 'node:test';
import { FILES, VERSION } from '../dist/files.js';
import { cutout, cutoutCanvas, preload, release } from '../dist/index.js';

const BASE = 'https://example.com/files/';
const data = Object.fromEntries(
  await Promise.all(
    Object.values(FILES).map(async ({ name }) => [name, await readFile(new URL(`../assets/${name}`, import.meta.url))]),
  ),
);

let requests;
let workers;
/** Replaces the answer for one address. */
let answers;
/** What the worker does with a message, apart from the usual. */
let reply;
let canvases;

/** Stands in for the worker: everything in the left half of the photo is the subject. */
class FakeWorker {
  constructor(url, options) {
    this.options = { url, ...options };
    workers.push(this);
  }
  postMessage(message) {
    (this.messages ??= []).push(message);
    const usual = message.model
      ? { id: message.id }
      : { id: message.id, output: Float32Array.from(message.input.slice(0, 320 * 320), (_, i) => +(i % 320 < 160)) };
    queueMicrotask(() => {
      const special = reply?.(message, this);
      if (special !== null) this.onmessage({ data: { ...usual, ...special } });
    });
  }
  terminate() {
    this.ended = true;
  }
}

/** A canvas that notes what was drawn. */
function fakeCanvas() {
  const canvas = { width: 0, height: 0, log: [] };
  const context = {
    drawImage: (image, ...box) => canvas.log.push(['draw', image.log ? 'mask' : 'photo', ...box]),
    getImageData: (x, y, width, height) => ({ data: new Uint8ClampedArray(width * height * 4).fill(128) }),
    createImageData: (width, height) => ({ data: new Uint8ClampedArray(width * height * 4) }),
    putImageData: (image) => (canvas.mask = image.data),
    fillRect: (...box) => canvas.log.push(['fill', context.fillStyle, ...box]),
  };
  canvas.getContext = () => (canvas.width > 9000 ? null : context);
  canvas.toBlob = (done, type, quality) =>
    done(type === 'image/webp' ? null : Object.assign(new Blob(['x'], { type }), { quality }));
  canvases.push(canvas);
  return canvas;
}

const photo = (width = 800, height = 400) => ({ width, height, close() {} });

beforeEach(() => {
  requests = [];
  workers = [];
  canvases = [];
  answers = {};
  reply = undefined;
  globalThis.fetch = async (url) => {
    requests.push(String(url));
    const name = String(url).split('/').at(-1);
    return answers[name]?.() ?? new Response(data[name] ?? 'photo');
  };
  globalThis.Worker = FakeWorker;
  globalThis.document = { baseURI: 'https://example.com/page', createElement: fakeCanvas };
  globalThis.createImageBitmap = async (source) => {
    if (source instanceof Blob && source.type === 'text/plain') throw new TypeError('decode');
    return source instanceof Blob ? photo() : source;
  };
});

afterEach(async () => {
  release();
  await new Promise(setImmediate);
});

const assets = '/files';

test('the version and the hashes belong to this package', async () => {
  const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(VERSION, version);
  for (const { name, size, sha256 } of Object.values(FILES)) {
    assert.equal(data[name].length, size);
    assert.equal(createHash('sha256').update(data[name]).digest('hex'), sha256);
  }
});

test('loads the files once for several photos, and reports progress', async () => {
  const progress = [];
  await Promise.all([
    preload({ assets, onProgress: (...values) => progress.push(values) }),
    cutout(photo(), { assets }),
  ]);
  await cutout(photo(), { assets: 'https://example.com/files/' });
  assert.deepEqual(
    requests.sort(),
    Object.values(FILES)
      .map(({ name }) => BASE + name)
      .sort(),
  );
  assert.equal(workers.length, 1);
  assert.equal(workers[0].options.type, 'module');
  const total = Object.values(FILES).reduce((sum, { size }) => sum + size, 0);
  assert.deepEqual(progress.at(-1), [total, total]);
  assert.ok(progress.every(([loaded], i) => i === 0 || loaded > progress[i - 1][0]));
});

test('by default the files come from jsDelivr, in this version', async () => {
  await preload();
  assert.ok(requests.every((url) => url.startsWith(`https://cdn.jsdelivr.net/npm/cutout.js@${VERSION}/assets/`)));
});

test('returns a PNG, and paints mask, photo and background in this order', async () => {
  const blob = await cutout(photo(), { assets, background: 'gold' });
  assert.equal(blob.type, 'image/png');
  assert.deepEqual(canvases.at(-1).log, [
    ['draw', 'mask', -0, -0, 800, 400],
    ['draw', 'photo', -0, -0, 800, 400],
    ['fill', 'gold', 0, 0, 800, 400],
  ]);
  const { mask } = canvases.find((canvas) => canvas.mask);
  assert.equal(mask[3], 255);
  assert.equal(mask[799 * 4 + 3], 0);
});

test('JPEG gets a white background, others stay transparent', async () => {
  const blob = await cutout(photo(), { assets, type: 'image/jpeg', quality: 0.8 });
  assert.equal(blob.quality, 0.8);
  assert.equal(canvases.at(-1).log.at(-1)[1], 'white');
  await cutout(photo(), { assets });
  assert.equal(canvases.at(-1).log.length, 2);
});

test('crop and maxSize', async () => {
  const cropped = await cutoutCanvas(photo(2000, 1000), { assets, crop: true });
  assert.ok(Math.abs(cropped.width - 1000) < 20, String(cropped.width));
  assert.equal(cropped.height, 1000);
  const small = await cutoutCanvas(photo(8000, 2000), { assets });
  assert.deepEqual([small.width, small.height], [4096, 1024]);
  const custom = await cutoutCanvas(photo(300, 3000), { assets, maxSize: 100 });
  assert.deepEqual([custom.width, custom.height], [10, 100]);
});

test('crop without a subject keeps the full size', async () => {
  reply = (message) => (message.input ? { output: new Float32Array(320 * 320) } : {});
  const canvas = await cutoutCanvas(photo(), { assets, crop: true });
  assert.deepEqual([canvas.width, canvas.height], [800, 400]);
});

test('sources: address, file and image element', async () => {
  await cutout('https://example.com/a.jpg', { assets });
  await cutout(new URL('https://example.com/b.jpg'), { assets });
  assert.ok(requests.includes('https://example.com/a.jpg') && requests.includes('https://example.com/b.jpg'));
  await cutout(new Blob(['x']), { assets });
  let decoded = 0;
  await cutout({ ...photo(), decode: async () => decoded++ }, { assets });
  assert.equal(decoded, 1);
});

test('clear errors for unusable photos', async () => {
  answers['missing.jpg'] = () => new Response('', { status: 404 });
  await assert.rejects(
    cutout('https://example.com/missing.jpg', { assets }),
    /could not load .*missing.jpg \(status 404\)/,
  );
  await assert.rejects(cutout(new Blob(['x'], { type: 'text/plain' }), { assets }), /cannot read this image/);
  await assert.rejects(cutout(photo(), { assets, type: 'image/webp' }), /could not save/);
  await assert.rejects(
    cutout(photo(10000, 10000), { assets, maxSize: 10000 }),
    /cannot make a canvas of 10000 x 10000/,
  );
});

test('a failed download is tried again with the next call', async () => {
  const { name } = FILES.model;
  answers[name] = () => new Response('', { status: 503 });
  await assert.rejects(preload({ assets }), /status 503/);
  answers = {};
  await preload({ assets });
});

test('files with other content are refused', async () => {
  const { name, size } = FILES.script;
  for (const wrong of [new Uint8Array(size), new Uint8Array(size + 1)]) {
    answers[name] = () => new Response(wrong);
    await assert.rejects(preload({ assets }), /wrong version of .*ort.wasm.min.mjs/);
  }
  assert.equal(workers.length, 0);
});

test('errors of the worker', async () => {
  reply = () => ({ error: 'no memory' });
  await assert.rejects(preload({ assets }), /could not run the model: no memory/);
  assert.equal(workers[0].ended, true);
  for (const message of ['', 'broken']) {
    reply = (_, worker) => (worker.onerror({ message }), null);
    await assert.rejects(preload({ assets }), message ? /worker: broken/ : /worker: blocked/);
  }
  reply = undefined;
  await preload({ assets });
});

test('an aborted signal stops the work', async () => {
  await assert.rejects(cutout(photo(), { assets, signal: AbortSignal.abort() }), { name: 'AbortError' });
  assert.equal(requests.length, 0);
  const controller = new AbortController();
  reply = (message) => (message.input && controller.abort(), {});
  await assert.rejects(cutout(photo(), { assets, signal: controller.signal }), { name: 'AbortError' });
});

test('release ends the worker, also while it works', async () => {
  reply = (message) => (message.input ? (release(), null) : {});
  await assert.rejects(cutout(photo(), { assets }), /released/);
  assert.equal(workers[0].ended, true);
  reply = undefined;
  await preload({ assets });
  assert.equal(workers.length, 2);
});

test('uses several threads only on isolated pages', async () => {
  await preload({ assets });
  assert.equal(workers[0].messages[0].threads, 1);
  release();
  globalThis.crossOriginIsolated = true;
  // Browsers and newer versions of Node have it, Node 20 does not.
  globalThis.navigator ??= { hardwareConcurrency: 8 };
  await preload({ assets });
  delete globalThis.crossOriginIsolated;
  const { threads } = workers[1].messages[0];
  assert.ok(threads >= 1 && threads <= 4);
});
