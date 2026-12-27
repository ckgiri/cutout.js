// Made by scripts/assets.mjs.

export const VERSION = '1.0.0';

export const FILES = {
  script: {
    name: 'ort.wasm.min.mjs',
    size: 53725,
    sha256: 'c21d9c326d453a4a61398270c804d5979e118540597cb0c07f7b3d64e6098234',
  },
  loader: {
    name: 'ort-wasm-simd-threaded.mjs',
    size: 24738,
    sha256: '30ed0b5cd1182ede931fea448afb567d4dc705ec957af09f108a2be5f770dac3',
  },
  wasm: {
    name: 'ort-wasm-simd-threaded.wasm',
    size: 14848852,
    sha256: '4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d',
  },
  model: {
    name: 'u2netp.onnx',
    size: 4574861,
    sha256: '309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8',
  },
} as const;
