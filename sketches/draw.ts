// Makes the pictures of the page and the icon files from the .excalidraw files beside it and ../logo/favicon.svg. How to run it is in ../README.md.
// Excalidraw's own export draws the shapes. The letters become shapes too, so the picture needs no font and stays sharp.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import opentype from 'opentype.js';
import { Resvg } from '@resvg/resvg-js';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '../pictures');
const fontFile = readFileSync(join(dirname(createRequire(import.meta.url).resolve('@excalidraw/utils')), 'assets/Excalifont.ttf'));
const font = opentype.parse(fontFile.buffer.slice(fontFile.byteOffset, fontFile.byteOffset + fontFile.length));

const { window } = new JSDOM('<!doctype html>', { url: 'https://localhost/' });
Object.assign(globalThis, { window, document: window.document });
const { exportScene } = await import('@excalidraw/utils');

const make = (name: string, attributes: Record<string, string>) => {
  const e = window.document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [k, v] of Object.entries(attributes)) {
    e.setAttribute(k, v);
  }
  return e;
};

/** An attribute that Excalidraw always writes. */
function get(e: Element, name: string) {
  const value = e.getAttribute(name);
  if (value === null) {
    throw new Error(`<${e.tagName}> has no ${name}`);
  }
  return value;
}

/** Every <text> becomes shapes with the same place, size and colour. Each letter is drawn once and used again. */
function lettersToShapes(svg: SVGSVGElement) {
  const letters = make('defs', {});
  const known = new Set<string>();
  for (const text of svg.querySelectorAll('text')) {
    if (!get(text, 'font-family').includes('Excalifont')) {
      throw new Error(`"${text.textContent}" is not in the handwriting`);
    }
    const size = parseFloat(get(text, 'font-size'));
    const width = font.getAdvanceWidth(text.textContent, size);
    const anchor = text.getAttribute('text-anchor') ?? 'start';
    const shift = new Map([['start', 0], ['middle', width / 2], ['end', width]]).get(anchor);
    if (shift === undefined) {
      throw new Error(`"${text.textContent}" has the text-anchor ${anchor}`);
    }
    const word = make('g', { fill: get(text, 'fill') });
    const scale = (size / font.unitsPerEm).toFixed(5);
    font.forEachGlyph(text.textContent, parseFloat(get(text, 'x')) - shift, parseFloat(get(text, 'y')), size, {}, (glyph, x, y) => {
      const id = `l${glyph.index}`;
      if (!known.has(id)) {
        known.add(id);
        letters.append(make('path', { id, d: glyph.getPath(0, 0, font.unitsPerEm).toPathData(0) }));
      }
      word.append(make('use', { href: `#${id}`, transform: `translate(${x.toFixed(2)} ${y.toFixed(2)})scale(${scale})` }));
    });
    text.replaceWith(word);
  }
  svg.prepend(letters);
}

async function draw(name: string) {
  const data: unknown = JSON.parse(readFileSync(join(here, `${name}.excalidraw`), 'utf8'));
  const svg = await exportScene({ type: 'svg', data, config: { padding: 24, skipInliningFonts: true, environment: { document: window.document } } });
  svg.querySelectorAll('defs, metadata').forEach(e => e.remove());
  lettersToShapes(svg);
  svg.querySelectorAll('[style]').forEach(e => e.removeAttribute('style'));
  const text = svg.outerHTML.replace(/<!--.*?-->/gs, '').replace(/ d="[^"]*"/g, d => d.replace(/-?\d+\.\d{2,}/g, n => String(+(+n).toFixed(1))));
  writeFileSync(join(out, `${name}.svg`), text + '\n');
  console.log(`${name}.svg: ${svg.getAttribute('width')} x ${svg.getAttribute('height')}, ${text.length} bytes`);
  return svg;
}

mkdirSync(out, { recursive: true });
for (const name of ['looks-after-wide', 'looks-after-tall', 'dimmer-wide', 'dimmer-tall']) {
  await draw(name);
}
window.close();

// The icons that browsers and phones want besides favicon.svg. A phone cuts its own corners, so there the colour goes to the edge.
const icon = readFileSync(join(here, '../logo/favicon.svg'), 'utf8');
const png = (svg: string, size: number) => new Resvg(svg, { fitTo: { mode: 'width', value: size }, font: { loadSystemFonts: false } }).render().asPng();
const square = icon.replace(/ rx="[\d.]+"/, '');
writeFileSync(join(here, '../logo/apple-touch-icon.png'), png(square, 180));
const small = [16, 32, 48].map(size => ({ size, data: png(icon, size) }));
const head = Buffer.alloc(6 + 16 * small.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(small.length, 4);
let place = head.length;
small.forEach(({ size, data }, i) => {
  const at = 6 + 16 * i;
  head.writeUInt8(size, at);
  head.writeUInt8(size, at + 1);
  head.writeUInt16LE(1, at + 4);
  head.writeUInt16LE(32, at + 6);
  head.writeUInt32LE(data.length, at + 8);
  head.writeUInt32LE(place, at + 12);
  place += data.length;
});
writeFileSync(join(here, '../logo/favicon.ico'), Buffer.concat([head, ...small.map(s => s.data)]));
