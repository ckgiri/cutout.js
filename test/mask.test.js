import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import * as ort from 'onnxruntime-web';
import { MODEL_SIZE, bounds, enlarge, refine, spread, toInput } from '../dist/mask.js';

const near = (actual, expected, by = 1e-3) =>
  assert.ok(Math.abs(actual - expected) <= by, `${actual} is not ${expected}`);

/** A photo made of pixels: `color(x, y)` returns red, green and blue. */
function paint(width, height, color) {
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) pixels.set([...color(x, y), 255], (y * width + x) * 4);
  }
  return pixels;
}

test('toInput sorts the colors and ignores transparency', () => {
  const input = toInput(Uint8ClampedArray.from([200, 100, 0, 255, 0, 0, 0, 255]));
  assert.equal(input.length, 6);
  near(input[0], (1 - 0.485) / 0.229);
  near(input[2], (0.5 - 0.456) / 0.224);
  near(input[4], -0.406 / 0.225);
  assert.ok(toInput(new Uint8ClampedArray(4)).every(Number.isFinite));
});

test('spread uses the full range, but not without a subject', () => {
  const spreadOut = spread(Float32Array.from([0.1, 0.5, 0.9]));
  [0, 0.5, 1].forEach((value, i) => near(spreadOut[i], value));
  near(spread(Float32Array.from([0.01, 0.1]))[1], 0.1);
  assert.ok(spread(Float32Array.from([0.5, 0.5])).every(Number.isFinite));
});

test('enlarge keeps corners and blends between pixels', () => {
  const large = enlarge(Float32Array.from([0, 1, 0, 1]), 2, 8, 6);
  assert.equal(large.length, 48);
  assert.equal(large[0], 0);
  assert.equal(large[7], 1);
  for (let x = 1; x < 8; x++) assert.ok(large[x] >= large[x - 1]);
  assert.deepEqual([...enlarge(Float32Array.from([0.25]), 1, 2, 1)], [0.25, 0.25]);
});

test('refine moves a blurred edge to the edge in the photo', () => {
  const [width, height, edge] = [640, 200, 300];
  const pixels = paint(width, height, (x) => (x < edge ? [20, 20, 20] : [230, 230, 230]));
  const blurred = Float32Array.from({ length: width * height }, (_, i) =>
    Math.max(0, Math.min(1, ((i % width) - edge + 6) / 12)),
  );
  const mask = refine(blurred, pixels, width, height);
  const row = 100 * width;
  assert.equal(mask[row + edge - 5], 0);
  assert.equal(mask[row + edge + 5], 1);
  const step = mask[row + edge] - mask[row + edge - 1];
  assert.ok(step > 0.5, `the step was ${1 / 12} before and is ${step} now`);
});

test('refine works on one pixel', () => {
  assert.equal(refine(Float32Array.from([1]), Uint8ClampedArray.from([9, 9, 9, 255]), 1, 1)[0], 1);
});

test('bounds', () => {
  const mask = new Float32Array(20);
  assert.equal(bounds(mask, 5, 4), undefined);
  mask[7] = 1;
  mask[13] = 0.5;
  mask[19] = 0.05;
  assert.deepEqual(bounds(mask, 5, 4), { x: 2, y: 1, width: 2, height: 2 });
});

test('the model finds a red ball on grass', async () => {
  const inside = (x, y) => Math.hypot(x - 170, y - 150) < 70;
  const pixels = paint(MODEL_SIZE, MODEL_SIZE, (x, y) => {
    if (!inside(x, y)) return [60 + ((x * 7 + y * 13) % 20), 130 + ((x * 5 + y * 3) % 25), 50];
    const light = 1 - Math.hypot(x - 145, y - 125) / 200;
    return [235 * light, 40 * light, 40 * light];
  });
  ort.env.wasm.numThreads = 1;
  const model = await readFile(new URL('../assets/u2netp.onnx', import.meta.url));
  const session = await ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ['wasm'] });
  const tensor = new ort.Tensor('float32', toInput(pixels), [1, 3, MODEL_SIZE, MODEL_SIZE]);
  const output = await session.run({ [session.inputNames[0]]: tensor });
  const mask = spread(output[session.outputNames[0]].data);
  let [both, either] = [0, 0];
  for (let i = 0; i < mask.length; i++) {
    const [found, wanted] = [mask[i] > 0.5, inside(i % MODEL_SIZE, Math.floor(i / MODEL_SIZE))];
    if (found && wanted) both++;
    if (found || wanted) either++;
  }
  assert.ok(both / either > 0.9, `overlap ${both / either}`);
});
