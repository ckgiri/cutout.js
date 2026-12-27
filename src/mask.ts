/** Width and height that the model works with. */
export const MODEL_SIZE = 320;

const MEAN = [0.485, 0.456, 0.406];
const DEVIATION = [0.229, 0.224, 0.225];

/** Turns pixels (red, green, blue, alpha) into the numbers that the model expects. */
export function toInput(pixels: Uint8ClampedArray): Float32Array {
  const count = pixels.length / 4;
  let brightest = 1;
  for (let i = 0; i < pixels.length; i++) if (i % 4 !== 3 && pixels[i]! > brightest) brightest = pixels[i]!;
  const input = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    for (let color = 0; color < 3; color++) {
      input[color * count + i] = (pixels[i * 4 + color]! / brightest - MEAN[color]!) / DEVIATION[color]!;
    }
  }
  return input;
}

/** Spreads the result over the full range from 0 to 1. Without a clear subject it stays low. */
export function spread(mask: Float32Array): Float32Array {
  let low = 1;
  let high = 0;
  for (const value of mask) {
    if (value < low) low = value;
    if (value > high) high = value;
  }
  if (high < 0.3) return mask;
  return mask.map((value) => (value - low) / (high - low || 1));
}

/** Enlarges a mask, with soft transitions between its pixels. */
export function enlarge(mask: Float32Array, size: number, width: number, height: number): Float32Array {
  const result = new Float32Array(width * height);
  const at = (position: number, length: number): [number, number, number] => {
    const exact = Math.max(0, Math.min(size - 1, ((position + 0.5) * size) / length - 0.5));
    const before = Math.floor(exact);
    return [before, Math.min(size - 1, before + 1), exact - before];
  };
  const columns = Array.from({ length: width }, (_, x) => at(x, width));
  for (let y = 0; y < height; y++) {
    const [top, bottom, down] = at(y, height);
    for (let x = 0; x < width; x++) {
      const [left, right, across] = columns[x]!;
      const upper = mask[top * size + left]! * (1 - across) + mask[top * size + right]! * across;
      const lower = mask[bottom * size + left]! * (1 - across) + mask[bottom * size + right]! * across;
      result[y * width + x] = upper * (1 - down) + lower * down;
    }
  }
  return result;
}

/** Average of the pixels around each pixel. Takes the same time for every radius. */
function blur(values: Float32Array, width: number, height: number, radius: number): Float32Array {
  const across = new Float32Array(values.length);
  const result = new Float32Array(values.length);
  const pass = (from: Float32Array, to: Float32Array, start: number, step: number, length: number): void => {
    let sum = 0;
    let count = 0;
    for (let i = -radius; i < length; i++) {
      const enter = i + radius;
      const leave = i - radius - 1;
      if (enter < length) {
        sum += from[start + enter * step]!;
        count++;
      }
      if (leave >= 0) {
        sum -= from[start + leave * step]!;
        count--;
      }
      if (i >= 0) to[start + i * step] = sum / count;
    }
  };
  for (let y = 0; y < height; y++) pass(values, across, y * width, 1, width);
  for (let x = 0; x < width; x++) pass(across, result, x, width, height);
  return result;
}

/**
 * Moves the edges of a mask to the edges in the photo, because the model sees only a small copy of it.
 * This is a guided filter: https://en.wikipedia.org/wiki/Guided_filter
 */
export function refine(mask: Float32Array, pixels: Uint8ClampedArray, width: number, height: number): Float32Array {
  const radius = Math.max(1, Math.round((Math.max(width, height) / MODEL_SIZE) * 2));
  const average = (values: Float32Array): Float32Array => blur(values, width, height, radius);
  const light = new Float32Array(width * height);
  for (let i = 0; i < light.length; i++) {
    light[i] = (pixels[i * 4]! * 0.299 + pixels[i * 4 + 1]! * 0.587 + pixels[i * 4 + 2]! * 0.114) / 255;
  }
  const lightAverage = average(light);
  const maskAverage = average(mask);
  const lightSquares = average(light.map((value) => value * value));
  const products = average(light.map((value, i) => value * mask[i]!));
  const slope = new Float32Array(light.length);
  const base = new Float32Array(light.length);
  for (let i = 0; i < light.length; i++) {
    const variance = lightSquares[i]! - lightAverage[i]! ** 2;
    slope[i] = (products[i]! - lightAverage[i]! * maskAverage[i]!) / (variance + 1e-3);
    base[i] = maskAverage[i]! - slope[i]! * lightAverage[i]!;
  }
  const slopes = average(slope);
  const bases = average(base);
  // The ends are cut off, so that the subject is opaque and the background is empty.
  return light.map((value, i) => Math.max(0, Math.min(1, (slopes[i]! * value + bases[i]! - 0.15) / 0.7)));
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The smallest box around everything visible, or nothing if the mask is empty. */
export function bounds(mask: Float32Array, width: number, height: number): Box | undefined {
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (mask[y * width + x]! < 0.1) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      bottom = y;
    }
  }
  return right < 0 ? undefined : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}
