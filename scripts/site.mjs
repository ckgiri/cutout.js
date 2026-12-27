// Puts the demo page, the built library and its files into _site, for GitHub Pages.
import { cp, rm } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const site = new URL('_site/', root);
await rm(site, { recursive: true, force: true });
for (const folder of ['dist', 'assets']) await cp(new URL(folder, root), new URL(folder, site), { recursive: true });
await cp(new URL('scripts/photos', root), new URL('photos', site), { recursive: true });
await cp(new URL('scripts/demo.html', root), new URL('index.html', site));
