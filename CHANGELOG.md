# Changelog

## 1.0.0 (2026-12-27)

First release.

- `cutout(photo)` removes the background of a photo in the browser and returns a PNG, WebP or JPEG file.
- `cutoutCanvas(photo)` returns a canvas, for example to put another photo behind the subject.
- Accepts files, addresses, images, canvases, videos, `ImageBitmap` and `ImageData`.
- Options for a background color, cropping, the largest size, progress and stopping.
- The model runs in a worker, so the page does not freeze.
- The files come from jsDelivr by default, or from your own server. Their content is checked before use.
