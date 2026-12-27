# Contributing to cutout.js

Thanks for helping. Small, focused pull requests are the easiest to review.

## Good first contributions

- **An error in a browser, or a photo that cannot be read.** Name the browser and device, add the case to [test/cutout.test.js](test/cutout.test.js), then fix it.
- **Better edges.** They are found in `refine` in [src/mask.ts](src/mask.ts). Show results of several photos before and after the change.

## How it works

[src/index.ts](src/index.ts) reads the photo and paints the result, [src/mask.ts](src/mask.ts) does the calculations, and [src/model.ts](src/model.ts) loads the files and runs the model in a worker. `npm run build` collects these files in `assets/` and writes their hashes to `src/files.ts`.

The package must load without a page, for server rendering.

## Setup

```sh
git clone https://github.com/ckgiri/cutout.js.git
cd cutout.js
npm install
npm test
```

Node 22 or newer is recommended for development.

## Checks

`npm run check` runs lint, formatting, types, tests with coverage, and package checks. Run `npm run format` to fix formatting.

The tests run the real model in Node, and replace the browser parts. After changes to those, also try `npm run demo` in a real browser.

## Releasing

1. Update the version in `package.json` and add a section to `CHANGELOG.md`.
2. Commit, then push a tag such as `v1.0.1`. The release workflow publishes to npm and creates the GitHub release.
