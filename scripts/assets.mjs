// Collects the files that the browser loads in assets/, and notes their sizes and hashes in src/files.ts.
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const runtime = new URL('node_modules/onnxruntime-web/', root);
const sources = {
  script: new URL('dist/ort.wasm.min.mjs', runtime),
  loader: new URL('dist/ort-wasm-simd-threaded.mjs', runtime),
  wasm: new URL('dist/ort-wasm-simd-threaded.wasm', runtime),
  model: new URL('model/u2netp.onnx', root),
};
const assets = new URL('assets/', root);
await rm(assets, { recursive: true, force: true });
await mkdir(assets);

const files = {};
for (const [key, source] of Object.entries(sources)) {
  const name = source.pathname.split('/').at(-1);
  const data = await readFile(source);
  await cp(source, new URL(name, assets));
  files[key] = { name, size: data.length, sha256: createHash('sha256').update(data).digest('hex') };
}

const { version } = JSON.parse(await readFile(new URL('package.json', root), 'utf8'));
const entries = Object.entries(files).map(
  ([key, { name, size, sha256 }]) =>
    `  ${key}: {\n    name: '${name}',\n    size: ${size},\n    sha256: '${sha256}',\n  },\n`,
);
await writeFile(
  new URL('src/files.ts', root),
  `// Made by scripts/assets.mjs.\n\nexport const VERSION = '${version}';\n\nexport const FILES = {\n${entries.join('')}} as const;\n`,
);
await writeFile(
  new URL('LICENSES.md', assets),
  `# Licenses of these files\n\n- \`${files.model.name}\`: U²-Net by Xuebin Qin and others, Apache License 2.0, https://github.com/xuebinqin/U-2-Net\n- The other files: ONNX Runtime Web, Copyright (c) Microsoft Corporation, MIT License, https://github.com/microsoft/onnxruntime\n\n## Apache License 2.0\n\n\`\`\`text\n${(await readFile(new URL('model/LICENSE', root), 'utf8')).trimEnd()}\n\`\`\`\n\n## MIT License\n\n\`\`\`text\nMIT License\n\nCopyright (c) Microsoft Corporation\n\nPermission is hereby granted, free of charge, to any person obtaining a copy\nof this software and associated documentation files (the "Software"), to deal\nin the Software without restriction, including without limitation the rights\nto use, copy, modify, merge, publish, distribute, sublicense, and/or sell\ncopies of the Software, and to permit persons to whom the Software is\nfurnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all\ncopies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR\nIMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,\nFITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE\nAUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER\nLIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,\nOUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE\nSOFTWARE.\n\`\`\`\n`,
);
