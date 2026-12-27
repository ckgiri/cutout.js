<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/ckgiri/cutout.js/main/docs/logo-dark.svg">
  <img src="https://raw.githubusercontent.com/ckgiri/cutout.js/main/docs/logo.svg" alt="cutout.js logo" width="96" height="96">
</picture>

# cutout.js

### Remove photo backgrounds in the browser

The photo stays on the device. No server, no API key, no cost per photo.<br>
Any framework, and free for commercial use.

[![npm version](https://img.shields.io/npm/v/cutout.js?color=cb3837&logo=npm)](https://www.npmjs.com/package/cutout.js)
[![CI](https://github.com/ckgiri/cutout.js/actions/workflows/ci.yml/badge.svg)](https://github.com/ckgiri/cutout.js/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

**[Try the demo](https://ckgiri.github.io/cutout.js/)** · [Quick start](#-quick-start) · [What to expect](#-what-to-expect) · [Options](#-options) · [Own server](#-files-on-your-own-server) · [FAQ](#-faq)

<img src="https://raw.githubusercontent.com/ckgiri/cutout.js/main/docs/example.png" alt="A cup of coffee and a cat, each before and after their background was removed" width="100%">

</div>

---

## 🚀 Quick start

```sh
npm install cutout.js
```

```js
import { cutout } from 'cutout.js';

const png = await cutout(fileInput.files[0]);
image.src = URL.createObjectURL(png);
```

Without a bundler:

```html
<script type="module">
  import { cutout } from 'https://cdn.jsdelivr.net/npm/cutout.js@1/dist/index.js';
</script>
```

## 🔎 What to expect

- **Good results:** one clear subject, such as a person, a product, an animal or a car.
- **Weak results:** thin parts that stand out, such as raised arms, and also fine hair, glass and crowded scenes.
- **First use:** the browser loads 19 MB of files, and keeps them for the next visit.
- **Speed:** a photo took 6 to 11 seconds on a small laptop with a 2-core Intel i3. It took 2 to 5 seconds on a [page with several threads](#make-it-faster).
- **Page:** the model runs in a worker, so the page stays usable in the meantime.

If you need the best possible edges and accept a paid service or a much larger download, other tools do better.

## ⚙️ Options

`cutout(photo, options)` returns a promise for a `Blob`. The photo can be a file, an address, an image, a canvas, a video, an `ImageBitmap` or `ImageData`.

| Option       | Default       | Meaning                                                                   |
| ------------ | ------------- | ------------------------------------------------------------------------- |
| `background` | transparent   | A CSS color to put behind the subject. JPEG gets white                    |
| `crop`       | `false`       | Cut off the empty space around the subject                                |
| `maxSize`    | `4096`        | Longest side of the result in pixels. Larger photos are made smaller      |
| `type`       | `'image/png'` | Also `'image/webp'` and `'image/jpeg'`                                    |
| `quality`    |               | From 0 to 1, for WebP and JPEG                                            |
| `onProgress` |               | Called while the files load, with the bytes so far and the bytes in total |
| `signal`     |               | An `AbortSignal` that stops the work                                      |
| `assets`     | jsDelivr      | Folder with the [files of the model](#-files-on-your-own-server)          |

More functions:

- `cutoutCanvas(photo, options)` returns a canvas. It has the same options, apart from `type` and `quality`.
- `preload(options)` loads the files early, for example when the user opens the upload dialog.
- `release()` frees the memory of the model. The next call loads it again.

### Put another photo behind the subject

```js
import { cutoutCanvas } from 'cutout.js';

const subject = await cutoutCanvas(photo);
const context = canvas.getContext('2d');
context.drawImage(beach, 0, 0, canvas.width, canvas.height);
context.drawImage(subject, 0, 0);
```

### Product photos on white

```js
const jpeg = await cutout(file, { type: 'image/jpeg', quality: 0.9, crop: true, maxSize: 1600 });
```

## 📦 Files on your own server

By default the model and its runtime come from [jsDelivr](https://www.jsdelivr.com/), in the version of your package. jsDelivr sees that somebody loads them, and never sees a photo. To serve them yourself, copy the folder `node_modules/cutout.js/assets` to your website:

```js
await cutout(photo, { assets: '/cutout-assets/' });
```

On https pages, cutout.js compares the files with hashes in the package before it runs them.

### Content Security Policy

If your website sends one, it needs these parts:

```text
script-src blob: 'wasm-unsafe-eval'; worker-src blob:; connect-src https://cdn.jsdelivr.net
```

With files on your own server, `connect-src 'self'` is enough.

### Make it faster

On pages with [cross-origin isolation](https://developer.mozilla.org/en-US/docs/Web/API/Window/crossOriginIsolated), the model uses up to 4 threads. Your server has to send these two headers for it:

```text
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

They also block files from other websites that do not allow it, so test your page with them.

## ❓ FAQ

<details>
<summary><b>Is the photo uploaded anywhere?</b></summary>

No. All work happens in the browser. After the first photo, the open page even works offline.

</details>

<details>
<summary><b>Can I use it in a paid product?</b></summary>

Yes. cutout.js and ONNX Runtime are under the MIT license, and the model is under the Apache License 2.0. If you copy the `assets` folder, keep its `LICENSES.md`.

</details>

<details>
<summary><b>Why does a photo from another website fail?</b></summary>

Browsers let scripts read an image from another website only if that website allows it with a CORS header. Files that the user chooses always work.

</details>

<details>
<summary><b>Does it work in Node.js?</b></summary>

No, it needs a browser. The import works on a server, so frameworks with server rendering can use it in the browser part.

</details>

<details>
<summary><b>Which browsers does it support?</b></summary>

It is written for Chrome and Edge 105, Firefox 114, Safari 16.4 and newer. So far it was tested in Chrome.

</details>

## 🙏 Thanks

The work of finding the subject is done by [U²-Net](https://github.com/xuebinqin/U-2-Net) by Xuebin Qin and others, in the ONNX version from [rembg](https://github.com/danielgatis/rembg). [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) runs it.

This project has no connection to Cutout.Pro or other services with a similar name.

## 🤝 Contributing

Photos with a wrong result are useful reports, if you may share them. See [CONTRIBUTING.md](CONTRIBUTING.md).

## 💖 Sponsors

cutout.js is free and MIT-licensed. If it helps you, please consider [sponsoring](https://github.com/sponsors/ckgiri).

## 📄 License

[MIT](LICENSE). The files in `assets` have [their own licenses](model/README.md).
